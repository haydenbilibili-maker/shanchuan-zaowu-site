/**
 * 开关板模板：直播（开播 / 中场 / 下播）与短视频（片头 / 片尾），1080 × 1920
 *
 * 每个模板产出「底图 SVG 片段 + 文字列表」，再由 slateSvg() 合成。
 * 文字与图形分开，是为了别的输出方式（设计稿、PNG）能复用同一份排版。
 * 关键文字都落在 y 250–1420、x 60–930 的安全区内。
 */
import { BRANDS, colorOf, getBrand } from './brands.js'
import { SHANHAI_PATHS as S, FANGCUN_PATHS as F } from './logoPaths.js'

export const SLATE_W = 1080
export const SLATE_H = 1920

const FONT = {
  sans: "'Noto Sans SC','Source Han Sans SC','PingFang SC','Microsoft YaHei',sans-serif",
  serif: "'Noto Serif SC','Source Han Serif SC','Songti SC','SimSun',serif",
  num: "'Barlow Condensed','DIN Condensed','Arial Narrow','Noto Sans SC','PingFang SC',sans-serif"
}

export const SLATE_TYPES = [
  { id: 'live-open', name: '开播板', group: '直播', when: '开播前 5–10 分钟循环播放' },
  { id: 'live-break', name: '中场板', group: '直播', when: '补货、换场、主播离席时' },
  { id: 'live-close', name: '下播板', group: '直播', when: '结束前停留 30 秒以上' },
  { id: 'clip-open', name: '片头', group: '短视频', when: '第 1–2 秒，直接抛出问题' },
  { id: 'clip-close', name: '片尾', group: '短视频', when: '最后 2–3 秒' }
]

/** 可编辑文案的默认值。方括号是待填项，导出前界面会提醒 */
export const SLATE_DEFAULTS = {
  shanhai: {
    'live-open': { title: '即将开馆', sub: '今日展出　[标本主题]', time: '[20:00]' },
    'live-break': { title: '正在换展', sub: '下一件　[标本名称]', time: '稍候片刻' },
    'live-close': { title: '今日闭馆', sub: '下次开馆', time: '[周五 20:00]' },
    'clip-open': { kicker: '馆藏 No.[0386]', title: '石头里面\n长了什么？', sub: '[标本名称]', time: '' },
    'clip-close': { kicker: '', title: '外素内美', sub: '山海造物　自然标本馆', time: '到店看实物' }
  },
  fangcun: {
    'live-open': { title: '马上\n开匣', sub: '今晚看　[蝴蝶专场]', time: '[20:00]' },
    'live-break': { title: '补货中\n别走开', sub: '下一匣　[甲虫小匣]', time: '5 分钟' },
    'live-close': { title: '今天\n先收匣', sub: '下一场', time: '[明晚 20:00]' },
    'clip-open': { kicker: '方寸课 [01]', title: '这么亮，\n是染的吗？', sub: '[标本名称]', time: '' },
    'clip-close': { kicker: '', title: '方寸之间，\n自有山野', sub: '每一只，都查得到来历', time: '关注方寸自然' }
  }
}

const path = (d, fill, tf = '') => `<path d="${d}" fill="${fill}"${tf ? ` transform="${tf}"` : ''}/>`
const rect = (x, y, w, h, fill) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}"/>`

/** 粗略文字宽：全角 1em，半角约 0.56em；只用于超长时自动缩字 */
const widthOf = (t, size) => [...t].reduce((n, ch) => n + (ch.charCodeAt(0) > 0x2e7f ? 1 : 0.56), 0) * size
const fit = (lines, size, max) => {
  const widest = Math.max(1, ...lines.map((l) => widthOf(l, size)))
  return widest > max ? Math.floor((size * max) / widest) : size
}
/** 一段多行文字：y 是首行基线 */
const text = (value, x, y, size, opt = {}) => {
  const lines = String(value || '').split('\n').filter((l) => l.trim() !== '')
  if (!lines.length) return []
  const s = fit(lines, size, opt.max || 870)
  const lh = opt.lh || 1.16
  return lines.map((t, i) => ({ t, x, y: Math.round(y + i * s * lh), size: s, weight: opt.weight || 900, font: opt.font || 'sans', fill: opt.fill, ls: opt.ls || 0 }))
}

/** 寸尺刻度；unit = 一寸对应的 px */
function ruler(x, y, len, unit, h, color, vertical = false) {
  let d = ''
  for (let i = 0; i <= Math.floor(len / (unit / 10)); i++) {
    const pos = Math.round((i * unit) / 10)
    const l = Math.round(h * (i % 10 === 0 ? 1 : i % 5 === 0 ? 0.68 : 0.4))
    d += vertical ? `M${x} ${y + pos}h${l}` : `M${x + pos} ${y}v${l}`
  }
  return `<path d="${d}" stroke="${color}" stroke-width="4" fill="none"/>`
}

const fcMark = (x, y, w, c, dot) => `<g transform="translate(${x} ${y}) scale(${w / 240})">${path(F.wingsUp, c)}${path(F.wingsLow, c)}<circle cx="120" cy="13" r="13" fill="${dot}"/></g>`
const fcSymbol = (id, x, y, w, c) => path(F.symbols[id], c, `translate(${x} ${y}) scale(${w / 240})`)
const fcLock = (c, dot) => fcMark(150, 262, 104, c, dot) + path(F.word, c, 'translate(288 282) scale(.36)')

function fangcunSlate(type, f, c) {
  const { primary: Y, ink: K, paper: P, signal: R } = c
  if (type === 'live-open') {
    return {
      art: rect(0, 0, SLATE_W, SLATE_H, Y) + ruler(0, 0, SLATE_H, 192, 76, K, true) + fcLock(K, R) + rect(150, 1010, 780, 250, K) + fcMark(560, 1340, 460, K, R),
      text: [...text(f.title, 142, 640, 250, { fill: K, lh: 1.12, max: 800 }), ...text(f.time, 190, 1202, 210, { fill: Y, font: 'num', weight: 700, max: 700 }), ...text(f.sub, 150, 1392, 50, { fill: K, weight: 700, max: 390 })]
    }
  }
  if (type === 'live-break') {
    return {
      art: rect(0, 0, SLATE_W, SLATE_H, K) + ruler(0, 0, SLATE_H, 192, 76, Y, true) + fcLock(Y, P) + fcSymbol('box', 560, 1340, 460, Y),
      text: [...text(f.title, 142, 620, 220, { fill: P, lh: 1.16, max: 800 }), ...text(f.time, 146, 1190, 210, { fill: Y, font: 'num', weight: 700, max: 780 }), ...text(f.sub, 150, 1392, 50, { fill: P, weight: 700, max: 390 })]
    }
  }
  if (type === 'live-close') {
    return {
      art: rect(0, 0, SLATE_W, SLATE_H, Y) + ruler(0, 0, SLATE_H, 192, 76, K, true) + fcLock(K, R) + fcSymbol('boxClosed', 560, 1340, 460, K),
      text: [...text(f.title, 142, 640, 230, { fill: K, lh: 1.14, max: 800 }), ...text(f.sub, 150, 1070, 56, { fill: K, weight: 700, max: 780 }), ...text(f.time, 146, 1240, 150, { fill: K, font: 'num', weight: 700, max: 780 })]
    }
  }
  if (type === 'clip-open') {
    let grid = ''
    for (let i = 1; i * 180 < SLATE_H; i++) grid += `M0 ${i * 180}H${SLATE_W}` + (i * 180 < SLATE_W ? `M${i * 180} 0V${SLATE_H}` : '')
    return {
      art: rect(0, 0, SLATE_W, SLATE_H, K) + `<path d="${grid}" stroke="${P}" stroke-opacity=".16" stroke-width="2" fill="none"/>` + rect(0, 760, SLATE_W, 560, Y) + ruler(0, 760, SLATE_W, 180, 64, K) + fcMark(60, 262, 380, Y, P),
      text: [...text(f.kicker, 70, 888, 50, { fill: K, weight: 700, max: 860 }), ...text(f.title, 62, 1070, 160, { fill: K, lh: 1.14 }), ...text(f.sub, 70, 1410, 52, { fill: Y, weight: 700, max: 860 })]
    }
  }
  return {
    art: rect(0, 0, SLATE_W, SLATE_H, Y) + fcMark(270, 290, 540, K, R) + rect(0, 1500, SLATE_W, 420, K) + ruler(0, 1500, SLATE_W, 180, 90, Y),
    text: [...text(f.title, 150, 1000, 150, { fill: K, lh: 1.2, max: 780 }), ...text(f.sub, 156, 1290, 48, { fill: K, weight: 700, max: 780 }), ...text(f.time, 156, 1410, 72, { fill: K, max: 780 })]
  }
}

const shMark = (x, y, w, c, d = S.markL) => path(d, c, `translate(${x} ${y}) scale(${w / 174}) translate(-13 -33)`)
const shLock = (c, sub) => `<g transform="translate(86 262) scale(.8) translate(-13 -33)">${path(S.horizontal, c)}${path(S.horizontalEn, sub)}</g>`
/** 主标的外轮廓（第一段子路径）：合上的石头，只用在下播板 */
const STONE = S.markL.slice(0, S.markL.indexOf('Z') + 1)

function shanhaiSlate(type, f, c) {
  const { ink: K, paper: P, primary: B, primaryDeep: D, signal: R } = c
  const seal = (x, y) => rect(x, y, 26, 26, R)
  const head = (tx, sub) => [...text(f.title, 84, 720, 200, { fill: tx, font: 'serif', weight: 600, lh: 1.24, max: 840 }), ...text(f.sub, 90, 850, 50, { fill: sub, weight: 500, max: 830 })]
  if (type === 'live-open') {
    return {
      art: rect(0, 0, SLATE_W, SLATE_H, K) + shLock(B, B) + rect(90, 930, 830, 3, B) + shMark(330, 1320, 1010, B) + seal(894, 918),
      text: [...head(P, B), ...text(f.time, 86, 1190, 150, { fill: P, font: 'serif', weight: 600, max: 830 })]
    }
  }
  if (type === 'live-break') {
    return {
      art: rect(0, 0, SLATE_W, SLATE_H, P) + shLock(K, D) + rect(90, 930, 830, 3, K) + shMark(330, 1320, 1010, K) + seal(894, 918),
      text: [...head(K, D), ...text(f.time, 86, 1180, 110, { fill: K, font: 'serif', weight: 600, max: 830 })]
    }
  }
  if (type === 'live-close') {
    return {
      art: rect(0, 0, SLATE_W, SLATE_H, K) + shLock(B, B) + rect(90, 930, 830, 3, B) + shMark(330, 1320, 1010, B, STONE) + seal(894, 918),
      text: [...text(f.title, 84, 720, 200, { fill: P, font: 'serif', weight: 600, lh: 1.24, max: 840 }), ...text(f.sub, 90, 1040, 50, { fill: B, weight: 500, max: 830 }), ...text(f.time, 86, 1200, 120, { fill: P, font: 'serif', weight: 600, max: 830 })]
    }
  }
  if (type === 'clip-open') {
    return {
      art: rect(0, 0, SLATE_W, SLATE_H, K) + shMark(-120, 250, 960, B) + rect(90, 1040, 830, 3, B) + seal(894, 1028),
      text: [...text(f.kicker, 90, 1120, 44, { fill: B, weight: 500, max: 760 }), ...text(f.title, 84, 1290, 140, { fill: P, font: 'serif', weight: 600, lh: 1.22, max: 840 })]
    }
  }
  return {
    art: rect(0, 0, SLATE_W, SLATE_H, P) + shMark(270, 330, 540, K) + rect(90, 1120, 830, 3, K) + seal(894, 1108),
    text: [...text(f.title, 84, 970, 180, { fill: K, font: 'serif', weight: 600, max: 840 }), ...text(f.sub, 90, 1220, 50, { fill: K, weight: 500, max: 830 }), ...text(f.time, 90, 1320, 50, { fill: D, weight: 500, max: 830 })]
  }
}

const PAINTERS = { shanhai: shanhaiSlate, fangcun: fangcunSlate }

/** 版式数据：{ art: SVG 片段, text: [{t,x,y,size,weight,font,fill}] } */
export function slateLayout(brandId, type, fields) {
  const brand = getBrand(brandId)
  const merged = { ...SLATE_DEFAULTS[brand.id][type], ...fields }
  const palette = Object.fromEntries(brand.colors.map((c) => [c.key, colorOf(brand, c.key)]))
  return PAINTERS[brand.id](type, merged, palette)
}

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** 完整 SVG 文本；用户输入只进文字节点且已转义 */
export function slateSvg(brandId, type, fields) {
  const { art, text: rows } = slateLayout(brandId, type, fields)
  const body = rows.map((r) => `<text x="${r.x}" y="${r.y}" font-family="${FONT[r.font]}" font-weight="${r.weight}" font-size="${r.size}" fill="${r.fill}" xml:space="preserve">${esc(r.t)}</text>`).join('')
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SLATE_W} ${SLATE_H}" width="${SLATE_W}" height="${SLATE_H}">${art}${body}</svg>`
}

/** 哪些可编辑字段在该模板里真的会显示 */
export function slateFields(brandId, type) {
  const base = SLATE_DEFAULTS[brandId][type]
  const probe = (k) => slateLayout(brandId, type, { ...Object.fromEntries(Object.keys(base).map((x) => [x, ''])), [k]: '测' }).text.length > 0
  return Object.keys(base).filter(probe)
}

/** 还没替换的 [待填项] */
export const pendingFields = (fields) => Object.values(fields).filter((v) => /\[[^\]]*\]/.test(String(v || '')))

export const allSlates = () => BRANDS.flatMap((b) => SLATE_TYPES.map((t) => ({ brand: b.id, type: t.id })))
