/**
 * 礼赠元数据规范化（makeOrder / fulfill / manageGift 共用逻辑副本）
 */
const crypto = require('crypto')

const DELIVERY_TYPES = {
  invite_address: true,
  ship_to_receiver: true,
  ship_to_self: true,
  store_pickup: true
}

const DEFAULT_ADDRESS_TIMEOUT_DAYS = 7

/** 礼笺正文字数上限 —— 必须与小程序 `subpackages/feature/gift/giftShareCard.js` 的 `GIFT_NOTE_MAX_CHARS` **同源**。
 *  云函数与小程序是两个部署单元（不能 require 同一份），故用**同值 + 守卫断言**钉住
 *  （check:gift-sticker-layout：5 份副本的该值必须 === 该常量）。
 *  为什么是 140（P0-2，2026-09-21 产品负责人点名放行）：贴纸版式在 >~158 字时**一行都不画**
 *  （容量悬崖），而服务端原先收 200 字 → 存量 141–200 字礼笺打印**整段空白**。
 *  处置口径（产品负责人 2026-09-21 定）：**不迁移、不改数据**（稳定期纪律禁止改生产数据）
 *  ⇒ 存量超长礼笺由打印路径**截断 + 告警**兜底，服务端从源头收紧到 140。 */
const GIFT_NOTE_MAX_CHARS = 140

function createShareToken() {
  return crypto.randomBytes(16).toString('hex')
}

/** 自提领取码：短码便于口播 + 扫码 payload GIFT:{code} */
function createClaimCode() {
  return crypto.randomBytes(5).toString('hex').toUpperCase()
}

function normalizeGiftMeta(raw, { generateToken = false, generateClaim = false } = {}) {
  const src = raw && typeof raw === 'object' ? raw : null
  if (!src) return null

  const deliveryType = DELIVERY_TYPES[src.deliveryType]
    ? src.deliveryType
    : 'invite_address'
  const hidePrice = src.hidePrice !== false
  const cardBody = String(src.cardBody || '').trim().slice(0, GIFT_NOTE_MAX_CHARS)
  const cardSignature = String(src.cardSignature || '').trim().slice(0, 20)
  /** 受赠人名：recipientName / toName / salutation 同源 */
  const recipientName = String(
    src.recipientName || src.toName || src.salutation || ''
  ).trim().slice(0, 40)
  const timeoutDays = Math.min(
    30,
    Math.max(1, parseInt(src.addressTimeoutDays || DEFAULT_ADDRESS_TIMEOUT_DAYS, 10) || DEFAULT_ADDRESS_TIMEOUT_DAYS)
  )

  const claimStatus = ['ready', 'claimed', 'none'].includes(src.claimStatus)
    ? src.claimStatus
    : 'none'

  const voiceFileID = String(src.voiceFileID || '').trim().slice(0, 512)
  const voiceDurationRaw = parseInt(src.voiceDuration, 10) || 0
  const voiceDuration = voiceFileID
    ? Math.min(60, Math.max(0, voiceDurationRaw))
    : 0

  const meta = {
    deliveryType,
    hidePrice,
    cardBody,
    cardSignature,
    voiceFileID: voiceDuration > 0 ? voiceFileID : '',
    voiceDuration: voiceDuration > 0 ? voiceDuration : 0,
    recipientName,
    salutation: recipientName,
    templateId: String(src.templateId || '').trim().slice(0, 40),
    addressTimeoutDays: timeoutDays,
    acceptStatus: src.acceptStatus === 'accepted' ? 'accepted' : 'none',
    addressStatus: src.addressStatus === 'submitted' ? 'submitted' : 'none',
    nudgeCount: Math.max(0, parseInt(src.nudgeCount, 10) || 0),
    lastNudgeAt: src.lastNudgeAt || null,
    nudgeAutoDay3: !!src.nudgeAutoDay3,
    nudgeAutoDay6: !!src.nudgeAutoDay6,
    acceptedAt: src.acceptedAt || null,
    addressSubmittedAt: src.addressSubmittedAt || null,
    expireAt: src.expireAt || null,
    receiverOpenid: src.receiverOpenid || '',
    receiverPhoneMasked: src.receiverPhoneMasked || '',
    shareToken: String(src.shareToken || '').trim(),
    storeId: String(src.storeId || '').trim().slice(0, 64),
    storeName: String(src.storeName || '').trim().slice(0, 80),
    claimCode: String(src.claimCode || '').trim().toUpperCase().slice(0, 24),
    claimStatus,
    claimedAt: src.claimedAt || null,
    claimedByStaff: src.claimedByStaff || '',
    phase: 'mvp'
  }

  if (generateToken && !meta.shareToken) {
    meta.shareToken = createShareToken()
  }
  if (generateClaim && deliveryType === 'store_pickup' && !meta.claimCode) {
    meta.claimCode = createClaimCode()
    meta.claimStatus = meta.claimStatus === 'claimed' ? 'claimed' : 'ready'
  }

  return meta
}

function isInviteAddressGift(orderOrMeta) {
  const meta = orderOrMeta && orderOrMeta.giftMeta
    ? orderOrMeta.giftMeta
    : orderOrMeta
  return !!(meta && meta.deliveryType === 'invite_address')
}

function isGiftOrder(order) {
  return !!(order && (order.source === 'gift' || order.giftMeta))
}

function needsAddressBeforeShip(order) {
  if (!isInviteAddressGift(order)) return false
  const meta = order.giftMeta || {}
  if (meta.addressStatus === 'submitted') return false
  if (order.status === 'paid_awaiting_address') return true
  return order.status === 'paid' && meta.addressStatus !== 'submitted'
}

function maskPhone(phone) {
  const s = String(phone || '').replace(/\s/g, '')
  if (s.length < 7) return s
  return `${s.slice(0, 3)}****${s.slice(-4)}`
}

/** 展示层地址脱敏：详址只留首尾，手机掩码；管理端履约请用原文 */
function maskAddress(addr) {
  const a = addr && typeof addr === 'object' ? addr : {}
  const name = String(a.name || '').trim()
  const phone = maskPhone(a.phone || '')
  const region = Array.isArray(a.region)
    ? a.region.map((x) => String(x || '').trim()).filter(Boolean)
    : []
  const detailRaw = String(a.detail || '').trim()
  let detail = detailRaw
  if (detailRaw.length > 6) {
    detail = `${detailRaw.slice(0, 2)}****${detailRaw.slice(-2)}`
  } else if (detailRaw.length > 2) {
    detail = `${detailRaw.slice(0, 1)}**`
  }
  const line = [region.join(' '), detail].filter(Boolean).join(' ')
  return {
    name: name ? `${name.slice(0, 1)}${name.length > 1 ? '**' : ''}` : '',
    phone,
    region,
    detail,
    line: line || ''
  }
}

function buildProductSnapshot(products, { hidePrice = true } = {}) {
  return (products || []).map((p) => {
    const rawType = p && p.protectionType
    const hasType = rawType != null && String(rawType).trim() !== ''
    return {
      title: p.title || p.name || '',
      latinName: p.latinName || p.latin || '',
      image: p.image || '',
      skuLabel: p.skuLabel || '',
      count: p.count || 1,
      price: hidePrice ? undefined : p.price,
      productId: p.productId || p.id || p._id || '',
      // 2026-12-02：礼赠页要与首页同一套敏感形态展示 —— 快照必须带出该标记
      sensitiveBlur: p.sensitiveBlur === true || p.contentWarning === true,
      ...(hasType ? { protectionType: String(rawType).trim() } : {})
    }
  })
}

function computeExpireAt(fromDate, days) {
  const base = fromDate instanceof Date ? fromDate.getTime() : Date.now()
  const d = Math.min(30, Math.max(1, parseInt(days, 10) || DEFAULT_ADDRESS_TIMEOUT_DAYS))
  return new Date(base + d * 24 * 60 * 60 * 1000)
}

module.exports = {
  DELIVERY_TYPES,
  DEFAULT_ADDRESS_TIMEOUT_DAYS,
  createShareToken,
  createClaimCode,
  normalizeGiftMeta,
  isInviteAddressGift,
  isGiftOrder,
  needsAddressBeforeShip,
  maskPhone,
  maskAddress,
  buildProductSnapshot,
  computeExpireAt
}
