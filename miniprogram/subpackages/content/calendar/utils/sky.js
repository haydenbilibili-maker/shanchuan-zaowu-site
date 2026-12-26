/**
 * 天象（2026-12-07）：北京的日出日落 / 昼长，与当天月相。纯计算、不联网。
 *
 * 日出日落：Meeus 低精度太阳位置，按日出 / 日落当时的位置迭代（含 0.833° 大气折射与日面半径），
 *          北京 39.9042°N 116.4074°E、东八区；与天文历表逐日核对，误差不超过 1 分钟（守卫 K17）。
 * 月相：按朔、上弦、望、下弦的真实时刻取名与亮面比例，画一枚小 SVG 月亮（亮面在右为盈，在左为亏）。
 */
const LAT = 39.9042
const LON = 116.4074
const TZ = 8
const RAD = Math.PI / 180

const pad = (n) => String(n).padStart(2, '0')
function hhmm(min) {
  const t = Math.round(min)
  return `${pad(Math.floor(t / 60))}:${pad(t % 60)}`
}

/** 太阳赤纬（弧度）与时差（分钟）；jd 为世界时儒略日。Meeus《Astronomical Algorithms》第 25、28 章低精度式 */
function sunAt(jd) {
  const T = (jd - 2451545) / 36525
  const L = (280.46646 + 36000.76983 * T) * RAD
  const M = (357.52911 + 35999.05029 * T) * RAD
  const e = 0.016708634 - 0.000042037 * T
  const C = ((1.914602 - 0.004817 * T) * Math.sin(M) + 0.019993 * Math.sin(2 * M) + 0.000289 * Math.sin(3 * M)) * RAD
  const om = (125.04 - 1934.136 * T) * RAD
  const lon = L + C - (0.00569 + 0.00478 * Math.sin(om)) * RAD
  const eps = (23.439291 - 0.0130042 * T + 0.00256 * Math.cos(om)) * RAD
  const y = Math.tan(eps / 2) ** 2
  const eq = y * Math.sin(2 * L) - 2 * e * Math.sin(M) + 4 * e * y * Math.sin(M) * Math.cos(2 * L) - 0.5 * y * y * Math.sin(4 * L) - 1.25 * e * e * Math.sin(2 * M)
  return { decl: Math.asin(Math.sin(eps) * Math.sin(lon)), eq: (4 * eq) / RAD }
}

/** 北京日出 / 日落 / 昼长（分钟数与 HH:MM） */
function sunTimes(y, m, d) {
  const jd0 = Date.UTC(y, m - 1, d) / 86400000 + 2440587.5 - TZ / 24 // 当天北京零点
  // 日出日落各按当时的太阳位置算（先从正午起，迭代两次即稳定）
  const at = (side) => {
    let min = 720
    for (let i = 0; i < 3; i++) {
      const s = sunAt(jd0 + min / 1440)
      const ha = Math.acos(Math.cos(90.833 * RAD) / (Math.cos(LAT * RAD) * Math.cos(s.decl)) - Math.tan(LAT * RAD) * Math.tan(s.decl)) / RAD
      min = 720 - 4 * (LON - side * ha) - s.eq + TZ * 60
    }
    return min
  }
  const rise = at(-1)
  const set = at(1)
  const len = set - rise
  return { rise: hhmm(rise), set: hhmm(set), riseMin: rise, setMin: set, len: Math.round(len), lenText: `${Math.floor(Math.round(len) / 60)} 时 ${Math.round(len) % 60} 分` }
}

/**
 * 2027 年朔、上弦、望、下弦的北京时间（YYYYMMDDHHMM），天文历表算得；从 2026 年末的下弦起，四相依次循环。
 * 不能按农历日数推：月亮走得有快有慢，2027 年的望落在十五的只有一半，其余在十六、十七。
 */
const QUARTERS = [
  '202612310259', '202701080424', '202701160434', '202701222017', '202701291855', '202702062356', '202702141558', '202702210724',
  '202702281316', '202703081729', '202703160025', '202703221844', '202703300854', '202704070751', '202704140657', '202704210627',
  '202704290418', '202705061859', '202705131244', '202705201859', '202705282158', '202706050340', '202706111856', '202706190844',
  '202706271254', '202707041102', '202707110239', '202707182345', '202707270055', '202708021805', '202708091254', '202708171529',
  '202708251027', '202709010141', '202709080231', '202709160703', '202709231820', '202709301036', '202710071947', '202710152147',
  '202710230129', '202710292136', '202711061600', '202711141126', '202711210848', '202711281124', '202712061322', '202712140009',
  '202712201711', '202712280412', '202801050940'
]
const stampMin = (s) => Date.UTC(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8), +s.slice(8, 10), +s.slice(10)) / 60000
const EVENT_NAME = ['新月', '上弦月', '满月', '下弦月']
const BETWEEN_NAME = ['蛾眉月', '盈凸月', '亏凸月', '残月']

/**
 * 当天月相：名称、亮面比例（0–1，按晚上八点）、盈亏。
 * 朔 / 上弦 / 望 / 下弦只写在发生的那一天，其余日子写两者之间的名字。
 * @param {string} date 'YYYY-MM-DD'；不在 2027 年内返回 null
 */
function moonPhase(date) {
  const ymd = String(date || '').replace(/-/g, '')
  if (!/^2027\d{4}$/.test(ymd)) return null
  const hit = QUARTERS.findIndex((q) => q.slice(0, 8) === ymd)
  const now = stampMin(ymd + '2000')
  const i = QUARTERS.findIndex((q, k) => k + 1 < QUARTERS.length && stampMin(q) <= now && now < stampMin(QUARTERS[k + 1]))
  const a = stampMin(QUARTERS[i])
  const quarter = (i + 3) % 4 // 0 朔 → 1 上弦 → 2 望 → 3 下弦
  const f = (quarter + (now - a) / (stampMin(QUARTERS[i + 1]) - a)) / 4 // 一个朔望月里走到哪（0–1）
  const event = hit < 0 ? -1 : (hit + 3) % 4
  return {
    f,
    name: event < 0 ? BETWEEN_NAME[quarter] : EVENT_NAME[event],
    lit: Math.round((1 - Math.cos(2 * Math.PI * f)) * 50) / 100,
    waxing: f < 0.5,
    key: event === 0 ? 'new' : event === 2 ? 'full' : ''
  }
}

/** 一枚小月亮（SVG data URI）：暗面淡墨、亮面月白；size 为视窗边长 */
function moonSvg(phase, light, dark) {
  const r = 10
  const c = 12
  const L = light || '#F1E6CC'
  const D = dark || 'rgba(241,230,204,0.14)'
  let lit = ''
  if (phase && phase.lit > 0.02) {
    const rx = Math.abs(Math.cos(2 * Math.PI * phase.f)) * r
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

module.exports = { sunTimes, moonPhase, moonSvg }
