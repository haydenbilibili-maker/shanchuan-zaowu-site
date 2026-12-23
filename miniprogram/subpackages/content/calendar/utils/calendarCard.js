/**
 * 博物日历 · 日签画布（2026-12-06）
 *
 * 三种画幅，都画在页面里一块离屏 2d canvas 上：
 * 落款统一用方寸篆印（2026-12-07）。
 *   share  5:4（500×400）：转发卡片封面。只有日期、节气与物种，不含任何用户信息（同 utils/brandShareCard 口径）。
 *   poster 600×1100：「保存日签」到相册的整页日签：刻版线描、短文、古名典籍与物候（2.0）；
 *          页脚右下印小程序码（assets/mp-code.jpg，2026-12-07），长按识别 / 扫一扫进小程序翻看全年。
 *   2.0 起两种画幅都带当天的刻版线描（plates/plateCanvas 把同一份 SVG 翻成 canvas 调用）、交节日钤节气印、当天已盖戳时叠日戳。
 * 纸面是宣纸主场（VI §2「纸品仪式面」）：墨 #2C2C2C、黄铜 700 #6B5A24、发丝线；印章是细线描边。
 *
 * 用法：
 *   const { renderCalendarCard } = require('../utils/calendarCard')
 *   const path = await renderCalendarCard('#calendarCanvas', this, day, 'share')
 */
const { drawBrandSeal } = require('../../../../utils/brandSeal')
const { plateSvg } = require('../plates/index')
const { drawPlate } = require('../plates/plateCanvas')
const { drawPostmark, drawTermSeal, festStampView, drawFestStamp } = require('./stamps')
const { sunTimes, moonPhase } = require('./sky')

const PAPER = '#FAF6ED'
const INK = '#2C2C2C'
const INK_SOFT = '#5A554C'
const BRASS = '#6B5A24'
const RULE = 'rgba(107, 90, 36, 0.35)'
const SEAL = '#9E3B2E'

const SIZES = {
  share: { w: 500, h: 400 },
  poster: { w: 600, h: 1100 },
  year: { w: 600, h: 840 }
}

/** 页脚小程序码（产品负责人提供的「山海造物」小程序码；扫码进小程序首页） */
const QR_SRC = '/subpackages/content/calendar/assets/mp-code.jpg'
const QR = 92
const FOOT = 136

/** 刻版线描（黄铜墨色）画进 (x, y, size) */
function plate(ctx, day, x, y, size, ink) {
  try {
    drawPlate(ctx, plateSvg(day.mmdd, ink || '#5A4426'), x, y, size)
  } catch (e) {
    console.warn('[calendarCard] plate failed', e && e.message)
  }
}

/** 按宽度折行（中文逐字，拉丁按词不拆） */
function wrapText(ctx, text, maxWidth, maxLines) {
  const tokens = String(text || '').match(/[A-Za-z0-9.'-]+\s?|[\s\S]/g) || []
  const lines = []
  let line = ''
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i]
    // 避头：句读与右括号不起新行，挂在行尾（「…标本\n。」这种断法）
    if (ctx.measureText(line + t).width > maxWidth && line && !/^[，。、；：！？」』）》…,.;:!?)]/.test(t)) {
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

/** 品牌落款：方寸篆印（VIS 3.0 方案 B）实心朱砂钤印，与 utils/brandSeal.js 同一份几何 */
function brandStamp(ctx, cx, cy, size) {
  drawBrandSeal(ctx, cx, cy, size, { color: SEAL, ground: PAPER, rotate: -6 })
}

// 年鉴只使用公开物种元数据与本机汇总，不绘制笔记正文、订单、身份或门店信息。
function paintYear(ctx, species, w, h, stats) {
  ctx.save()
  const middle = w / 2
  ctx.strokeStyle = BRASS
  ctx.lineWidth = 1
  ctx.strokeRect(22, 22, w - 44, h - 44)
  ctx.strokeRect(28, 28, w - 56, h - 56)
  ctx.fillStyle = BRASS
  ctx.font = '16px monospace'
  ctx.fillText('SHANHAI   /   FOUR SEASONS', 52, 68)
  ctx.textAlign = 'right'
  ctx.fillText(stats.preview ? '2027 · 预览' : '2027', w - 52, 68)
  hairline(ctx, 50, 89, w - 50, 89)
  ctx.textAlign = 'center'
  ctx.fillStyle = INK
  ctx.font = '38px serif'
  ctx.fillText('我的四季观察', middle, 148)
  plate(ctx, species, middle - 136, 168, 272)
  ctx.font = '30px serif'
  ctx.fillText(species.name, middle, 480, w - 110)
  ctx.font = 'italic 17px serif'
  ctx.fillStyle = BRASS
  ctx.fillText(species.latin, middle, 511, w - 104)
  ctx.font = '18px serif'
  ctx.fillText(species.term + '  ·  ' + species.category, middle, 546)
  hairline(ctx, 50, 572, w - 50, 572)
  const cells = [[stats.total, '收录日签'], [stats.classes, '收录门类'], [stats.progress, '观察节气']]
  cells.forEach(([n, label], i) => {
    ctx.fillStyle = INK
    ctx.font = '36px serif'
    ctx.fillText(String(n), 135 + i * 165, 628)
    ctx.fillStyle = BRASS
    ctx.font = '18px serif'
    ctx.fillText(label, 135 + i * 165, 661)
  })
  hairline(ctx, 50, 691, w - 50, 691)
  ctx.textAlign = 'left'
  ctx.font = '23px serif'
  ctx.fillText('山海造物  ·  博物日历', 56, 742)
  ctx.fillStyle = INK_SOFT
  ctx.font = '17px serif'
  ctx.fillText('本机手记  /  按 2027 年日签日期整理', 56, 775)
  brandStamp(ctx, w - 94, 752, 64)
  ctx.restore()
}

function paintShare(ctx, day, w, h, opt = {}) {
  const m = 32
  ctx.fillStyle = BRASS
  ctx.font = '500 15px sans-serif'
  ctx.fillText(`2027 · ${day.monthCn} · ${day.monthEn}`, m, m + 14)
  ctx.textAlign = 'right'
  ctx.fillText(`No.${day.no} / ${day.total}`, w - m, m + 14)
  ctx.textAlign = 'left'
  hairline(ctx, m, m + 28, w - m, m + 28)

  // 左：大日期 + 节气
  ctx.fillStyle = INK
  ctx.font = '600 120px serif'
  ctx.fillText(String(day.day), m - 4, 186)
  ctx.font = '400 16px sans-serif'
  ctx.fillStyle = INK_SOFT
  ctx.fillText(`${day.weekday} · ${day.lunar}`, m, 220)
  if (day.jieqi) {
    drawTermSeal(ctx, m + 24, 268, 40, day.jieqi, { solid: true })
    ctx.fillStyle = BRASS
    ctx.font = '500 15px serif'
    ctx.fillText(`${day.jieqi}交节 · ${day.hou}`, m + 54, 274)
  } else outlineSeal(ctx, m, 246, `${day.term} · ${day.hou}`, 15)
  if (day.festival) {
    ctx.fillStyle = BRASS
    ctx.font = '500 15px sans-serif'
    ctx.fillText(day.festival, m, 318)
  }

  // 右：刻版线描 + 物种
  const rx = 250
  hairline(ctx, rx - 18, m + 48, rx - 18, h - m - 36)
  plate(ctx, day, rx + 24, 66, 176)
  ctx.fillStyle = INK
  ctx.textAlign = 'center'
  let fs = 28
  ctx.font = `600 ${fs}px serif`
  while (fs > 16 && ctx.measureText(day.nameZh).width > w - m - rx) { fs -= 1; ctx.font = `600 ${fs}px serif` }
  ctx.fillText(day.nameZh, rx + 112, 278)
  ctx.fillStyle = BRASS
  ctx.font = 'italic 400 15px serif'
  wrapText(ctx, day.nameLatin, w - m - rx, 1).forEach((ln) => ctx.fillText(ln, rx + 112, 302))
  ctx.textAlign = 'left'
  if (opt.stamped) drawPostmark(ctx, m + 168, 300, 38, day, { rotate: -12, waves: false, alpha: 0.82 })

  hairline(ctx, m, h - m - 20, w - m, h - m - 20)
  ctx.fillStyle = BRASS
  ctx.font = '500 14px sans-serif'
  ctx.fillText('山海造物 · 博物日历 2027', m, h - m + 2)
  brandStamp(ctx, w - m - 14, h - m - 4, 26)
}

function paintPoster(ctx, day, w, h, opt = {}) {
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
  ctx.textAlign = 'left'
  hairline(ctx, m, m + 40, w - m, m + 40)

  // 左：大日期 / 农历 / 节气；右：刻版线描
  ctx.fillStyle = INK
  ctx.font = '600 168px serif'
  ctx.fillText(String(day.day), m - 6, 262)
  ctx.font = '400 19px sans-serif'
  ctx.fillStyle = INK_SOFT
  ctx.fillText(day.weekday, m, 300)
  ctx.fillText(`农历${day.lunar} · ${day.ganzhiYear}`, m, 328)
  // 天象一行（北京）：月相 · 日出 · 日落
  const sun = sunTimes(2027, day.month, day.day)
  const moon = moonPhase(day.lunar)
  ctx.fillStyle = BRASS
  ctx.font = '400 14px sans-serif'
  ctx.fillText(`${moon ? moon.name + ' · ' : ''}日出 ${sun.rise} · 日落 ${sun.set}`, m, 354)
  if (day.jieqi) {
    drawTermSeal(ctx, m + 30, 402, 50, day.jieqi, { solid: true })
    ctx.fillStyle = BRASS
    ctx.font = '500 18px serif'
    ctx.fillText(`${day.jieqi}交节`, m + 68, 396)
    ctx.font = '400 16px serif'
    ctx.fillText(`${day.houIdx} · ${day.hou}`, m + 68, 420)
  } else outlineSeal(ctx, m, 376, `${day.term} · ${day.houIdx} · ${day.hou}`, 17)
  if (day.festival) {
    ctx.fillStyle = BRASS
    ctx.font = '500 18px sans-serif'
    ctx.fillText(day.festival, m, 464)
  }
  const fest = festStampView(day)
  if (fest) {
    // 节日 / 自然纪念日：右侧换成一枚纪念邮票（齿孔 + 同一幅刻版线描）
    ctx.__stampBg = PAPER
    drawFestStamp(ctx, 316, 96, 228, 300, fest, (c, x, y, sz) => plate(c, day, x, y, sz))
  } else {
    plate(ctx, day, 292, 96, 268)
    ctx.fillStyle = BRASS
    ctx.font = '500 12px sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText(`PLATE No.${day.no}`, 426, 380)
    ctx.textAlign = 'left'
  }

  hairline(ctx, m, 476, w - m, 476)
  ctx.fillStyle = INK
  ctx.font = '600 42px serif'
  ctx.fillText(day.nameZh, m, 534)
  ctx.fillStyle = BRASS
  ctx.font = 'italic 400 21px serif'
  ctx.fillText(day.nameLatin, m, 568)
  ctx.fillStyle = INK_SOFT
  ctx.font = '400 16px sans-serif'
  ctx.fillText(`${day.category} · ${day.origin}`.slice(0, 32), m, 600)

  ctx.fillStyle = INK
  ctx.font = '400 20px sans-serif'
  let y = 648
  wrapText(ctx, day.essay, w - m * 2, 5).forEach((ln) => { ctx.fillText(ln, m, y); y += 34 })
  y += 8
  const rows = []
  if (day.alias) rows.push(['古名', day.alias.text + (day.alias.src ? ` · ${day.alias.src}` : '')])
  if (day.classic) rows.push(['典籍', `${day.classic.text}${day.classic.src ? ` —— ${day.classic.src}` : ''}`])
  rows.push(['物候', day.observe])
  rows.push(['标本', day.specimen])
  rows.forEach(([k, v]) => {
    // 正文行不压页脚（页脚 FOOT 高，留 76 给一行两句）
    if (!v || y > h - FOOT - 76) return
    hairline(ctx, m, y - 4, w - m, y - 4)
    ctx.fillStyle = BRASS
    ctx.font = '500 15px sans-serif'
    ctx.fillText(k, m, y + 20)
    ctx.fillStyle = INK_SOFT
    ctx.font = '400 16px serif'
    const ls = wrapText(ctx, v, w - m * 2 - 56, 2)
    ls.forEach((ln, i) => ctx.fillText(ln, m + 56, y + 20 + i * 24))
    y += 22 + ls.length * 24
  })

  if (opt.stamped) drawPostmark(ctx, w - m - 70, 444, 58, day, { rotate: -10, alpha: 0.82, wavesLeft: true })
  // 页脚：左 落款 + 识别提示；右 方寸篆印 + 小程序码（码没加载出来就只留篆印，不留空框）
  const fy = h - FOOT
  hairline(ctx, m, fy, w - m, fy)
  ctx.fillStyle = BRASS
  ctx.font = '500 16px sans-serif'
  ctx.fillText('山海造物 · 博物日历 2027', m, fy + 40)
  ctx.font = '400 14px sans-serif'
  ctx.fillText('把山海带回家 · Bring Nature Home', m, fy + 64)
  if (opt.qr) {
    ctx.fillStyle = INK_SOFT
    ctx.font = '400 14px sans-serif'
    ctx.fillText('长按识别小程序码 · 翻看全年 365 天', m, fy + 96)
    const qx = w - m - QR
    const qy = fy + 14
    ctx.save()
    ctx.fillStyle = '#FFFFFF'
    ctx.fillRect(qx - 4, qy - 4, QR + 8, QR + 8)
    ctx.strokeStyle = RULE
    ctx.lineWidth = 1
    ctx.strokeRect(qx - 4.5, qy - 4.5, QR + 9, QR + 9)
    ctx.drawImage(opt.qr, qx, qy, QR, QR)
    ctx.restore()
    brandStamp(ctx, qx - 40, fy + 62, 40)
  } else brandStamp(ctx, w - m - 20, fy + 52, 40)
}

/** 2d canvas 里加载一张本地图（失败返回 null，不挡出图） */
function loadImage(canvas, src) {
  return new Promise((resolve) => {
    try {
      const img = canvas.createImage()
      img.onload = () => resolve(img)
      img.onerror = () => resolve(null)
      img.src = src
    } catch (e) {
      resolve(null)
    }
  })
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
 * @param {'share'|'poster'|'year'} mode
 * @param {{stamped?: boolean}} [opt]  stamped = 今天已盖日戳（日签上叠一枚邮戳）
 * @returns {Promise<string>} 临时文件路径；失败返回 ''
 */
async function renderCalendarCard(selector, component, day, mode, opt) {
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
    if (mode === 'year') paintYear(ctx, day, size.w, size.h, opt)
    else if (mode === 'poster') {
      const qr = await loadImage(canvas, QR_SRC)
      paintPoster(ctx, day, size.w, size.h, Object.assign({}, opt || {}, { qr }))
    }
    else paintShare(ctx, day, size.w, size.h, opt || {})
    return await new Promise((resolve) => {
      wx.canvasToTempFilePath({
        canvas,
        // 年鉴导出整个 2D 画布，包含高分屏底边和落款。
        ...(mode === 'year' ? {} : { x: 0, y: 0, width: size.w, height: size.h }),
        destWidth: size.w * dpr,
        destHeight: size.h * dpr,
        fileType: mode === 'share' ? 'jpg' : 'png',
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

module.exports = { renderCalendarCard, paintYear, paintShare, paintPoster, SIZES, QR_SRC, wrapText, hairline }
