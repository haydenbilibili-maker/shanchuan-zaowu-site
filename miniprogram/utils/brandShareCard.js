/**
 * 品牌分享封面（2026-12-05）：onShare 不给 imageUrl 时微信会截页顶（含昵称），
 * 故用离屏 canvas 画 500×400 固定品牌卡。用法见首页 #brandShareCanvas。
 */
const { drawBrandSeal } = require('./brandSeal')
const W = 500
const H = 400

function loadImage(canvas, src) {
  return new Promise((resolve) => {
    if (!src) return resolve(null)
    const img = canvas.createImage()
    let done = false
    const finish = (v) => { if (!done) { done = true; resolve(v) } }
    img.onload = () => finish(img)
    img.onerror = () => finish(null)
    setTimeout(() => finish(null), 4000)
    img.src = src
  })
}

/** cloud:// → 临时文件；http(s) → getImageInfo 落本地；本地路径原样 */
function toLocalPath(src) {
  const s = String(src || '').trim()
  if (!s) return Promise.resolve('')
  if (s.indexOf('cloud://') === 0) {
    return new Promise((resolve) => {
      if (!wx.cloud || !wx.cloud.downloadFile) return resolve('')
      wx.cloud.downloadFile({ fileID: s, success: (r) => resolve(r.tempFilePath || ''), fail: () => resolve('') })
    })
  }
  if (/^https?:\/\//.test(s)) {
    return new Promise((resolve) => {
      wx.getImageInfo({ src: s, success: (r) => resolve(r.path || ''), fail: () => resolve('') })
    })
  }
  return Promise.resolve(s)
}

function drawCover(ctx, img, x, y, w, h) {
  const iw = img.width || 1
  const ih = img.height || 1
  const scale = Math.max(w / iw, h / ih)
  const sw = w / scale
  const sh = h / scale
  ctx.drawImage(img, (iw - sw) / 2, (ih - sh) / 2, sw, sh, x, y, w, h)
}

/** 方寸篆印（VIS 3.0 方案 B）实心朱砂钤印：分享卡是赠予性质的纸品面，几何与 utils/brandSeal.js 同源 */
function drawSeal(ctx, cx, cy, size) {
  drawBrandSeal(ctx, cx, cy, size, { color: '#9E3B2E', ground: '#F2EDE4', rotate: -6 })
}

/**
 * @param {*} canvas  2d canvas node
 * @param {{ photo?: any, kicker?: string, line?: string }} opts photo 为已加载的 Image
 */
function paintBrandShareCard(canvas, opts = {}) {
  const dpr = 2
  canvas.width = W * dpr
  canvas.height = H * dpr
  const ctx = canvas.getContext('2d')
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.scale(dpr, dpr)
  ctx.textBaseline = 'alphabetic'

  const kicker = String(opts.kicker || "NATURE'S CREATIONS")
  const line = String(opts.line || '自然标本 · 博物美学')

  if (opts.photo) {
    drawCover(ctx, opts.photo, 0, 0, W, H)
    const g = ctx.createLinearGradient(0, H * 0.42, 0, H)
    g.addColorStop(0, 'rgba(20, 18, 15, 0)')
    g.addColorStop(1, 'rgba(20, 18, 15, 0.88)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, W, H)
    // 细黄铜内框，统一品牌感
    ctx.strokeStyle = 'rgba(196, 167, 108, 0.55)'
    ctx.lineWidth = 1.5
    ctx.strokeRect(14, 14, W - 28, H - 28)
    drawSeal(ctx, 56, H - 62, 46)
    ctx.textAlign = 'left'
    ctx.fillStyle = '#C4A76C'
    ctx.font = '500 13px sans-serif'
    ctx.fillText(kicker, 94, H - 74)
    ctx.fillStyle = '#F4EFE6'
    ctx.font = '600 22px serif'
    ctx.fillText(line, 94, H - 46)
    return
  }

  // 纯品牌卡
  ctx.fillStyle = '#1A1814'
  ctx.fillRect(0, 0, W, H)
  ctx.strokeStyle = 'rgba(196, 167, 108, 0.6)'
  ctx.lineWidth = 2
  ctx.strokeRect(22, 22, W - 44, H - 44)
  ctx.strokeStyle = 'rgba(196, 167, 108, 0.28)'
  ctx.lineWidth = 1
  ctx.strokeRect(32, 32, W - 64, H - 64)
  drawSeal(ctx, W / 2, 132, 72)
  ctx.textAlign = 'center'
  ctx.fillStyle = '#F4EFE6'
  ctx.font = '600 34px serif'
  ctx.fillText('山海造物', W / 2, 230)
  ctx.fillStyle = '#C4A76C'
  ctx.font = '500 14px sans-serif'
  ctx.fillText(kicker, W / 2, 262)
  ctx.fillStyle = '#D9D3C6'
  ctx.font = '400 18px serif'
  ctx.fillText(line, W / 2, 304)
  ctx.textAlign = 'left'
}

/**
 * 在页面离屏 canvas 上画品牌封面并导出临时文件路径；失败返回 ''（调用方降级为不传 imageUrl 以外的固定行为）
 * @returns {Promise<string>}
 */
function renderBrandShareImage(selector, page, opts = {}) {
  return new Promise((resolve) => {
    try {
      wx.createSelectorQuery()
        .in(page)
        .select(selector)
        .fields({ node: true, size: true })
        .exec(async (res) => {
          const canvas = res && res[0] && res[0].node
          if (!canvas) return resolve('')
          let photo = null
          try {
            const local = await toLocalPath(opts.photoSrc)
            photo = local ? await loadImage(canvas, local) : null
          } catch (e) {
            photo = null
          }
          try {
            paintBrandShareCard(canvas, { ...opts, photo })
          } catch (e) {
            try { paintBrandShareCard(canvas, { ...opts, photo: null }) } catch (e2) { return resolve('') }
          }
          wx.canvasToTempFilePath({
            canvas,
            x: 0,
            y: 0,
            width: W * 2,
            height: H * 2,
            destWidth: W * 2,
            destHeight: H * 2,
            fileType: 'jpg',
            quality: 0.9,
            success: (r) => resolve(r.tempFilePath || ''),
            fail: () => resolve('')
          })
        })
    } catch (e) {
      resolve('')
    }
  })
}

/** 分享时用：已画好就直接给；没画好就给一个 ≤2.5s 的 promise（微信最多等 3s），画不出来回落到固定封面路径 */
function shareImagePayload(page, base, render) {
  const ready = page && page._shareImageUrl
  if (ready) return { ...base, imageUrl: ready }
  const fallback = { ...base, imageUrl: BRAND_FALLBACK_IMAGE }
  return {
    ...fallback,
    promise: new Promise((resolve) => {
      let done = false
      const t = setTimeout(() => { if (!done) { done = true; resolve(fallback) } }, 2500)
      Promise.resolve(render()).then((path) => {
        if (done) return
        done = true
        clearTimeout(t)
        resolve(path ? { ...base, imageUrl: path } : fallback)
      }).catch(() => {
        if (done) return
        done = true
        clearTimeout(t)
        resolve(fallback)
      })
    })
  }
}

/** 兜底封面：主包里已有的品牌图（不含任何用户信息），只在画布不可用时用 */
const BRAND_FALLBACK_IMAGE = '/assets/brand/share-fallback.jpg'

/** Tab 分享（缺钩子则转发置灰）；cart/user 的 path 落到首页，封面一律品牌图 */
const TAB_SHARE = {
  category: ['山海造物 · 馆藏', '/pages/category/index'],
  atelier: ['山海造物 · 标本工坊', '/pages/atelier/index'],
  cart: ['山海造物 · 把山海带回家', '/pages/index/index'],
  user: ['山海造物 · 把山海带回家', '/pages/index/index']
}
function tabShareAppMessage(k) {
  const t = TAB_SHARE[k]
  return { title: t[0], path: t[1], imageUrl: BRAND_FALLBACK_IMAGE }
}
function tabShareTimeline(k) {
  return { title: TAB_SHARE[k][0], imageUrl: BRAND_FALLBACK_IMAGE }
}

/** 任意页会话分享：固定品牌封面，避免微信截页面 */
function pageShareAppMessage(title, path) {
  return { title: String(title || '山海造物'), path: String(path || '/pages/index/index'), imageUrl: BRAND_FALLBACK_IMAGE }
}

/** 任意页朋友圈分享：固定品牌封面 */
function pageShareTimeline(title) {
  return { title: String(title || '山海造物'), imageUrl: BRAND_FALLBACK_IMAGE }
}

module.exports = {
  renderBrandShareImage,
  shareImagePayload,
  paintBrandShareCard,
  tabShareAppMessage,
  tabShareTimeline,
  pageShareAppMessage,
  pageShareTimeline,
  TAB_SHARE,
  BRAND_FALLBACK_IMAGE,
  W,
  H
}
