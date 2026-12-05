/**
 * 送达后揭晓（2026-12-05）：礼物送达前，受礼人看不到藏品详情，只见「待揭晓礼物 · 送达后揭晓」。
 * 与云函数 manageGift 的 isGiftRevealed 同一口径：
 *   物流签收 / 确认收货（received、signed 及其后续态），或门店自提已核销，才算送达。
 * 受礼人在订单详情里是直接读库，所以客户端也要按同一规则遮住。
 */
const REVEALED_STATUSES = ['received', 'signed', 'completed', 'reviewed']
const SEALED_TITLE = '待揭晓礼物'

function isGiftRevealed(order) {
  if (!order) return false
  const meta = order.giftMeta || {}
  if (REVEALED_STATUSES.indexOf(order.status) !== -1) return true
  if (meta.claimStatus === 'claimed' || order.pickupStatus === 'claimed') return true
  return false
}

function revealHintOf(order) {
  const meta = (order && order.giftMeta) || {}
  return meta.deliveryType === 'store_pickup' ? '到店领取时揭晓' : '送达后揭晓'
}

function sealedProducts(products) {
  const list = Array.isArray(products) ? products : []
  const count = list.reduce((n, p) => n + (parseInt(p && p.count, 10) || 1), 0) || 1
  return [{ id: 'sealed', sealed: true, title: SEALED_TITLE, latin: '', image: '', count }]
}

module.exports = { isGiftRevealed, revealHintOf, sealedProducts, SEALED_TITLE }
