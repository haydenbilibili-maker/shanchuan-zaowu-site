/**
 * 博物日历 · 日签画布（2026-12-06）
 *
 * 两种画幅，都画在页面里一块离屏 2d canvas 上：
 *   share  5:4（500×400）：转发卡片封面。只有日期、节气与物种，不含任何用户信息（同 utils/brandShareCard 口径）。
 *   poster 2:3（600×900）：「保存日签」到相册的整页日签，含短文。
 * 纸面是宣纸主场（VI §2「纸品仪式面」）：墨 #2C2C2C、黄铜 700 #6B5A24、发丝线；印章是细线描边。
 *
 * 用法：
 *   const { renderCalendarCard } = require('../utils/calendarCard')
 *   const path = await renderCalendarCard('#calendarCanvas', this, day, 'share')
 */
const PAPER = '#FAF6ED'
const INK = '#2C2C2C'
const INK_SOFT = '#5A554C'
const BRASS = '#6B5A24'
const RULE = 'rgba(107, 90, 36, 0.35)'
const SEAL = '#9E3B2E'

const SIZES = {
  share: { w: 500, h: 400 },
  poster: { w: 600, h: 900 }
}

/** 按宽度折行（中文逐字，拉丁按词不拆） */
function wrapText(ctx, text, maxWidth, maxLines) {
  const tokens = String(text || '').match(/[A-Za-z0-9.'-]+\s?|[\s\S]/g) || []
  const lines = []
  let line = ''
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i]
    if (ctx.measureText(line + t).width > maxWidth && line) {
      lines.push(line)
      line = t.replace(/^\s+/, '')
      if (lines.length === maxLines) break
    } else {
      line += t
    }
  }
  if (lines.length < maxLines && line) lines.push(line)
  if (lines.length === maxLines && tokens.join('').length > lines.join('').length) {
    let last = lines[maxLines - 1]
    while (last && ctx.measureText(last + '…').width > maxWidth) last = last.slice(0, -1)
    lines[maxLines - 1] = last + '…'
  }
  return lines
}

function hairline(ctx, x1, y1, x2, y2) {
  ctx.save()
  ctx.strokeStyle = RULE
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(x1, y1)
  ctx.lineTo(x2, y2)
  ctx.stroke()
  ctx.restore()
}

/** 细线描边的方印：节气 · 候应 */
function outlineSeal(ctx, x, y, text, size) {
  ctx.save()
  ctx.font = `500 ${size}px serif`
  const w = ctx.measureText(text).width + size * 1.4
  const h = size * 2
  ctx.strokeStyle = BRASS
  ctx.lineWidth = 1.2
  ctx.strokeRect(x, y, w, h)
  ctx.strokeRect(x + 3, y + 3, w - 6, h - 6)
  ctx.fillStyle = BRASS
  ctx.textBaseline = 'middle'
  ctx.fillText(text, x + size * 0.7, y + h / 2 + 1)
  ctx.restore()
  return w
}

function brandStamp(ctx, cx, cy, size) {
  ctx.save()
  ctx.strokeStyle = SEAL
  ctx.lineWidth = 1.5
  ctx.strokeRect(cx - size / 2, cy - size / 2, size, size)
  ctx.fillStyle = SEAL
  ctx.font = `600 ${Math.round(size * 0.34)}px serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('山', cx, cy - size * 0.19)
  ctx.fillText('海', cx, cy + size * 0.2)
  ctx.restore()
}

function paintShare(ctx, day, w, h) {
  const m = 36
  ctx.fillStyle = BRASS
  ctx.font = '500 15px sans-serif'
  ctx.fillText(`2027 · ${day.monthCn} · ${day.monthEn}`, m, m + 14)
  ctx.textAlign = 'right'
  ctx.fillText(`No.${day.no} / ${day.total}`, w - m, m + 14)
  ctx.textAlign = 'left'
  hairline(ctx, m, m + 30, w - m, m + 30)

  // 左：大日期
  ctx.fillStyle = INK
  ctx.font = '600 128px serif'
  ctx.fillText(String(day.day), m - 4, 196)
  ctx.font = '400 17px sans-serif'
  ctx.fillStyle = INK_SOFT
  ctx.fillText(`${day.weekday} · ${day.lunar}`, m, 232)
  outlineSeal(ctx, m, 252, `${day.term} · ${day.hou}`, 16)
  if (day.festival) {
    ctx.fillStyle = BRASS
    ctx.font = '500 16px sans-serif'
    ctx.fillText(day.festival, m, 318)
  }

  // 右：物种
  const rx = 262
  hairline(ctx, rx - 22, m + 52, rx - 22, h - m - 40)
  ctx.fillStyle = INK
  ctx.font = '600 34px serif'
  wrapText(ctx, day.nameZh, w - m - rx, 2).forEach((ln, i) => ctx.fillText(ln, rx, 118 + i * 40))
  ctx.fillStyle = BRASS
  ctx.font = 'italic 400 16px serif'
  wrapText(ctx, day.nameLatin, w - m - rx, 2).forEach((ln, i) => ctx.fillText(ln, rx, 168 + i * 22))
  ctx.fillStyle = INK_SOFT
  ctx.font = '400 15px sans-serif'
  wrapText(ctx, day.essay, w - m - rx, 6).forEach((ln, i) => ctx.fillText(ln, rx, 222 + i * 24))

  hairline(ctx, m, h - m - 22, w - m, h - m - 22)
  ctx.fillStyle = BRASS
  ctx.font = '500 14px sans-serif'
  ctx.fillText('山海造物 · 博物日历 2027', m, h - m + 2)
  brandStamp(ctx, w - m - 14, h - m - 4, 26)
}

function paintPoster(ctx, day, w, h) {
  const m = 48
  ctx.strokeStyle = RULE
  ctx.lineWidth = 1
  ctx.strokeRect(20, 20, w - 40, h - 40)

  ctx.fillStyle = BRASS
  ctx.font = '500 17px sans-serif'
  ctx.fillText(`2027 · ${day.monthCn}`, m, m + 22)
  ctx.textAlign = 'right'
  ctx.fillText(`No.${day.no} / ${day.total}`, w - m, m + 22)
  ctx.textAlign = 'center'
  ctx.font = '500 14px sans-serif'
  ctx.fillText(day.monthEn, w / 2, m + 22)

  ctx.fillStyle = INK
  ctx.font = '600 200px serif'
  ctx.fillText(String(day.day), w / 2, 288)
  ctx.font = '400 20px sans-serif'
  ctx.fillStyle = INK_SOFT
  ctx.fillText(`${day.weekday} · 农历${day.lunar} · ${day.ganzhiYear}`, w / 2, 330)
  ctx.textAlign = 'left'
  ctx.font = '500 18px serif'
  const sealText = `${day.term} · ${day.houIdx} · ${day.hou}`
  const sw = ctx.measureText(sealText).width + 18 * 1.4
  outlineSeal(ctx, (w - sw) / 2, 356, sealText, 18)
  if (day.festival) {
    ctx.textAlign = 'center'
    ctx.fillStyle = BRASS
    ctx.font = '500 18px sans-serif'
    ctx.fillText(day.festival, w / 2, 424)
    ctx.textAlign = 'left'
  }

  hairline(ctx, m, 450, w - m, 450)
  ctx.fillStyle = INK
  ctx.font = '600 44px serif'
  ctx.fillText(day.nameZh, m, 512)
  ctx.fillStyle = BRASS
  ctx.font = 'italic 400 22px serif'
  ctx.fillText(day.nameLatin, m, 548)
  ctx.fillStyle = INK_SOFT
  ctx.font = '400 17px sans-serif'
  ctx.fillText(`${day.category} · ${day.origin}`.slice(0, 32), m, 584)

  ctx.fillStyle = INK
  ctx.font = '400 21px sans-serif'
  wrapText(ctx, day.essay, w - m * 2, 7).forEach((ln, i) => ctx.fillText(ln, m, 638 + i * 36))

  hairline(ctx, m, h - 92, w - m, h - 92)
  ctx.fillStyle = BRASS
  ctx.font = '500 16px sans-serif'
  ctx.fillText('山海造物 · 博物日历 2027', m, h - 58)
  ctx.font = '400 14px sans-serif'
  ctx.fillText('把山海带回家 · Bring Nature Home', m, h - 36)
  brandStamp(ctx, w - m - 20, h - 54, 40)
}

function getCanvasNode(selector, component) {
  return new Promise((resolve) => {
    const q = component && component.createSelectorQuery ? component.createSelectorQuery() : wx.createSelectorQuery()
    q.select(selector)
      .fields({ node: true, size: true })
      .exec((res) => resolve(res && res[0] && res[0].node ? res[0].node : null))
  })
}

/**
 * @param {string} selector  离屏 canvas 的选择器
 * @param {*} component      页面实例（this）
 * @param {object} day       calendarData.dayView() 的结果
 * @param {'share'|'poster'} mode
 * @returns {Promise<string>} 临时文件路径；失败返回 ''
 */
async function renderCalendarCard(selector, component, day, mode) {
  try {
    const size = SIZES[mode] || SIZES.share
    const canvas = await getCanvasNode(selector, component)
    if (!canvas || !day) return ''
    const dpr = 2
    canvas.width = size.w * dpr
    canvas.height = size.h * dpr
    const ctx = canvas.getContext('2d')
    ctx.scale(dpr, dpr)
    ctx.fillStyle = PAPER
    ctx.fillRect(0, 0, size.w, size.h)
    ctx.textBaseline = 'alphabetic'
    ctx.textAlign = 'left'
    if (mode === 'poster') paintPoster(ctx, day, size.w, size.h)
    else paintShare(ctx, day, size.w, size.h)
    return await new Promise((resolve) => {
      wx.canvasToTempFilePath({
        canvas,
        x: 0,
        y: 0,
        width: size.w,
        height: size.h,
        destWidth: size.w * dpr,
        destHeight: size.h * dpr,
        fileType: mode === 'poster' ? 'png' : 'jpg',
        quality: 0.92,
        success: (r) => resolve(r.tempFilePath || ''),
        fail: () => resolve('')
      })
    })
  } catch (e) {
    console.warn('[calendarCard] render failed', e && e.message)
    return ''
  }
}

module.exports = { renderCalendarCard, paintShare, paintPoster, SIZES, wrapText }
