/**
 * manageCalendarFilms —— 博物日历一分钟影片（2026-12-26）
 *
 * calendar：顾客端只读，不需要身份；只给已到日子的视频号参数
 * list / save：超管或有「内容展示」权限的后台人员（ERP 经代理注入 adminOpsKey）
 * 规则见 filmCore.js；集合 calendar_films 仅云函数读写。
 */
const cloud = require('wx-server-sdk')
const { assertStaff, ROLE_MANAGER } = require('./staffGuard')
const { writeAuditLog, auditFromActor } = require('./auditLog')
const { COLLECTION, STORE_FINDER, FilmError, publicFilms, cleanItems, assertNoClash } = require('./filmCore')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

const ok = (data) => ({ success: true, data: data || {} })
const fail = (msg, code) => ({ success: false, msg, code: code || 'FAIL' })
const missing = (e) => /-502005|not exist|不存在/i.test(String((e && (e.errMsg || e.message)) || ''))

/** 集合还没建 = 还没登记过；其它读错照实抛出 */
async function readAll() {
  try {
    const res = await db.collection(COLLECTION).limit(400).get()
    return res.data || []
  } catch (e) {
    if (missing(e)) return []
    throw e
  }
}

async function ensureCollection() {
  try { await db.createCollection(COLLECTION) } catch (e) { /* 已存在 */ }
}

async function save(ev, actor) {
  const items = cleanItems(ev.items)
  const rows = await readAll()
  assertNoClash(items, rows)
  if (!rows.length) await ensureCollection()
  const had = {}
  rows.forEach((r) => { had[r._id] = r.feedId })
  const now = Date.now()
  const changed = items.filter((it) => (had[it.mmdd] || '') !== it.feedId)
  for (const it of changed) {
    const doc = db.collection(COLLECTION).doc(it.mmdd)
    if (it.feedId) await doc.set({ data: { feedId: it.feedId, finder: STORE_FINDER, updatedAt: now, updatedBy: actor.openid || 'admin' } })
    else await doc.remove()
  }
  if (changed.length) {
    await writeAuditLog(db, auditFromActor(actor, {
      action: 'calendarFilms.save',
      relatedId: changed[0].mmdd,
      relatedType: COLLECTION,
      detail: { set: changed.filter((x) => x.feedId).map((x) => x.mmdd), removed: changed.filter((x) => !x.feedId).map((x) => x.mmdd) },
      source: 'manageCalendarFilms'
    }))
  }
  return { changed: changed.length }
}

exports.main = async (event) => {
  const ev = event || {}
  const action = String(ev.action || '')
  try {
    if (action === 'calendar') return ok(publicFilms(await readAll(), Date.now()))
    if (action !== 'list' && action !== 'save') return fail('不支持的操作', 'BAD_ACTION')
    const { OPENID: openid } = cloud.getWXContext()
    const guard = await assertStaff(db, openid, { role: ROLE_MANAGER, permission: 'manageContentDisplayFlags', adminOpsKey: ev.adminOpsKey })
    if (!guard.ok) return fail(guard.msg || '没有权限', guard.code)
    if (action === 'save') return ok(await save(ev, Object.assign({}, guard.actor || guard, { openid: openid || '' })))
    const rows = await readAll()
    return ok({ finder: STORE_FINDER, list: rows.map((r) => ({ mmdd: r._id, feedId: r.feedId || '', updatedAt: r.updatedAt || 0 })).sort((a, b) => (a.mmdd < b.mmdd ? -1 : 1)) })
  } catch (e) {
    if (e instanceof FilmError) return fail(e.message, 'INVALID')
    console.error('[calendarFilms]', action, e)
    return fail('没有办成，请稍后再试', 'ERROR')
  }
}
