/**
 * 天象（2026-12-07）：北京的日出日落 / 昼长，与当天月相。纯计算、不联网。
 *
 * 日出日落：NOAA 简化太阳方程（赤纬 + 时差，含 0.833° 大气折射与日面半径），北京 39.9042°N 116.4074°E、东八区，
 *          与天文台公布值误差约 1–2 分钟（守卫 K17 用夏至 / 冬至 / 春分的公布值核对，容差 3 分钟）。
 * 月相：按农历日数（初一 = 朔，十五前后 = 望）取名与亮面比例，画一枚小 SVG 月亮（亮面在右为盈，在左为亏）。
 */
const LAT = 39.9042
const LON = 116.4074
const TZ = 8
const RAD = Math.PI / 180

function dayOfYear(y, m, d) {
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(y, 0, 0)) / 86400000)
}

const pad = (n) => String(n).padStart(2, '0')
function hhmm(min) {
  const t = Math.round(min)
  return `${pad(Math.floor(t / 60))}:${pad(t % 60)}`
}

/** 北京日出 / 日落 / 昼长（分钟数与 HH:MM） */
function sunTimes(y, m, d) {
  const g = (2 * Math.PI / 365) * (dayOfYear(y, m, d) - 1)
  const eq = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g))
  const decl = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g)
  const ha = Math.acos(Math.cos(90.833 * RAD) / (Math.cos(LAT * RAD) * Math.cos(decl)) - Math.tan(LAT * RAD) * Math.tan(decl)) / RAD
  const rise = 720 - 4 * (LON + ha) - eq + TZ * 60
  const set = 720 - 4 * (LON - ha) - eq + TZ * 60
  const len = set - rise
  return { rise: hhmm(rise), set: hhmm(set), riseMin: rise, setMin: set, len: Math.round(len), lenText: `${Math.floor(Math.round(len) / 60)} 时 ${Math.round(len) % 60} 分` }
}

const CN = { 初一: 1, 初二: 2, 初三: 3, 初四: 4, 初五: 5, 初六: 6, 初七: 7, 初八: 8, 初九: 9, 初十: 10, 十一: 11, 十二: 12, 十三: 13, 十四: 14, 十五: 15, 十六: 16, 十七: 17, 十八: 18, 十九: 19, 二十: 20, 廿一: 21, 廿二: 22, 廿三: 23, 廿四: 24, 廿五: 25, 廿六: 26, 廿七: 27, 廿八: 28, 廿九: 29, 三十: 30 }
/** 农历串（如「冬月廿四」「闰二月十五」）→ 月内第几天 */
function lunarDay(lunar) {
  return CN[String(lunar || '').slice(-2)] || 0
}

/** 月相：名称、亮面比例（0–1）、盈亏 */
function moonPhase(lunar) {
  const n = lunarDay(lunar)
  if (!n) return null
  const age = n - 1 // 朔后天数
  const lit = (1 - Math.cos((2 * Math.PI * age) / 29.53)) / 2
  const name = n === 1 ? '新月' : n <= 6 ? '蛾眉月' : n <= 8 ? '上弦月' : n <= 13 ? '盈凸月' : n <= 16 ? '满月' : n <= 21 ? '亏凸月' : n <= 23 ? '下弦月' : '残月'
  return { n, name, lit: Math.round(lit * 100) / 100, waxing: n <= 15, key: n === 1 ? 'new' : n === 15 ? 'full' : '' }
}

/** 一枚小月亮（SVG data URI）：暗面淡墨、亮面月白；size 为视窗边长 */
function moonSvg(phase, light, dark) {
  const r = 10
  const c = 12
  const L = light || '#F1E6CC'
  const D = dark || 'rgba(241,230,204,0.14)'
  let lit = ''
  if (phase && phase.lit > 0.02) {
    const f = (phase.n - 1) / 29.53
    const rx = Math.abs(Math.cos(2 * Math.PI * f)) * r
    const right = phase.waxing
    // 亮面：外侧半圆 + 明暗线（椭圆弧）；娥眉时明暗线向亮侧凸，凸月时向暗侧凸
    const outer = right ? 1 : 0
    const gibbous = phase.lit > 0.5
    const inner = right ? (gibbous ? 1 : 0) : (gibbous ? 0 : 1)
    lit = `<path d="M${c} ${c - r}A${r} ${r} 0 0 ${outer} ${c} ${c + r}A${Math.round(rx * 100) / 100} ${r} 0 0 ${inner} ${c} ${c - r}Z" fill="${L}"/>`
  }
  // 外圈一道墨线：宣纸上亮面是纸白，没有这圈就看不出满月的轮廓
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="${c}" cy="${c}" r="${r}" fill="${D}"/>${lit}<circle cx="${c}" cy="${c}" r="${r}" fill="none" stroke="#5A4426" stroke-opacity="0.55" stroke-width="0.8"/></svg>`
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
}

module.exports = { sunTimes, moonPhase, moonSvg, lunarDay }
