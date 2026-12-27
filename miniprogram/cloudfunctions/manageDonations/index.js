/**
 * manageDonations —— 1% 捐赠年底兑现（2026-12-27，仅超管；ERP 经代理注入 adminOpsKey）
 *
 * overview  {year}                 应捐合计、年度列表、已登记的捐款
 * customers {year, page, keyword}  每位顾客应捐（手机号只回打码）
 * save      {id?, donation}        登记 / 修改一笔捐款与两个开关
 * setShow   {id, show}             是否在「我的捐赠」公示
 * send      {id, confirm:true}     发私信：每次最多 SEND_BATCH 人，前端循环到 remaining = 0；重复点不会重复发
 * remove    {id}                   删除（发过私信的不能删）
 *
 * 订单只读；写 donation_disbursements、user_messages、notification_logs、staff_audit_logs。
 */
const cloud = require('wx-server-sdk')
const { assertStaff, ROLE_MANAGER } = require('./staffGuard')
const { writeAuditLog, auditFromActor } = require('./auditLog')
const { ALL_STATUSES, bizDay } = require('./donationLedger')
const core = require('./pledgeCore')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const _ = db.command
const { COLLECTION, LETTER_TYPE, DonationError } = core

const ORDER_PAGE = 1000
const MAX_ORDERS = 30000
const SEND_BATCH = 60
const PARALLEL = 10
const CACHE_MS = 60 * 1000
const ORDER_FIELDS = { _id: true, _openid: true, openid: true, status: true, totalPrice: true, payAmount: true, amount: true, refundFee: true, paidTime: true, createTime: true }

const ok = (data) => ({ success: true, data: data || {} })
const fail = (msg, code) => ({ success: false, msg, code: code || 'FAIL' })
const missing = (e) => /-502005|not exist|不存在/i.test(String((e && (e.errMsg || e.message)) || ''))
const duplicated = (e) => /duplicate|E11000|-502001.*exist|already exist/i.test(String((e && (e.errMsg || e.message)) || ''))

let cache = null

/** 全部已收款订单（按 _id 翻页，不漏不重）；同一实例 60 秒内复用 */
async function loadOrders(fresh) {
  if (!fresh && cache && Date.now() - cache.at < CACHE_MS) return cache
  const rows = []
  let last = ''
  while (rows.length < MAX_ORDERS) {
    const where = { status: _.in(ALL_STATUSES) }
    if (last) where._id = _.gt(last)
    const res = await db.collection('orders').where(where).field(ORDER_FIELDS).orderBy('_id', 'asc').limit(ORDER_PAGE).get()
    const batch = (res && res.data) || []
    rows.push(...batch)
    if (batch.length < ORDER_PAGE) break
    last = batch[batch.length - 1]._id
  }
  cache = { at: Date.now(), rows, capped: rows.length >= MAX_ORDERS }
  return cache
}

async function readDonations() {
  try {
    const res = await db.collection(COLLECTION).orderBy('paidDate', 'desc').limit(200).get()
    return res.data || []
  } catch (e) {
    if (missing(e)) return []
    throw e
  }
}

async function readDonation(id) {
  const key = String(id || '')
  if (!key) throw new DonationError('没有找到这笔捐款')
  const res = await db.collection(COLLECTION).where({ _id: key }).limit(1).get()
  const row = res.data && res.data[0]
  if (!row) throw new DonationError('没有找到这笔捐款，请刷新后再试')
  return row
}

async function tempUrls(ids) {
  const map = {}
  for (let i = 0; i < ids.length; i += 50) {
    const res = await cloud.getTempFileURL({ fileList: ids.slice(i, i + 50) })
    ;(res.fileList || []).forEach((f) => { if (f.tempFileURL) map[f.fileID] = f.tempFileURL })
  }
  return map
}

function viewOf(d, urls) {
  return {
    id: d._id,
    year: d.year,
    recipient: d.recipient,
    amountFen: d.amountFen,
    paidDate: d.paidDate,
    note: d.note || '',
    proofs: (d.proofs || []).map((fileID) => ({ fileID, url: urls[fileID] || '' })),
    showOnPage: d.showOnPage === true,
    sendLetter: d.sendLetter === true,
    letterSent: Number(d.letterSent) || 0,
    letterStarted: !!d.letterStartedAt,
    letterDone: !!d.letterDoneAt
  }
}

async function overview(ev) {
  const [orders, donations] = await Promise.all([loadOrders(ev.fresh === true), readDonations()])
  const thisYear = bizDay(Date.now()).year
  const year = ev.year == null ? thisYear : Math.max(0, Number(ev.year) || 0)
  const p = core.buildPledge(orders.rows, year)
  const urls = await tempUrls(Array.from(new Set([].concat(...donations.map((d) => d.proofs || []))))).catch((e) => {
    console.warn('[donations] 证明图取不到', e && e.message)
    return {}
  })
  const scoped = donations.filter((d) => !year || d.year === year)
  const years = Array.from(new Set([thisYear].concat(p.years, donations.map((d) => d.year)))).sort((a, b) => b - a)
  return {
    year,
    years,
    total: p.total,
    donatedFen: scoped.reduce((n, d) => n + d.amountFen, 0),
    customerCount: p.customers.length,
    letterTargets: core.letterTargets(p).length,
    unowned: p.unowned ? { netFen: p.unowned.netFen, pledgeFen: p.unowned.pledgeFen, orderCount: p.unowned.orderCount } : null,
    roundingFen: p.roundingFen,
    capped: orders.capped,
    donations: scoped.map((d) => viewOf(d, urls))
  }
}

async function usersOf(openids) {
  const map = {}
  const groups = []
  for (let i = 0; i < openids.length; i += 100) groups.push(openids.slice(i, i + 100))
  for (let i = 0; i < groups.length; i += 5) {
    const got = await Promise.all(groups.slice(i, i + 5).map((g) => db.collection('users').where({ _openid: _.in(g) }).field({ _openid: true, nickName: true, phone: true }).limit(200).get()))
    got.forEach((r) => (r.data || []).forEach((u) => { if (!map[u._openid] || u.phone) map[u._openid] = u }))
  }
  return map
}

async function customers(ev) {
  const orders = await loadOrders(false)
  const p = core.buildPledge(orders.rows, Math.max(0, Number(ev.year) || 0))
  const size = Math.min(200, Math.max(1, parseInt(ev.pageSize, 10) || 30))
  const page = Math.max(1, parseInt(ev.page, 10) || 1)
  const kw = String(ev.keyword || '').trim().toLowerCase()
  let rows = p.customers
  let users = null
  if (kw) {
    users = await usersOf(rows.map((r) => r.openid))
    rows = rows.filter((r) => {
      const u = users[r.openid] || {}
      return String(u.nickName || '').toLowerCase().indexOf(kw) >= 0 || String(u.phone || '').indexOf(kw) >= 0
    })
  }
  const shown = rows.slice((page - 1) * size, page * size)
  if (!users) users = await usersOf(shown.map((r) => r.openid))
  return {
    total: rows.length,
    page,
    pageSize: size,
    list: shown.map((r, i) => {
      const u = users[r.openid] || {}
      return {
        key: `${page}_${i}`,
        name: u.nickName || '未留昵称',
        phone: core.maskPhone(u.phone),
        orderCount: r.orderCount,
        paidFen: r.paidFen,
        refundFen: r.refundFen,
        netFen: r.netFen,
        pledgeFen: r.pledgeFen
      }
    })
  }
}

async function save(ev, actor, audit) {
  const next = core.cleanDonation(ev.donation, Date.now())
  const now = Date.now()
  let id = String(ev.id || '')
  if (id) {
    const old = await readDonation(id)
    core.assertEditable(old, next)
    await db.collection(COLLECTION).doc(id).update({ data: Object.assign({}, next, { proofs: _.set(next.proofs), updatedAt: now, updatedBy: actor.openid || 'admin' }) })
  } else {
    try { await db.createCollection(COLLECTION) } catch (e) { /* 已存在 */ }
    const res = await db.collection(COLLECTION).add({ data: Object.assign({}, next, { letterSent: 0, letterStartedAt: 0, letterDoneAt: 0, createdAt: now, createdBy: actor.openid || 'admin', updatedAt: now }) })
    id = res._id
  }
  await audit('donations.save', id, { year: next.year, recipient: next.recipient, amountFen: next.amountFen, showOnPage: next.showOnPage, sendLetter: next.sendLetter })
  return { id }
}

async function setShow(ev, audit) {
  const d = await readDonation(ev.id)
  const show = ev.show === true
  if (show && !(d.proofs || []).length) throw new DonationError('要公示，请先上传捐款证明')
  await db.collection(COLLECTION).doc(d._id).update({ data: { showOnPage: show, updatedAt: Date.now() } })
  await audit('donations.setShow', d._id, { show })
  return { showOnPage: show }
}

async function sentSet(ids) {
  const set = new Set()
  for (let i = 0; i < ids.length; i += 500) {
    const chunk = []
    for (let j = i; j < Math.min(i + 500, ids.length); j += 100) chunk.push(ids.slice(j, j + 100))
    const got = await Promise.all(chunk.map((c) => db.collection('user_messages').where({ _id: _.in(c) }).field({ _id: true }).limit(100).get()))
    got.forEach((r) => (r.data || []).forEach((x) => set.add(x._id)))
  }
  return set
}

async function sendLetter(d, customer) {
  const _id = core.letterId(d._id, customer.openid)
  const { title, content } = core.letterOf(d, customer)
  const base = { category: 'activity', title, content, relatedId: d._id, actionUrl: 'subpackages/business/donations/index', templateCode: LETTER_TYPE, read: false }
  try {
    await db.collection('user_messages').add({
      data: Object.assign({}, base, {
        _id, _openid: customer.openid, openid: customer.openid, recipient: customer.openid, type: LETTER_TYPE,
        dedupeKey: `${LETTER_TYPE}:${d._id}:${customer.openid}`, createTime: db.serverDate(), _createTime: db.serverDate()
      })
    })
  } catch (e) {
    if (duplicated(e)) return true
    throw e
  }
  try {
    await db.collection('notification_logs').add({ data: Object.assign({}, base, { recipient: customer.openid, channel: 'inapp', status: 'success', sentAt: db.serverDate() }) })
  } catch (e) {
    console.warn('[donations] notification_logs', e && e.message)
  }
  return true
}

async function send(ev, audit) {
  if (ev.confirm !== true) throw new DonationError('请确认后再发送')
  const d = await readDonation(ev.id)
  if (d.sendLetter !== true) throw new DonationError('这笔捐款没有打开「发送私信」')
  if (!(d.proofs || []).length) throw new DonationError('请先上传捐款证明')
  if (d.letterDoneAt) throw new DonationError('这笔捐款的私信已经全部发完')
  const doc = db.collection(COLLECTION).doc(d._id)
  const p = core.buildPledge((await loadOrders(false)).rows, d.year)
  const targets = core.letterTargets(p)
  if (!targets.length) throw new DonationError(`${d.year} 年没有需要通知的顾客`)
  if (!d.letterStartedAt) {
    await doc.update({ data: { letterStartedAt: Date.now() } })
    await audit('donations.send', d._id, { year: d.year, targets: targets.length })
  }
  const done = await sentSet(targets.map((c) => core.letterId(d._id, c.openid)))
  const todo = targets.filter((c) => !done.has(core.letterId(d._id, c.openid)))
  const batch = todo.slice(0, SEND_BATCH)
  let sent = 0
  let failed = 0
  for (let i = 0; i < batch.length; i += PARALLEL) {
    const got = await Promise.all(batch.slice(i, i + PARALLEL).map((c) => sendLetter(d, c).catch((e) => {
      console.warn('[donations] 私信写入失败', e && e.message)
      return false
    })))
    got.forEach((x) => { if (x) sent += 1; else failed += 1 })
  }
  const remaining = todo.length - sent
  const letterSent = targets.length - remaining
  await doc.update({ data: Object.assign({ letterSent }, remaining ? {} : { letterDoneAt: Date.now() }) })
  return { total: targets.length, letterSent, sent, failed, remaining }
}

async function remove(ev, audit) {
  const d = await readDonation(ev.id)
  if (d.letterStartedAt) throw new DonationError('私信已经发出，这笔捐款不能删除；可以关掉公示')
  await db.collection(COLLECTION).doc(d._id).remove()
  await audit('donations.remove', d._id, { year: d.year, recipient: d.recipient, amountFen: d.amountFen })
  return {}
}

exports.main = async (event) => {
  const ev = event || {}
  const action = String(ev.action || '')
  try {
    const { OPENID: openid } = cloud.getWXContext()
    const guard = await assertStaff(db, openid, { role: ROLE_MANAGER, requireSuperAdmin: true, adminOpsKey: ev.adminOpsKey })
    if (!guard.ok) return fail(guard.msg || '仅超管可用', guard.code)
    const actor = Object.assign({}, guard.actor || {}, { openid: openid || '' })
    const audit = (name, relatedId, detail) => writeAuditLog(db, auditFromActor(actor, { action: name, relatedId, relatedType: COLLECTION, detail, source: 'manageDonations' }))
    if (action === 'overview') return ok(await overview(ev))
    if (action === 'customers') return ok(await customers(ev))
    if (action === 'save') return ok(await save(ev, actor, audit))
    if (action === 'setShow') return ok(await setShow(ev, audit))
    if (action === 'send') return ok(await send(ev, audit))
    if (action === 'remove') return ok(await remove(ev, audit))
    return fail('不支持的操作', 'BAD_ACTION')
  } catch (e) {
    if (e instanceof DonationError) return fail(e.message, 'INVALID')
    console.error('[donations]', action, e)
    return fail('没有办成，请稍后再试', 'ERROR')
  }
}
