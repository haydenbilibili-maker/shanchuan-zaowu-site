/**
 * 邮戳规范（2026-12-01 产品负责人点名「更高级、有油印质感、按场景与状态分色、规范使用」）
 *
 * 一单在面单右上角只盖一枚邮戳；签收后改由「标本旅程 · 抵达」站盖红色矩形戳，圆戳不再出现。
 * 图（双圈 / 弧形英文 / 星 / 图标 / 波纹）在 assets/postmarks/<kind>.png，由 scripts/design/gen-postmarks.py 生成；
 * 中文状态与日期由页面实时叠字。
 *
 *   kind       油墨     形状           英文弧字       用于
 *   office     钴蓝     圆戳 · 包裹    PARCEL POST    待付款 / 确认中 / 待发货 / 待自取 / 定金尾款
 *   gift       金       圆戳 · 礼盒    GIFT POST      礼赠单发货前（待 TA 填址、已填址待发货）
 *   transit    邮政绿   圆戳 · 飞机 + 注销波纹  IN TRANSIT  运输中
 *   delivered  朱砂红   圆戳 · 压花叶  DELIVERED      已签收（无标本旅程时，如到店自取签收）
 *   returns    钴蓝     圆戳 · 回邮    RETURN POST    售后中 / 退款中 / 退款未通过
 *   void       旧墨灰   矩形戳         CANCELLED      已取消 / 已退款
 *   （arrive   朱砂红   矩形戳         DELIVERED      标本旅程「抵达」站，仅签收后）
 *
 * 中文落字最多 4 个字（圆心内圈放得下）；日期取该状态发生的那一天，取不到就不写。
 */
const SHAPE = { office: 'round', gift: 'round', transit: 'round', delivered: 'round', returns: 'round', void: 'rect', arrive: 'rect' }

function md(t) {
  if (!t) return ''
  const d = t instanceof Date ? t : new Date(typeof t === 'object' && t.$date ? t.$date : t)
  if (Number.isNaN(d.getTime())) return ''
  return `${String(d.getMonth() + 1).padStart(2, '0')}·${String(d.getDate()).padStart(2, '0')}`
}

/**
 * @param {object} o 订单
 * @param {{ isGiftOrder?: boolean, giftAwaiting?: boolean, payWaiting?: boolean, depositLabel?: string }} ctx
 * @returns {{ kind: string, shape: string, label: string, date: string } | null}
 */
function resolvePostmark(o, ctx) {
  const c = ctx || {}
  // 微信已付款、订单还没变：盖「确认中」，不盖「待付款」
  const s = c.payWaiting ? 'fulfilling' : ((o && o.status) || '')
  const lg = (o && o.logistics) || {}
  const pickup = !!(o && (o.storePickup || o.fulfillmentType === 'store_pickup'))
  let kind = 'office'
  let label = '处理中'
  let when = o && o.createTime

  switch (s) {
    case 'pending_pay': label = '待付款'; break
    case 'fulfilling': label = '确认中'; break
    case 'paid': label = pickup ? '待自取' : '待发货'; when = (o && o.payTime) || when; break
    case 'ready_pickup': label = '待自取'; when = (o && o.payTime) || when; break
    case 'paid_awaiting_address': label = '待发货'; break
    case 'shipped': kind = 'transit'; label = '运输中'; when = lg.shipTime || (o && o.shipTime); break
    case 'received': kind = 'delivered'; label = '已签收'; when = (o && (o.receiveTime || o.pickupClaimedAt)); break
    case 'aftersales': kind = 'returns'; label = '售后中'; when = null; break
    case 'refunding':
    case 'refund_approved':
    case 'expired_refunding': kind = 'returns'; label = '退款中'; when = null; break
    case 'refund_rejected': kind = 'returns'; label = '未通过'; when = null; break
    case 'refunded': kind = 'void'; label = '已退款'; when = null; break
    case 'void':
    case 'cancelled': kind = 'void'; label = '已取消'; when = null; break
    default: break
  }

  // 礼赠单发货前统一用金色礼赠戳
  if (c.isGiftOrder && kind === 'office' && ['paid', 'paid_awaiting_address'].includes(s)) {
    kind = 'gift'
    label = c.giftAwaiting ? '待填址' : '待发货'
  }
  // 定金 / 尾款：文案以定金口径为准（≤4 字才落进圆心，否则保留默认文案）
  if (kind === 'office' && !c.payWaiting && c.depositLabel && String(c.depositLabel).length <= 4) label = String(c.depositLabel)

  return { kind, shape: SHAPE[kind], label, date: md(when) }
}

// postmarkDate：邮戳日期统一写法（MM·DD），票根 / 自取码等其它盖戳处共用
module.exports = { resolvePostmark, POSTMARK_SHAPE: SHAPE, postmarkDate: md }
