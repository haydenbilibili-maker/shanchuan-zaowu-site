/**
 * 山海造物 · 博物日历刻版线描 —— 几何工具（与山海图鉴 atlasPlates 同一套笔法：单色描线 + 排线）
 * 画布 120×120；所有图形由少量控制点 + Catmull-Rom 平滑生成，排线用多边形扫描线求交。
 */
const INK = '#5A4426'

const r1 = (n) => Math.round(n * 10) / 10

/** 控制点 → 平滑闭合（或开放）曲线的三次贝塞尔路径 */
function smooth(pts, closed = true, t = 0.5) {
  const n = pts.length
  if (n < 2) return ''
  const get = (i) => {
    if (closed) return pts[(i + n) % n]
    return pts[Math.max(0, Math.min(n - 1, i))]
  }
  let d = `M${r1(pts[0][0])} ${r1(pts[0][1])}`
  const last = closed ? n : n - 1
  for (let i = 0; i < last; i++) {
    const p0 = get(i - 1), p1 = get(i), p2 = get(i + 1), p3 = get(i + 2)
    const c1 = [p1[0] + (p2[0] - p0[0]) * t / 3, p1[1] + (p2[1] - p0[1]) * t / 3]
    const c2 = [p2[0] - (p3[0] - p1[0]) * t / 3, p2[1] - (p3[1] - p1[1]) * t / 3]
    d += ` C${r1(c1[0])} ${r1(c1[1])} ${r1(c2[0])} ${r1(c2[1])} ${r1(p2[0])} ${r1(p2[1])}`
  }
  return closed ? d + ' Z' : d
}

/** 同一条曲线采样成折线（排线 / 取点用） */
function sample(pts, closed = true, per = 10, t = 0.5) {
  const n = pts.length
  const get = (i) => (closed ? pts[(i + n) % n] : pts[Math.max(0, Math.min(n - 1, i))])
  const out = []
  const last = closed ? n : n - 1
  for (let i = 0; i < last; i++) {
    const p0 = get(i - 1), p1 = get(i), p2 = get(i + 1), p3 = get(i + 2)
    const c1 = [p1[0] + (p2[0] - p0[0]) * t / 3, p1[1] + (p2[1] - p0[1]) * t / 3]
    const c2 = [p2[0] - (p3[0] - p1[0]) * t / 3, p2[1] - (p3[1] - p1[1]) * t / 3]
    for (let k = 0; k < per; k++) {
      const u = k / per, v = 1 - u
      out.push([
        v * v * v * p1[0] + 3 * v * v * u * c1[0] + 3 * v * u * u * c2[0] + u * u * u * p2[0],
        v * v * v * p1[1] + 3 * v * v * u * c1[1] + 3 * v * u * u * c2[1] + u * u * u * p2[1]
      ])
    }
  }
  if (!closed) out.push(pts[n - 1])
  return out
}

/** 折线上按弧长取点（0..1） */
function along(poly, u) {
  const segs = []
  let total = 0
  for (let i = 0; i < poly.length - 1; i++) {
    const l = Math.hypot(poly[i + 1][0] - poly[i][0], poly[i + 1][1] - poly[i][1])
    segs.push(l)
    total += l
  }
  let target = u * total
  for (let i = 0; i < segs.length; i++) {
    if (target <= segs[i] || i === segs.length - 1) {
      const k = segs[i] ? target / segs[i] : 0
      return [poly[i][0] + (poly[i + 1][0] - poly[i][0]) * k, poly[i][1] + (poly[i + 1][1] - poly[i][1]) * k]
    }
    target -= segs[i]
  }
  return poly[poly.length - 1]
}

/** 半平面裁剪（保留 a·x + b·y <= c 一侧） */
function clipHalf(poly, a, b, c) {
  const out = []
  const inside = (p) => a * p[0] + b * p[1] <= c
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length]
    const pi = inside(p), qi = inside(q)
    if (pi) out.push(p)
    if (pi !== qi) {
      const dp = a * p[0] + b * p[1] - c, dq = a * q[0] + b * q[1] - c
      const k = dp / (dp - dq)
      out.push([p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k])
    }
  }
  return out
}

/** 多边形内排线：角度 deg、间距 gap；返回路径 d（全是短直线） */
function hatch(poly, deg = 45, gap = 2.4, shrink = 0.6) {
  if (!poly || !poly.length) return ''
  const polys = Array.isArray(poly[0][0]) ? poly : [poly]
  return hatchMany(polys, deg, gap, shrink)
}

/** 多个多边形按奇偶规则组合（外圈 + 内圈 = 环带） */
function hatchMany(polys, deg, gap, shrink) {
  const poly = []
  polys.forEach((pl) => { if (pl && pl.length >= 3) poly.push(pl) })
  if (!poly.length) return ''
  const th = (deg * Math.PI) / 180
  const dx = Math.cos(th), dy = Math.sin(th)
  const nx = -dy, ny = dx
  let mn = Infinity, mx = -Infinity
  poly.forEach((pl) => pl.forEach((p) => {
    const s = p[0] * nx + p[1] * ny
    if (s < mn) mn = s
    if (s > mx) mx = s
  }))
  let d = ''
  for (let s = mn + gap / 2; s < mx; s += gap) {
    const hits = []
    poly.forEach((pl) => {
      for (let i = 0; i < pl.length; i++) {
        const p = pl[i], q = pl[(i + 1) % pl.length]
        const sp = p[0] * nx + p[1] * ny - s, sq = q[0] * nx + q[1] * ny - s
        if ((sp < 0) !== (sq < 0)) {
          const k = sp / (sp - sq)
          const x = p[0] + (q[0] - p[0]) * k, y = p[1] + (q[1] - p[1]) * k
          hits.push(x * dx + y * dy)
        }
      }
    })
    hits.sort((a, b) => a - b)
    for (let i = 0; i + 1 < hits.length; i += 2) {
      const a = hits[i] + shrink, b = hits[i + 1] - shrink
      if (b - a < 0.8) continue
      d += `M${r1(s * nx + a * dx)} ${r1(s * ny + a * dy)}L${r1(s * nx + b * dx)} ${r1(s * ny + b * dy)}`
    }
  }
  return d
}

const P = (d, extra) => (d ? `<path d="${d}"${extra ? ' ' + extra : ''}/>` : '')
const T = (d) => P(d, 'stroke-width="0.6"')
const H = (d) => P(d, 'stroke-width="0.45"')
const FILL = `fill="${INK}" stroke="none"`
const dot = (x, y, r) => `<circle cx="${r1(x)}" cy="${r1(y)}" r="${r1(r)}" ${FILL}/>`
const ring = (x, y, r, w) => `<circle cx="${r1(x)}" cy="${r1(y)}" r="${r1(r)}"${w ? ` stroke-width="${w}"` : ''}/>`
const line = (a, b) => `M${r1(a[0])} ${r1(a[1])}L${r1(b[0])} ${r1(b[1])}`
const MIRROR = 'transform="matrix(-1 0 0 1 120 0)"'
const mirror = (s) => `<g>${s}</g><g ${MIRROR}>${s}</g>`

/** 变换点集：缩放（绕 o）+ 平移 + 旋转 */
function tf(pts, o = [60, 60], s = 1, dx = 0, dy = 0, rot = 0) {
  const c = Math.cos((rot * Math.PI) / 180), sn = Math.sin((rot * Math.PI) / 180)
  return pts.map(([x, y]) => {
    const u = (x - o[0]) * s, v = (y - o[1]) * s
    return [o[0] + u * c - v * sn + dx, o[1] + u * sn + v * c + dy]
  })
}

/** 椭圆点集 */
function ellipsePts(cx, cy, rx, ry, rot = 0, n = 36) {
  const pts = []
  const c = Math.cos((rot * Math.PI) / 180), s = Math.sin((rot * Math.PI) / 180)
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2
    const x = Math.cos(a) * rx, y = Math.sin(a) * ry
    pts.push([cx + x * c - y * s, cy + x * s + y * c])
  }
  return pts
}

function polyD(pts, closed = true) {
  return pts.map((p, i) => `${i ? 'L' : 'M'}${r1(p[0])} ${r1(p[1])}`).join('') + (closed ? 'Z' : '')
}

/** 由种子得到 0..1 的伪随机序列（同一物种每次一样） */
function rng(seed) {
  let h = 2166136261
  const s = String(seed)
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return () => {
    h += 0x6d2b79f5
    let t = h
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** 相邻的「纸色填充」与「同一路径描边」两条合成一条（体积减半） */
function compact(body) {
  return body.replace(/<path d="([^"]+)" fill="#FBF7EE"\/><path d="\1"( stroke-width="[\d.]+")?\/>/g, (m, d, w) => `<path d="${d}" fill="#FBF7EE"${w || ''}/>`)
}

function svg(body, ink) {
  body = compact(body)
  const s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" fill="none" stroke="${INK}" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`
  return ink && ink !== INK ? s.split(INK).join(ink) : s
}

module.exports = {
  INK, r1, smooth, sample, along, clipHalf, hatch, P, T, H, FILL, dot, ring, line, mirror, MIRROR, tf, ellipsePts, polyD, rng, svg
}

/** 自动取景：按绝对坐标估计外框，缩放到画框内（线宽同比回调，排线不变粗） */
function fit(body, pad = 8, maxK = 1.7) {
  let mnx = Infinity, mny = Infinity, mxx = -Infinity, mxy = -Infinity
  const take = (x, y) => {
    if (!isFinite(x) || !isFinite(y)) return
    if (x < mnx) mnx = x
    if (x > mxx) mxx = x
    if (y < mny) mny = y
    if (y > mxy) mxy = y
  }
  const re = /d="([^"]*)"/g
  let m
  while ((m = re.exec(body))) {
    const d = m[1]
    const seg = d.match(/[MLCQ][^MLCQZmlcqhvtz]*/g) || []
    seg.forEach((sg) => {
      const nums = sg.slice(1).trim().split(/[\s,]+/).map(Number)
      for (let i = 0; i + 1 < nums.length; i += 2) take(nums[i], nums[i + 1])
    })
  }
  const cre = /<circle cx="([\d.-]+)" cy="([\d.-]+)" r="([\d.-]+)"/g
  while ((m = cre.exec(body))) { take(+m[1] - +m[3], +m[2] - +m[3]); take(+m[1] + +m[3], +m[2] + +m[3]) }
  if (body.indexOf('matrix(-1 0 0 1 120 0)') >= 0) { const a = 120 - mnx, b = 120 - mxx; take(a, mny); take(b, mny) }
  if (!isFinite(mnx)) return body
  const w = mxx - mnx, h = mxy - mny
  const k = Math.min((120 - pad * 2) / w, (120 - pad * 2) / h, maxK)
  const tx = 60 - ((mnx + mxx) / 2) * k, ty = 60 - ((mny + mxy) / 2) * k
  const scaled = body.replace(/stroke-width="([\d.]+)"/g, (_, v) => `stroke-width="${r1((+v / k) * 1.08 * 100) / 100}"`)
  return `<g transform="translate(${r1(tx)} ${r1(ty)}) scale(${Math.round(k * 1000) / 1000})" stroke-width="${Math.round((1.1 / k) * 1.08 * 100) / 100}">${scaled}</g>`
}
module.exports.fit = fit
