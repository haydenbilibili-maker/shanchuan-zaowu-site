/**
 * manageHandPlates —— 博物日历手绘图版（2026-12-25）
 *
 * 顾客端（只读，不需要员工身份）：calendar
 * 标本师（specimen_artisan / 超管，只改自己的）：mine / submitSketch / submitPlate / submitWork / match / createSelf / withdraw
 * 标本师与超管都能看：library（手绘图库，终审通过的全部手绘；不含原图与参考来源）
 * 超管：list（待处理、进行中）/ stock（已上线、图库）/ options / dayInfo / assign / reviewSketch / reviewPlate / linkProduct / searchProducts / publish / unpublish / discard
 * 规则与状态流转见 plateCore.js；集合 hand_plates 仅云函数读写。
 */
const cloud = require('wx-server-sdk')
const { assertStaff, hasRole, ROLE_STAFF, STORED_ROLE_SPECIMEN_ARTISAN } = require('./staffGuard')
const { writeAuditLog, auditFromActor } = require('./auditLog')
const { createPlates, PlateError, STATUS, speciesOf } = require('./plateCore')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const plates = createPlates({
  db,
  download: async (fileID) => (await cloud.downloadFile({ fileID })).fileContent
})

const ARTIST = ['mine', 'submitSketch', 'submitPlate', 'submitWork', 'match', 'createSelf', 'withdraw', 'library']
const ADMIN = ['list', 'stock', 'options', 'dayInfo', 'assign', 'reviewSketch', 'reviewPlate', 'linkProduct', 'searchProducts', 'publish', 'unpublish', 'discard']

const ok = (data) => ({ success: true, data: data || {} })
const fail = (msg, code) => ({ success: false, msg, code: code || 'FAIL' })

/** 工作台看图用临时链接：原图与草图不需要对外公开读 */
async function withUrls(rows) {
  const ids = []
  rows.forEach((r) => ['sketch', 'original', 'plate', 'work'].forEach((k) => { if (r[k] && r[k].fileID) ids.push(r[k].fileID) }))
  const map = {}
  for (let i = 0; i < ids.length; i += 50) {
    try {
      const res = await cloud.getTempFileURL({ fileList: ids.slice(i, i + 50) })
      ;(res.fileList || []).forEach((f) => { if (f && f.tempFileURL) map[f.fileID] = f.tempFileURL })
    } catch (e) { console.warn('[handPlates] temp url', e && e.message) }
  }
  return rows.map((r) => {
    const pic = (k) => (r[k] ? { url: map[r[k].fileID] || '', width: r[k].width, height: r[k].height, bytes: r[k].bytes } : null)
    return {
      no: r._id, self: r.origin === 'self', mmdd: r.mmdd, nameZh: r.nameZh, nameLatin: r.nameLatin, guarded: !!r.guarded,
      artist: r.artistName, status: r.status, statusText: STATUS[r.status] || '', brief: r.brief || '', reject: r.reject || '',
      medium: r.medium || '', sizeText: r.sizeText || '', memo: r.memo || '', source: r.source || '', from: r.from || '',
      productId: r.productId || '', sketch: pic('sketch'), original: pic('original'), plate: pic('plate'), work: pic('work'),
      updatedAt: r.updatedAt || 0
    }
  })
}

/** 图库给所有标本师看：只给日签用图与署名，不带原图、草图、退回原因 */
async function library(ev) {
  const { rows, more } = await plates.library(ev)
  const full = await withUrls(rows.map((r) => ({ _id: r._id, mmdd: r.mmdd, nameZh: r.nameZh, nameLatin: r.nameLatin, artistName: r.artistName, status: r.status, medium: r.medium, sizeText: r.sizeText, memo: r.memo, plate: r.plate, work: r.work })))
  return { more, list: full.map((r) => ({ no: r.no, mmdd: r.mmdd, nameZh: r.nameZh, nameLatin: r.nameLatin, artist: r.artist, live: r.status === 'live', medium: r.medium, sizeText: r.sizeText, memo: r.memo, plate: r.plate, work: r.work })) }
}

/** 审核页的「图库」：超管要能排期、关联商品，给全字段 */
async function stock(ev) {
  const { rows, more } = await plates.library({ kind: ev.kind === 'live' ? 'live' : 'stock', skip: ev.skip })
  return { more, list: await withUrls(rows) }
}

/** 审核页的待处理与进行中：已上线、图库另外分页取，不挤占这里的条数 */
async function working() {
  const rows = await plates.list({ status: db.command.nin(['live', 'library', 'void']) }, 300)
  const taken = await plates.takenDays()
  return { list: (await withUrls(rows)).map((r) => Object.assign(r, { dayTaken: (r.mmdd && taken[r.mmdd]) || '' })) }
}

async function options() {
  const res = await db.collection('framers').where({ active: db.command.neq(false) }).limit(100).get()
  return { artists: (res.data || []).map((f) => ({ id: f._id, name: f.name || '未命名', bound: !!f.staffOpenid })) }
}

async function searchProducts(ev) {
  const kw = String(ev.keyword || '').trim().slice(0, 30)
  if (!kw) return { products: [] }
  const re = db.RegExp({ regexp: kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), options: 'i' })
  const res = await db.collection('products').where({ title: re }).limit(10).get()
  return { products: (res.data || []).map((p) => ({ id: p._id, title: p.title || '藏品', stock: Number(p.stock) || 0, on: p.isOffShelf !== true })) }
}

exports.main = async (event) => {
  const ev = event || {}
  const action = String(ev.action || '')
  try {
    if (action === 'calendar') return ok(await plates.calendar())
    if (ARTIST.indexOf(action) === -1 && ADMIN.indexOf(action) === -1) return fail('不支持的操作', 'BAD_ACTION')

    const { OPENID: openid } = cloud.getWXContext()
    const guard = await assertStaff(db, openid, ADMIN.indexOf(action) !== -1 ? { requireSuperAdmin: true } : { role: ROLE_STAFF })
    if (!guard.ok) return fail(guard.msg || '没有权限', guard.code)
    const actor = Object.assign({}, guard.actor || guard, { openid })
    if (ARTIST.indexOf(action) !== -1 && !hasRole(actor, STORED_ROLE_SPECIMEN_ARTISAN)) return fail('只有标本师可以操作', 'FORBIDDEN')

    if (action === 'mine') return ok({ list: await withUrls((await plates.list({ artistOpenid: openid }, 300)).filter((r) => r.status !== 'void')) })
    if (action === 'match') return ok(await plates.match(ev))
    if (action === 'library') return ok(await library(ev))
    if (action === 'list') return ok(await working())
    if (action === 'stock') return ok(await stock(ev))
    if (action === 'options') return ok(await options())
    if (action === 'searchProducts') return ok(await searchProducts(ev))
    if (action === 'dayInfo') return ok({ species: speciesOf(ev.mmdd), have: await plates.onDay(ev.mmdd) })

    const out = await plates[action](actor, ev)
    await writeAuditLog(db, auditFromActor(actor, {
      action: `handPlates.${action}`,
      relatedId: out.no || ev.no,
      relatedType: 'hand_plates',
      detail: { pass: ev.pass === true, reason: String(ev.reason || '').slice(0, 120), productId: String(ev.productId || '').slice(0, 64) },
      source: 'manageHandPlates'
    }))
    return ok(out)
  } catch (e) {
    if (e instanceof PlateError) return fail(e.message, e.code)
    console.error('[handPlates]', action, e)
    return fail('没有办成，请稍后再试', 'ERROR')
  }
}
