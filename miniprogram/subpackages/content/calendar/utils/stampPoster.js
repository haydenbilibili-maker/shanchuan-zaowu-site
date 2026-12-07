/**
 * 博物日历 · 集章册一页 → 相册长图（2026-12-07）
 * 600×900 宣纸：月名、本月节气、日历格（已盖 = 小日戳；交节日 = 节气印；节日 = 小邮票），页脚方寸篆印；不含用户信息。
 */
const { drawBrandSeal } = require('../../../../utils/brandSeal')
const { drawTermSeal } = require('./stamps')
const { hairline } = require('./calendarCard')

const PAPER = '#FAF6ED'
const BRASS = '#6B5A24'
const INK = '#2C2C2C'
const CINNABAR = '#9E3B2E'

function miniPostmark(ctx, cx, cy, r, label) {
  ctx.save()
  ctx.translate(cx, cy)
  ctx.rotate((-12 * Math.PI) / 180)
  ctx.globalAlpha = 0.88
  ctx.strokeStyle = CINNABAR
  ctx.fillStyle = CINNABAR
  ctx.lineWidth = 1.6
  ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.stroke()
  ctx.lineWidth = 0.8
  ctx.beginPath(); ctx.arc(0, 0, r - 3, 0, Math.PI * 2); ctx.stroke()
  ctx.beginPath(); ctx.moveTo(-r + 3, -5); ctx.lineTo(r - 3, -5); ctx.moveTo(-r + 3, 5); ctx.lineTo(r - 3, 5); ctx.stroke()
  ctx.font = '600 9px sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(label, 0, 0.5)
  ctx.restore()
}

function paintStampPage(ctx, page, sum, preview, w, h) {
  const m = 40
  ctx.strokeStyle = 'rgba(107, 90, 36, 0.35)'
  ctx.lineWidth = 1
  ctx.strokeRect(18, 18, w - 36, h - 36)
  ctx.fillStyle = BRASS
  ctx.font = '500 14px sans-serif'
  ctx.fillText('STAMP BOOK · 2027', m, m + 14)
  ctx.textAlign = 'right'
  ctx.fillText(`${page.count} / ${page.total}`, w - m, m + 14)
  ctx.textAlign = 'left'
  ctx.fillStyle = INK
  ctx.font = '600 48px serif'
  ctx.fillText(`${page.cn}`, m, m + 74)
  ctx.fillStyle = BRASS
  ctx.font = '500 14px sans-serif'
  ctx.fillText(`${page.en} · 山海造物博物日历集章册`, m + 112, m + 70)
  if (page.terms) {
    ctx.font = '400 15px sans-serif'
    ctx.fillText(`本月节气　${page.terms}`, m, m + 104)
  }
  hairline(ctx, m, m + 120, w - m, m + 120)
  const gx = m, gy = m + 146, cw = (w - m * 2) / 7, ch = 96
  ;['日', '一', '二', '三', '四', '五', '六'].forEach((d, i) => {
    ctx.fillStyle = BRASS
    ctx.font = '500 13px sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText(d, gx + cw * i + cw / 2, gy)
  })
  page.cells.forEach((c, i) => {
    if (c.empty) return
    const col = i % 7, row = Math.floor(i / 7)
    const x = gx + cw * col + cw / 2, y = gy + 18 + row * ch
    ctx.fillStyle = '#5A554C'
    ctx.font = '400 11px sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText(String(c.day), x, y + 8)
    if (c.got) miniPostmark(ctx, x, y + 44, 26, c.label)
    else {
      ctx.save()
      ctx.strokeStyle = 'rgba(107, 90, 36, 0.3)'
      ctx.setLineDash && ctx.setLineDash([2, 3])
      ctx.beginPath(); ctx.arc(x, y + 44, 24, 0, Math.PI * 2); ctx.stroke()
      ctx.restore()
    }
    if (c.term) drawTermSeal(ctx, x + cw / 2 - 12, y + 70, 18, c.term.chars.join(''), { solid: c.got })
    if (c.fest) {
      ctx.save()
      ctx.translate(x - cw / 2 + 18, y + 76)
      ctx.rotate(0.07)
      ctx.strokeStyle = c.got ? c.fest.ink : 'rgba(107, 90, 36, 0.45)'
      ctx.setLineDash && ctx.setLineDash([1.5, 1.5])
      ctx.strokeRect(-16, -8, 32, 15)
      ctx.fillStyle = c.got ? c.fest.ink : 'rgba(107, 90, 36, 0.6)'
      ctx.font = '500 8px sans-serif'
      ctx.textBaseline = 'middle'
      ctx.fillText(c.fest.title, 0, 0)
      ctx.restore()
    }
  })
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  hairline(ctx, m, h - 92, w - m, h - 92)
  ctx.fillStyle = BRASS
  ctx.font = '500 15px sans-serif'
  ctx.fillText(page.full ? '这个月一天不落 · 月满' : '当天打开日签，盖一枚日戳', m, h - 60)
  ctx.font = '400 13px sans-serif'
  ctx.fillText(`全年 日戳 ${sum ? sum.days : 0} · 节气印 ${sum ? sum.terms : 0} · 纪念邮票 ${sum ? sum.fests : 0}`, m, h - 38)
  drawBrandSeal(ctx, w - m - 24, h - 56, page.full ? 52 : 36, { color: CINNABAR, ground: PAPER, rotate: -6 })
  if (preview) {
    ctx.save()
    ctx.translate(w - 110, 120)
    ctx.rotate(0.14)
    ctx.strokeStyle = CINNABAR
    ctx.fillStyle = CINNABAR
    ctx.lineWidth = 2
    ctx.strokeRect(-36, -16, 72, 30)
    ctx.font = '600 16px sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('示 例', 0, 0)
    ctx.restore()
  }
}

function getCanvasNode(selector, component) {
  return new Promise((resolve) => {
    const q = component && component.createSelectorQuery ? component.createSelectorQuery() : wx.createSelectorQuery()
    q.select(selector).fields({ node: true, size: true }).exec((res) => resolve(res && res[0] && res[0].node ? res[0].node : null))
  })
}

async function renderStampPage(selector, component, page, sum, preview) {
  try {
    const w = 600, h = 900, dpr = 2
    const canvas = await getCanvasNode(selector, component)
    if (!canvas || !page) return ''
    canvas.width = w * dpr
    canvas.height = h * dpr
    const ctx = canvas.getContext('2d')
    ctx.scale(dpr, dpr)
    ctx.fillStyle = PAPER
    ctx.fillRect(0, 0, w, h)
    paintStampPage(ctx, page, sum, preview, w, h)
    return await new Promise((resolve) => {
      wx.canvasToTempFilePath({
        canvas, x: 0, y: 0, width: w, height: h, destWidth: w * dpr, destHeight: h * dpr, fileType: 'png',
        success: (r) => resolve(r.tempFilePath || ''),
        fail: () => resolve('')
      })
    })
  } catch (e) {
    console.warn('[stampPoster] render failed', e && e.message)
    return ''
  }
}

module.exports = { renderStampPage, paintStampPage }
