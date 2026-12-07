/**
 * 博物日历 2.0 · 戳印系统（2026-12-07）
 *
 * 三种「印」，各有页面视图（wxml 用的数据）与 canvas 画法（分享卡 / 海报 / 集章册长图用），两边几何同源：
 *   ① 日戳（邮戳）：双圈、上弧「山海造物 · 博物日历」、下弧 NATURE'S ALMANAC、中间日期带与节气候应、右侧波纹销印线。
 *      只在「当天打开日签」后盖上（服务端判日期），集章册按日收集。
 *   ② 节气印：二十四枚，春圆 / 夏方 / 秋长 / 冬双框；交节当天日签上钤白文（朱底白字），集章册里是朱文（白底朱字）。
 *   ③ 纪念邮票：节日与自然纪念日，齿孔边 + 当天物种的刻版线描 + 面值位写当天序号（No.031），不冒用任何邮政标识。
 * 品牌印仍是方寸篆印（utils/brandSeal），与这三种互不替代。
 */
const { TERM_SEALS, FEST_STAMPS, STAMP_INK } = require('../data/almanacConfig')

const CINNABAR = '#9E3B2E'
const PAPER = '#FBF7EE'
const TOP_ARC = '山海造物 · 博物日历'
const BOTTOM_ARC = "NATURE'S ALMANAC"

// ———————————— 视图数据（wxml）————————————

/** 销印波纹（页面上与日戳并排的四道波线；纯路径 SVG，<image> 可渲染） */
const WAVES_URI = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 60" fill="none" stroke="#9E3B2E" stroke-width="2.4" stroke-linecap="round">' +
  [10, 23, 36, 49].map((y) => `<path d="M2 ${y}q7.5 -6 15 0t15 0t15 0t15 0t15 0t15 0t15 0t15 0"/>`).join('') + '</svg>'
)

function arcChars(text, span, radius, bottom) {
  const chars = Array.from(text)
  const n = chars.length
  return chars.map((ch, i) => {
    const t = n === 1 ? 0 : -span / 2 + (span * i) / (n - 1)
    const a = bottom ? -t : t
    return {
      ch,
      key: `${i}${ch}`,
      style: `transform: rotate(${Math.round(a * 10) / 10}deg) translateY(${bottom ? '' : '-'}${radius}rpx);`
    }
  })
}

/** 日戳：size 为直径（rpx） */
function postmarkView(day, size = 200) {
  if (!day) return null
  const R = Math.round(size * 0.39)
  return {
    size,
    top: arcChars(TOP_ARC, 150, R, false),
    bottom: arcChars(BOTTOM_ARC, 120, R + 2, true),
    date: `2027.${String(day.month).padStart(2, '0')}.${String(day.day).padStart(2, '0')}`,
    sub: `${day.term} · ${day.hou}`,
    no: `No.${day.no}`,
    waves: WAVES_URI
  }
}

/** 节气印：solid = 白文（朱底白字）/ 否则朱文 */
function termSealView(term, solid) {
  const t = TERM_SEALS[term]
  if (!t) return null
  return { name: t.name, chars: Array.from(t.name), ord: t.ordCn, season: t.season, shape: t.shape, solid: !!solid }
}

/** 纪念邮票（没有则返回 null） */
function festStampView(day, plateUri) {
  const mmdd = String(day.month).padStart(2, '0') + String(day.day).padStart(2, '0')
  const f = FEST_STAMPS[mmdd]
  if (!f) return null
  return { title: f.title, line: f.line, kind: f.kind, ink: STAMP_INK[f.kind], value: `No.${day.no}`, plate: plateUri || '', name: day.nameZh }
}

// ———————————— canvas 画法 ————————————

function spaced(ctx, text, x, y, gap) {
  const chars = Array.from(text)
  let w = 0
  chars.forEach((c) => { w += ctx.measureText(c).width + gap })
  w -= gap
  let cx = x - w / 2
  chars.forEach((c) => {
    const cw = ctx.measureText(c).width
    ctx.fillText(c, cx + cw / 2, y)
    cx += cw + gap
  })
}

/** 日戳：中心 (cx, cy)，半径 r；rotate 度；ink 色 */
function drawPostmark(ctx, cx, cy, r, day, o = {}) {
  const ink = o.ink || CINNABAR
  ctx.save()
  ctx.translate(cx, cy)
  if (o.rotate) ctx.rotate((o.rotate * Math.PI) / 180)
  ctx.globalAlpha = o.alpha == null ? 0.88 : o.alpha
  ctx.strokeStyle = ink
  ctx.fillStyle = ink
  ctx.lineWidth = Math.max(1, r * 0.035)
  ctx.beginPath()
  ctx.arc(0, 0, r, 0, Math.PI * 2)
  ctx.stroke()
  ctx.lineWidth = Math.max(0.6, r * 0.018)
  ctx.beginPath()
  ctx.arc(0, 0, r * 0.86, 0, Math.PI * 2)
  ctx.stroke()
  // 弧字
  const R = r * 0.73
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = `500 ${Math.round(r * 0.15)}px serif`
  const top = Array.from(TOP_ARC)
  top.forEach((ch, i) => {
    const a = ((-75 + (150 * i) / (top.length - 1)) * Math.PI) / 180
    ctx.save()
    ctx.rotate(a)
    ctx.fillText(ch, 0, -R)
    ctx.restore()
  })
  ctx.font = `500 ${Math.round(r * 0.11)}px sans-serif`
  const bot = Array.from(BOTTOM_ARC)
  bot.forEach((ch, i) => {
    const a = ((60 - (120 * i) / (bot.length - 1)) * Math.PI) / 180
    ctx.save()
    ctx.rotate(a)
    ctx.fillText(ch, 0, R + r * 0.02)
    ctx.restore()
  })
  // 日期带
  const bh = r * 0.34
  ctx.lineWidth = Math.max(0.6, r * 0.02)
  ctx.beginPath()
  ctx.moveTo(-r * 0.86, -bh / 2)
  ctx.lineTo(r * 0.86, -bh / 2)
  ctx.moveTo(-r * 0.86, bh / 2)
  ctx.lineTo(r * 0.86, bh / 2)
  ctx.stroke()
  ctx.font = `600 ${Math.round(r * 0.22)}px serif`
  const date = `2027.${String(day.month).padStart(2, '0')}.${String(day.day).padStart(2, '0')}`
  ctx.fillText(date, 0, 1)
  ctx.font = `500 ${Math.round(r * 0.12)}px serif`
  ctx.fillText(`${day.term} · ${day.hou}`, 0, -bh / 2 - r * 0.15)
  ctx.font = `500 ${Math.round(r * 0.11)}px sans-serif`
  ctx.fillText(`No.${day.no}`, 0, bh / 2 + r * 0.14)
  // 销印波纹
  if (o.waves !== false) {
    ctx.lineWidth = Math.max(0.8, r * 0.03)
    const dir = o.wavesLeft ? -1 : 1
    for (let k = 0; k < 4; k++) {
      const y = -r * 0.42 + k * r * 0.28
      ctx.beginPath()
      for (let x = r * 1.08; x <= r * 2.6; x += 2) {
        const yy = y + Math.sin((x / r) * 5.2) * r * 0.06
        if (x === r * 1.08) ctx.moveTo(dir * x, yy)
        else ctx.lineTo(dir * x, yy)
      }
      ctx.stroke()
    }
  }
  ctx.restore()
}

function sealPath(ctx, shape, w, h) {
  ctx.beginPath()
  if (shape === 'round') {
    ctx.arc(0, 0, w / 2, 0, Math.PI * 2)
    return
  }
  const rr = shape === 'tall' ? w * 0.12 : w * 0.06
  const x = -w / 2, y = -h / 2
  ctx.moveTo(x + rr, y)
  ctx.lineTo(x + w - rr, y)
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr)
  ctx.lineTo(x + w, y + h - rr)
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h)
  ctx.lineTo(x + rr, y + h)
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr)
  ctx.lineTo(x, y + rr)
  ctx.quadraticCurveTo(x, y, x + rr, y)
  ctx.closePath()
}

/** 节气印：中心 (cx, cy)，宽 size */
function drawTermSeal(ctx, cx, cy, size, term, o = {}) {
  const t = TERM_SEALS[term]
  if (!t) return
  const solid = o.solid !== false
  const w = size, h = t.shape === 'tall' ? size * 1.32 : size
  ctx.save()
  ctx.translate(cx, cy)
  ctx.rotate(((o.rotate == null ? -5 : o.rotate) * Math.PI) / 180)
  ctx.globalAlpha = 0.92
  sealPath(ctx, t.shape, w, h)
  if (solid) {
    ctx.fillStyle = CINNABAR
    ctx.fill()
  } else {
    ctx.strokeStyle = CINNABAR
    ctx.lineWidth = Math.max(1, size * 0.05)
    ctx.stroke()
  }
  if (t.shape === 'double') {
    ctx.save()
    ctx.scale(0.82, 0.82)
    sealPath(ctx, t.shape, w, h)
    ctx.strokeStyle = solid ? PAPER : CINNABAR
    ctx.lineWidth = Math.max(0.6, size * 0.025)
    ctx.stroke()
    ctx.restore()
  }
  ctx.fillStyle = solid ? PAPER : CINNABAR
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = `700 ${Math.round(size * 0.34)}px serif`
  const ch = Array.from(t.name)
  ctx.fillText(ch[0], 0, -h * 0.2)
  ctx.fillText(ch[1], 0, h * 0.2)
  ctx.restore()
}

/** 纪念邮票：左上 (x, y)，宽 w 高 h；drawPlate 由调用方传入（避免这里依赖图版模块） */
function drawFestStamp(ctx, x, y, w, h, stamp, drawPlate) {
  if (!stamp) return
  const ink = stamp.ink || CINNABAR
  const hole = Math.max(2.2, w * 0.035)
  ctx.save()
  // 齿孔纸边
  ctx.fillStyle = '#FFFDF7'
  ctx.fillRect(x, y, w, h)
  ctx.fillStyle = ctx.__stampBg || '#FAF6ED'
  for (let px = x; px <= x + w + 0.1; px += hole * 2.6) {
    ctx.beginPath(); ctx.arc(px, y, hole, 0, Math.PI * 2); ctx.fill()
    ctx.beginPath(); ctx.arc(px, y + h, hole, 0, Math.PI * 2); ctx.fill()
  }
  for (let py = y; py <= y + h + 0.1; py += hole * 2.6) {
    ctx.beginPath(); ctx.arc(x, py, hole, 0, Math.PI * 2); ctx.fill()
    ctx.beginPath(); ctx.arc(x + w, py, hole, 0, Math.PI * 2); ctx.fill()
  }
  const m = hole * 2.2
  ctx.strokeStyle = ink
  ctx.lineWidth = 1
  ctx.strokeRect(x + m, y + m, w - m * 2, h - m * 2)
  // 图
  const iw = w - m * 2 - 8
  if (drawPlate) drawPlate(ctx, x + (w - iw * 0.82) / 2, y + m + 22, iw * 0.82)
  // 字
  ctx.fillStyle = ink
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  ctx.font = `500 ${Math.round(w * 0.058)}px sans-serif`
  ctx.fillText('山海造物 2027', x + m + 5, y + m + 14)
  ctx.textAlign = 'right'
  ctx.font = `600 ${Math.round(w * 0.062)}px sans-serif`
  ctx.fillText(stamp.value, x + w - m - 5, y + m + 14)
  ctx.textAlign = 'center'
  let fs = Math.round(w * 0.12)
  ctx.font = `700 ${fs}px serif`
  while (fs > 10 && ctx.measureText(stamp.title).width > w - m * 2 - 10) { fs -= 1; ctx.font = `700 ${fs}px serif` }
  ctx.fillText(stamp.title, x + w / 2, y + h - m - w * 0.09)
  ctx.font = `400 ${Math.round(w * 0.05)}px sans-serif`
  ctx.fillText(stamp.name, x + w / 2, y + h - m - w * 0.025)
  ctx.restore()
}


module.exports = {
  CINNABAR,
  WAVES_URI,
  postmarkView,
  termSealView,
  festStampView,
  drawPostmark,
  drawTermSeal,
  drawFestStamp,
  spaced
}
