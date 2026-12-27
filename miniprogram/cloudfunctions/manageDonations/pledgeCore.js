/**
 * 1% 捐赠 · 超管侧纯函数（2026-12-27）
 * 应捐口径只有一份：逐单净额、取整、归年都来自 donationLedger.js（与顾客端 getMyDonations 同一份代码）。
 * 只 require donationLedger，守卫在内存里直接求值。
 */
const { ALL_STATUSES, pledgeFen, toMs, bizDay, orderNet } = require('./donationLedger')

const COLLECTION = 'donation_disbursements'
const LETTER_TYPE = 'donation_report'
const PROOF_DIR = 'donation-proofs/'
const MAX_PROOFS = 9
const FIRST_YEAR = 2020

class DonationError extends Error {}

const ownerOf = (o) => String((o && (o._openid || o.openid)) || '')

/**
 * 某一年（0 = 历年累计）的应捐汇总。
 * 合计 = 全部净额 × 1%；每位顾客各自取整，逐人相加与合计可能差几分（roundingFen）。
 */
function buildPledge(orders, year) {
  const byOwner = new Map()
  const years = new Set()
  const total = { paidFen: 0, refundFen: 0, netFen: 0, orderCount: 0, pendingCount: 0 }
  let unowned = null
  for (const o of Array.isArray(orders) ? orders : []) {
    if (!o || ALL_STATUSES.indexOf(o.status) < 0) continue
    const y = bizDay(toMs(o.paidTime) || toMs(o.createTime)).year
    if (y) years.add(y)
    if (year && y !== year) continue
    const net = orderNet(o)
    if (net.state === 'pending') { total.pendingCount += 1; continue }
    const id = ownerOf(o)
    const row = byOwner.get(id) || { openid: id, paidFen: 0, refundFen: 0, netFen: 0, orderCount: 0 }
    byOwner.set(id, row)
    for (const r of [row, total]) {
      r.paidFen += net.paidFen
      r.refundFen += net.refundFen
      r.netFen += net.netFen
      if (net.netFen > 0) r.orderCount += 1
    }
  }
  const customers = []
  byOwner.forEach((r) => {
    r.pledgeFen = pledgeFen(r.netFen)
    if (!r.openid) unowned = r
    else if (r.netFen > 0) customers.push(r)
  })
  customers.sort((a, b) => b.netFen - a.netFen || (a.openid < b.openid ? -1 : 1))
  total.pledgeFen = pledgeFen(total.netFen)
  const splitFen = customers.reduce((n, r) => n + r.pledgeFen, 0) + (unowned ? unowned.pledgeFen : 0)
  return {
    year: year || 0,
    total,
    customers,
    unowned: unowned && unowned.netFen > 0 ? unowned : null,
    roundingFen: total.pledgeFen - splitFen,
    years: Array.from(years).sort((a, b) => b - a)
  }
}

/** 元（字符串）→ 分；不接受负数、三位小数、科学计数 */
function parseYuan(raw) {
  const s = String(raw == null ? '' : raw).trim().replace(/,/g, '')
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(s)) return 0
  return Math.round(Number(s) * 100)
}

function isDay(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s)
  if (!m) return false
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]))
  return d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3]
}

/** 登记一笔捐款：字段校验，返回可直接入库的内容 */
function cleanDonation(input, now) {
  const x = input || {}
  const today = bizDay(now)
  const year = Number(x.year)
  if (!Number.isInteger(year) || year < FIRST_YEAR || year > today.year) throw new DonationError('请选择捐赠年度')
  const recipient = String(x.recipient || '').trim()
  if (recipient.length < 2 || recipient.length > 40) throw new DonationError('请填写受捐机构全称（2 到 40 个字）')
  const amountFen = parseYuan(x.amount)
  if (!amountFen) throw new DonationError('请填写捐赠金额，最多两位小数')
  const paidDate = String(x.paidDate || '').trim()
  if (!isDay(paidDate) || paidDate > today.date.replace(/\./g, '-')) throw new DonationError('请选择捐赠日期，不能晚于今天')
  const note = String(x.note || '').trim()
  if (note.length > 300) throw new DonationError('说明最多 300 字')
  const proofs = Array.from(new Set((Array.isArray(x.proofs) ? x.proofs : []).map((p) => String(p || ''))))
  if (proofs.length > MAX_PROOFS) throw new DonationError(`捐款证明最多 ${MAX_PROOFS} 张`)
  if (proofs.some((p) => p.indexOf('cloud://') !== 0 || p.indexOf(`/${PROOF_DIR}`) < 0)) throw new DonationError('捐款证明没有上传成功，请重新选择图片')
  const showOnPage = x.showOnPage === true
  const sendLetter = x.sendLetter === true
  if ((showOnPage || sendLetter) && !proofs.length) throw new DonationError('要公示或发私信，请先上传捐款证明')
  return { year, recipient, amountFen, paidDate, note, proofs, showOnPage, sendLetter }
}

/** 已开始发私信的记录：信里写过的年度、机构、金额、日期不能再改 */
function assertEditable(old, next) {
  if (!old || !old.letterStartedAt) return
  const locked = ['year', 'recipient', 'amountFen', 'paidDate'].some((k) => old[k] !== next[k])
  if (locked) throw new DonationError('私信已经发出，年度、机构、金额和日期不能再改')
  if (!next.sendLetter) throw new DonationError('私信已经发出，不能再关掉这个开关')
}

const yuan = (fen) => {
  const v = Math.max(0, Math.round(Number(fen) || 0))
  return `${String(Math.floor(v / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${String(v % 100).padStart(2, '0')}`
}

/** 私信只写事实：本人这一年的 1%，以及这一笔捐款；没在页面公示就不引导去看凭证 */
function letterOf(d, customer) {
  const [y, m, day] = d.paidDate.split('-').map(Number)
  const lines = [
    `${d.year} 年，您在小程序累计实付 ¥${yuan(customer.netFen)}，其中的 1% 是 ¥${yuan(customer.pledgeFen)}。`,
    `山海造物已于 ${y} 年 ${m} 月 ${day} 日向「${d.recipient}」捐赠 ¥${yuan(d.amountFen)}，这是 ${d.year} 年度 1% 承诺的一笔捐赠，不另向您收取费用。`
  ]
  if (d.showOnPage) lines.push('捐款证明可在「我的捐赠」查看。')
  lines.push('取自山海，还于自然。谢谢您同行。')
  return { title: `${d.year} 年度捐赠回执`, content: lines.join('\n') }
}

/** 每人每笔捐款只有一封：文档 _id 固定，重复发送会被数据库拒绝 */
const letterId = (donationId, openid) => `${LETTER_TYPE}_${donationId}_${openid}`

/** 收信人：当年应捐额大于 0 的顾客（净额太小、1% 不足 1 分的不发） */
const letterTargets = (pledge) => pledge.customers.filter((c) => c.pledgeFen > 0)

function maskPhone(p) {
  const s = String(p || '')
  return s.length >= 7 ? `${s.slice(0, 3)}****${s.slice(-4)}` : ''
}

module.exports = {
  COLLECTION, LETTER_TYPE, PROOF_DIR, MAX_PROOFS, DonationError,
  buildPledge, parseYuan, cleanDonation, assertEditable, letterOf, letterId, letterTargets, maskPhone, yuan
}
