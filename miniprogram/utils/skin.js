/**
 * 多皮肤模式（2026-12-07）—— 当前皮肤的唯一出口（主包，尽量小）
 *
 * 真源：云函数 getContentDisplayFlags 按**服务端北京时间**算好的 flags.skin（{ id, name, until }）；
 * 开关与档期由超管在工作台「皮肤」页设置（app_skin_config/main）。
 * 预览：超管在工作台点「在本机预览」→ 本地写 SKIN_PREVIEW（带到期时间），只影响这台手机。
 * 皮肤外观（花环、雪、节日卡）在分包 plays/components/SkinDeco，主包这里只给 id 与订阅。
 */
const SKIN_IDS = ['christmas']
const PREVIEW_KEY = 'SKIN_PREVIEW'

let current = null
const listeners = []

function fromFlags(flags) {
  const s = flags && flags.skin
  return s && SKIN_IDS.indexOf(s.id) >= 0 ? s.id : ''
}

function previewId() {
  try {
    const p = wx.getStorageSync(PREVIEW_KEY)
    if (p && SKIN_IDS.indexOf(p.id) >= 0 && p.until > Date.now()) return p.id
  } catch (e) { /* ignore */ }
  return null
}

function resolveSkin(flags) {
  const p = previewId()
  return p !== null ? p : fromFlags(flags)
}

/** 同步读：首屏用缓存的开关，没有就是默认皮肤（''） */
function currentSkinId() {
  if (current !== null) return current
  try {
    const { getCachedContentDisplayFlags } = require('./contentDisplayFlags')
    const c = getCachedContentDisplayFlags()
    current = resolveSkin(c && c.flags)
  } catch (e) {
    current = previewId() || ''
  }
  return current
}

/** 开关回来时由 contentDisplayFlags 调用：皮肤变了才通知 */
function publishSkin(flags) {
  const id = resolveSkin(flags)
  if (id === current) return
  current = id
  listeners.slice().forEach((fn) => {
    try { fn(id) } catch (e) { /* ignore */ }
  })
}

function subscribeSkin(fn) {
  listeners.push(fn)
  return () => {
    const i = listeners.indexOf(fn)
    if (i >= 0) listeners.splice(i, 1)
  }
}

/** 组件挂载时调一次：走开关的 SWR 缓存，不会狂打云函数 */
function ensureSkin() {
  try {
    const { fetchContentDisplayFlags } = require('./contentDisplayFlags')
    fetchContentDisplayFlags().then((r) => publishSkin(r && r.flags)).catch(() => {})
  } catch (e) { /* ignore */ }
}

/** 超管本机预览（hours 小时后自动失效）；id 为空 = 结束预览 */
function setSkinPreview(id, hours) {
  try {
    if (id && SKIN_IDS.indexOf(id) >= 0) wx.setStorageSync(PREVIEW_KEY, { id, until: Date.now() + (hours || 2) * 3600 * 1000 })
    else wx.removeStorageSync(PREVIEW_KEY)
  } catch (e) { /* ignore */ }
  let flags = null
  try {
    const c = require('./contentDisplayFlags').getCachedContentDisplayFlags()
    flags = c && c.flags
  } catch (e) { /* ignore */ }
  publishSkin(flags)
}

function previewSkinId() {
  return previewId()
}

module.exports = { SKIN_IDS, PREVIEW_KEY, currentSkinId, publishSkin, subscribeSkin, ensureSkin, setSkinPreview, previewSkinId }
