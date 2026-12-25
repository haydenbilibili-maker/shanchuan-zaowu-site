/**
 * 标本养护 — 从已签收订单聚合「我的藏品」
 */
const { ensureOpenId } = require('../../../utils/orderScope')
const {
  resolveCareCategory,
  getCategoryMeta,
  getGuideByCategory,
  getCareSummary,
  isVoucherLikeProduct
} = require('./careDefaults')

function formatReceiveTime(ts) {
  if (!ts) return ''
  const d = ts instanceof Date ? ts : new Date(ts)
  if (Number.isNaN(d.getTime())) return ''
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}.${m}.${day}`
}

/** 陪伴天数（2026-10-18 方向池 ★★「养护打孔卡」的落地版：养护页没有养护记录可打孔，改给「陪伴第 N 天」）。
 *  只认真实签收时间 receiveTime（不拿 update/createTime 兜底，免得天数失真）；签收当天算第 1 天。 */
function companionDaysOf(order, now) {
  const raw = order && order.receiveTime
  if (!raw) return 0
  const d = raw instanceof Date ? raw : new Date(raw)
  if (Number.isNaN(d.getTime())) return 0
  const today = now instanceof Date ? now : new Date()
  const start = new Date(d.getFullYear(), d.getMonth(), d.getDate())
  const end = new Date(today.getFullYear(), today.getMonth(), today.getDate())
  const days = Math.round((end - start) / 86400000) + 1
  return days > 0 ? days : 0
}

function pickReceiveTime(order) {
  if (!order) return null
  if (order.receiveTime) return order.receiveTime
  if (order.updateTime) return order.updateTime
  if (order.createTime) return order.createTime
  return null
}

function buildSpecimenItem(order, product, index) {
  let category = resolveCareCategory(product)
  if (category === 'GENERAL' && order.customMeta && order.customMeta.specimen) {
    category = resolveCareCategory(order.customMeta.specimen)
  }
  const meta = getCategoryMeta(category)
  const framingName = (order.customMeta && order.customMeta.frame && order.customMeta.frame.name) || ''
  const guide = getGuideByCategory(category)
  const receiveTs = pickReceiveTime(order)

  return {
    key: `${order._id}_${index}`,
    orderId: order._id,
    orderNo: order.orderNo || '',
    productId: product.id || product.productId || '',
    title: product.title || '藏品',
    image: product.image || '',
    category,
    categoryLabel: meta.label,
    categoryColor: meta.color,
    categoryOverline: meta.overline,
    framingName,
    isCustom: !!(order.customMeta && order.customMeta.isCustom),
    careSummary: getCareSummary(guide, framingName),
    receiveTimeText: formatReceiveTime(receiveTs),
    companionDays: companionDaysOf(order)
  }
}

function giftReceiverOf(order) {
  return (order && order.giftMeta && order.giftMeta.receiverOpenid) || ''
}

function isHeldGiftElsewhere(order, openid) {
  const gift = !!(order && (order.source === 'gift' || order.giftMeta))
  return gift && giftReceiverOf(order) !== openid
}

async function loadUserSpecimensClient(app, options = {}) {
  const limit = options.limit || 50
  const openid = await ensureOpenId(app)
  if (!openid) return []
  const baseWhere = { _openid: openid, status: 'received' }

  let orders = []
  try {
    const res = await wx.cloud.database().collection('orders')
      .where(baseWhere)
      .orderBy('receiveTime', 'desc')
      .limit(Math.min(limit, 20))
      .get()
    orders = res.data || []
  } catch (orderErr) {
    console.warn('loadUserSpecimens client orderBy fallback', orderErr)
    try {
      const res = await wx.cloud.database().collection('orders')
        .where(baseWhere)
        .limit(Math.min(limit, 20))
        .get()
      orders = (res.data || []).sort((a, b) => {
        const ta = pickReceiveTime(a)
        const tb = pickReceiveTime(b)
        return new Date(tb || 0).getTime() - new Date(ta || 0).getTime()
      })
    } catch (e) {
      // 两条路都没取到：抛给页面显示「加载失败 + 重试」，不当成「还没有藏品」
      console.warn('loadUserSpecimens client failed', e)
      throw e
    }
  }

  const list = []
  for (const order of orders) {
    // 送出的礼赠归受礼人持有（与 getCareSpecimens 同口径）
    if (isHeldGiftElsewhere(order, openid)) continue
    const products = (order.products || []).filter((p) => !isVoucherLikeProduct(p))
    products.forEach((p, i) => {
      if (list.length >= limit) return
      list.push(buildSpecimenItem(order, p, i))
    })
  }
  return list
}

async function loadUserSpecimens(app, options = {}) {
  const limit = options.limit || 50

  try {
    const res = await wx.cloud.callFunction({
      name: 'getCareSpecimens',
      data: { action: 'list', limit }
    })
    const payload = res.result || {}
    if (payload.success && Array.isArray(payload.data)) {
      return payload.data
    }
  } catch (e) {
    console.warn('getCareSpecimens unavailable, client fallback', e)
  }

  return loadUserSpecimensClient(app, options)
}

async function loadCareOrderContext(app, orderId, productId) {
  try {
    const res = await wx.cloud.callFunction({
      name: 'getCareSpecimens',
      data: { action: 'orderContext', orderId, productId }
    })
    const payload = res.result || {}
    if (payload.success) return payload
  } catch (e) {
    console.warn('getCareSpecimens orderContext fallback', e)
  }

  const openid = await ensureOpenId(app)
  if (!openid) return { success: false }

  try {
    const res = await wx.cloud.database().collection('orders').doc(orderId).get()
    const order = res.data
    if (!order || (order._openid !== openid && giftReceiverOf(order) !== openid)) return { success: false, msg: '无权查看' }

    let contextTitle = ''
    const framingName = (order.customMeta && order.customMeta.frame && order.customMeta.frame.name) || ''
    if (productId && order.products) {
      const p = order.products.find((x) => (x.id || x.productId) === productId)
      if (p) contextTitle = p.title || ''
    }
    if (!contextTitle && order.products && order.products[0]) {
      contextTitle = order.products[0].title || ''
    }
    if (!contextTitle && order.customMeta && order.customMeta.specimen) {
      contextTitle = order.customMeta.specimen.title || ''
    }

    return {
      success: true,
      contextTitle,
      framingName,
      isCustom: !!(order.customMeta && order.customMeta.isCustom),
      customCategory: order.customMeta && order.customMeta.specimen
        ? resolveCareCategory(order.customMeta.specimen)
        : ''
    }
  } catch (e) {
    console.warn('loadCareOrderContext client failed', e)
    return { success: false }
  }
}

module.exports = {
  formatReceiveTime,
  buildSpecimenItem,
  loadUserSpecimens,
  loadCareOrderContext,
  companionDaysOf
}
