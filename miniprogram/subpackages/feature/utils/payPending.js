/**
 * 「微信已付、订单还没变」的记号（2026-12-26）
 *
 * 每次发起支付都会换新的商户单号，微信拦不住同一张订单付两次。支付回调慢或出故障时，
 * 订单仍显示待付款，顾客再点一次就会重复扣款。所以微信报付款成功的那一刻记下订单，
 * 列表、详情、定金认同一个本地存储键（business / feature 各一份镜像代码）：没确认之前不再唤起支付。确认到账即清除；一天后自动失效。
 */
const KEY = 'pay_pending_v1'
const TTL = 24 * 3600 * 1000
let memory = null

function read() {
  let map = null
  try { map = wx.getStorageSync(KEY) } catch (e) { /* 用内存兜底 */ }
  if (!map) map = memory
  if (!map || typeof map !== 'object') map = {}
  const now = Date.now()
  const live = {}
  Object.keys(map).forEach((id) => { if (now - Number(map[id]) < TTL) live[id] = map[id] })
  return live
}

function write(map) {
  memory = map
  try { wx.setStorageSync(KEY, map) } catch (e) { /* 存不进去时本次会话内仍有效 */ }
}

const isPayPending = (orderId) => !!read()[orderId]
function markPayPending(orderId) { write(Object.assign(read(), { [orderId]: Date.now() })) }
function clearPayPending(orderId) {
  const map = read()
  if (!map[orderId]) return
  delete map[orderId]
  write(map)
}

/**
 * 订单此刻该怎么对待：'waiting' 已付款等确认（不显示待付款、不自动取消）；
 * 'closed' 已付款但订单已被关闭（要提示联系门店）；'' 照常。已经往前走的订单顺手清掉记号。
 */
function payPendingState(order) {
  if (!order || !order._id || !isPayPending(order._id)) return ''
  if (order.status === 'pending_pay' || order.status === 'fulfilling') return 'waiting'
  if (order.status === 'void') return 'closed'
  clearPayPending(order._id)
  return ''
}

module.exports = { payPendingState, isPayPending, markPayPending, clearPayPending }
