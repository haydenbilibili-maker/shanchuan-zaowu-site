/**
 * getMyDonations · 我的捐赠（只读旁路，2026-11-22）
 *
 * 只查调用者本人（OPENID 取自上下文，入参里不接受他人 openid）的订单，算「累计实付 × 1%」。
 * 不写库、不改任何订单 / 账本字段；口径说明见 donationLedger.js 文件头。
 *
 * 入参：{ summaryOnly?: boolean, publicOnly?: boolean }  —— summaryOnly：钱包入口只要合计；publicOnly：只要已公示的捐款（未登录也可看）
 * 出参：{ success, data: { pledgeFen, netFen, paidFen, refundFen, orderCount, pendingCount, firstDate, days, years[], rows?[], donations?[], truncated } }
 *
 * donations（2026-12-27）：超管在 manageDonations 登记、且打开「在捐赠页展示」的捐款；没公示的一律不回。
 */
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const _ = db.command
const { ALL_STATUSES, buildLedger } = require('./donationLedger')

const PAGE = 100
const MAX_ORDERS = 2000
const FIELDS = { _id: true, orderNo: true, status: true, totalPrice: true, payAmount: true, amount: true, refundFee: true, paidTime: true, createTime: true, products: true }

async function fetchMyOrders(openid) {
  const all = []
  while (all.length < MAX_ORDERS) {
    const res = await db.collection('orders')
      .where({ _openid: openid, status: _.in(ALL_STATUSES) })
      .field(FIELDS)
      .orderBy('createTime', 'desc')
      .skip(all.length)
      .limit(PAGE)
      .get()
    const batch = (res && res.data) || []
    all.push(...batch)
    if (batch.length < PAGE) break
  }
  return all
}

/** 已公示的捐款；集合没建、读失败都不影响本人的应捐金额 */
async function fetchPublicDonations() {
  try {
    const res = await db.collection('donation_disbursements')
      .where({ showOnPage: true })
      .field({ _id: true, year: true, recipient: true, amountFen: true, paidDate: true, note: true, proofs: true })
      .orderBy('paidDate', 'desc')
      .limit(50)
      .get()
    const list = (res && res.data) || []
    const ids = Array.from(new Set([].concat(...list.map((d) => d.proofs || []))))
    const urls = {}
    for (let i = 0; i < ids.length; i += 50) {
      const got = await cloud.getTempFileURL({ fileList: ids.slice(i, i + 50) })
      ;(got.fileList || []).forEach((f) => { if (f.tempFileURL) urls[f.fileID] = f.tempFileURL })
    }
    return list.map((d) => ({
      id: d._id,
      year: d.year,
      recipient: d.recipient,
      amountFen: d.amountFen,
      paidDate: d.paidDate,
      note: d.note || '',
      proofs: (d.proofs || []).map((id) => urls[id]).filter(Boolean)
    }))
  } catch (e) {
    console.warn('[getMyDonations] 已公示的捐款未取到', e && (e.errMsg || e.message))
    return []
  }
}

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext()
  if (event && event.publicOnly === true) return { success: true, data: { donations: await fetchPublicDonations() } }
  if (!OPENID) return { success: false, code: 'NO_AUTH', msg: '未登录' }
  try {
    const summaryOnly = !!(event && event.summaryOnly === true)
    const [orders, donations] = await Promise.all([fetchMyOrders(OPENID), summaryOnly ? null : fetchPublicDonations()])
    const data = buildLedger(orders, { now: Date.now(), withRows: !summaryOnly })
    if (donations) data.donations = donations
    data.capped = orders.length >= MAX_ORDERS
    return { success: true, data }
  } catch (err) {
    console.error('[getMyDonations] 查询失败', err)
    return { success: false, code: 'QUERY_FAILED', msg: '暂时查不到捐赠记录' }
  }
}
