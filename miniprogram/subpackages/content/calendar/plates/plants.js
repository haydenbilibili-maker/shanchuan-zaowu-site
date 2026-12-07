/**
 * 植物版：原件（枝、叶、花、果、穗）+ 组合。叶 / 花瓣都由控制点生成，排线只用在阴面。
 */
const C = require('./core')
const { smooth, sample, clipHalf, hatch, P, T, H, dot, ring, mirror, ellipsePts, polyD } = C
const rad = (d) => (d * Math.PI) / 180
const PAPER = 'fill="#FBF7EE"'
const pol = (x, y, r, a) => [x + Math.cos(rad(a)) * r, y + Math.sin(rad(a)) * r]

/** 枝：沿点列画双线（粗细由 w 从根到梢渐细） */
function stem(pts, w = 2.4, w1) {
  const L = sample(pts, false, 6)
  const left = [], right = []
  const tipW = w1 == null ? w * 0.35 : w1
  L.forEach((p, i) => {
    const q = L[Math.min(L.length - 1, i + 1)], pp = L[Math.max(0, i - 1)]
    const dx = q[0] - pp[0], dy = q[1] - pp[1], l = Math.hypot(dx, dy) || 1
    const ww = (w + (tipW - w) * (i / (L.length - 1))) / 2
    left.push([p[0] - (dy / l) * ww, p[1] + (dx / l) * ww])
    right.push([p[0] + (dy / l) * ww, p[1] - (dx / l) * ww])
  })
  if (w <= 1.2) return P(smooth(pts, false))
  return `<path d="${polyD(left.concat(right.reverse()))}" ${PAPER}/>`
}

/** 叶：base 叶基，ang 指向，len 长，wid 半宽，k 形：ovate / lance / round / heart / linear / oblong；serr 锯齿；vein 侧脉数 */
function leaf(base, ang, len, wid, o = {}) {
  const k = o.k || 'ovate'
  const prof = {
    ovate: [[0.0, 0], [0.18, 0.75], [0.42, 1], [0.72, 0.7], [1, 0]],
    lance: [[0, 0], [0.2, 0.6], [0.45, 0.75], [0.8, 0.4], [1, 0]],
    round: [[0, 0], [0.12, 0.8], [0.45, 1], [0.8, 0.8], [1, 0]],
    heart: [[0.08, 0], [0, 0.6], [0.22, 1], [0.6, 0.85], [1, 0]],
    linear: [[0, 0], [0.1, 0.8], [0.6, 0.8], [0.92, 0.5], [1, 0]],
    oblong: [[0, 0], [0.12, 0.85], [0.5, 1], [0.85, 0.85], [1, 0]],
    obovate: [[0, 0], [0.3, 0.6], [0.68, 1], [0.92, 0.7], [1, 0]]
  }[k]
  const ux = Math.cos(rad(ang)), uy = Math.sin(rad(ang))
  const at = (u, v) => [base[0] + ux * len * u - uy * wid * v, base[1] + uy * len * u + ux * wid * v]
  const top = prof.map(([u, v]) => at(u, v))
  const bot = prof.slice(1, -1).reverse().map(([u, v]) => at(u, -v))
  let pts = top.concat(bot)
  let outline = sample(pts, true, 6)
  if (o.serr) {
    outline = outline.map((p, i) => {
      if (i % 2) return p
      const c = [base[0] + ux * len * 0.5, base[1] + uy * len * 0.5]
      const dx = p[0] - c[0], dy = p[1] - c[1], l = Math.hypot(dx, dy) || 1
      return [p[0] + (dx / l) * o.serr, p[1] + (dy / l) * o.serr]
    })
  }
  let s = `<path d="${polyD(outline)}" ${PAPER}/>` + P(polyD(outline), o.thin ? 'stroke-width="0.8"' : '')
  s += T(`M${C.r1(base[0])} ${C.r1(base[1])}L${C.r1(at(0.94, 0)[0])} ${C.r1(at(0.94, 0)[1])}`)
  const nv = o.vein == null ? 4 : o.vein
  let d = ''
  for (let i = 1; i <= nv; i++) {
    const u = 0.12 + (0.7 * i) / (nv + 1)
    const p = at(u, 0)
    const vv = (prof.reduce((a, [pu, pv], j) => (j && prof[j - 1][0] <= u && u <= pu ? prof[j - 1][1] + ((pv - prof[j - 1][1]) * (u - prof[j - 1][0])) / (pu - prof[j - 1][0] || 1) : a), 0.5)) * 0.8
    const q1 = at(u + 0.16, vv), q2 = at(u + 0.16, -vv)
    d += `M${C.r1(p[0])} ${C.r1(p[1])}Q${C.r1(at(u + 0.05, vv * 0.6)[0])} ${C.r1(at(u + 0.05, vv * 0.6)[1])} ${C.r1(q1[0])} ${C.r1(q1[1])}`
    d += `M${C.r1(p[0])} ${C.r1(p[1])}Q${C.r1(at(u + 0.05, -vv * 0.6)[0])} ${C.r1(at(u + 0.05, -vv * 0.6)[1])} ${C.r1(q2[0])} ${C.r1(q2[1])}`
  }
  s += H(d)
  if (o.shade) s += H(hatch(clipHalf(outline, -uy, ux, -uy * base[0] + ux * base[1]), ang + 50, 1.6))
  return s
}

/** 掌状叶：lobes 裂数，deep 裂深 0..1 */
function palmate(cx, cy, r, lobes = 5, o = {}) {
  const deep = o.deep == null ? 0.55 : o.deep
  const spread = o.spread || 200
  const a0 = -90 - spread / 2
  const pts = []
  for (let i = 0; i < lobes; i++) {
    const a = a0 + (spread * (i + 0.5)) / lobes
    const len = r * (1 - Math.abs(i - (lobes - 1) / 2) * (o.taper || 0.1))
    const aL = a - spread / lobes / 2, aR = a + spread / lobes / 2
    pts.push(pol(cx, cy, r * (1 - deep) * 0.9, aL))
    pts.push(pol(cx, cy, len * 0.75, a - 9))
    pts.push(pol(cx, cy, len, a))
    pts.push(pol(cx, cy, len * 0.75, a + 9))
    if (i === lobes - 1) pts.push(pol(cx, cy, r * (1 - deep) * 0.9, aR))
  }
  pts.push([cx + 2, cy + 2], [cx - 2, cy + 2])
  let outline = sample(pts, true, 4, 0.4)
  if (o.serr) outline = outline.map((p, i) => (i % 2 ? p : [p[0] + (p[0] - cx) * 0.04, p[1] + (p[1] - cy) * 0.04]))
  let s = `<path d="${polyD(outline)}" ${PAPER}/>` + P(polyD(outline))
  let d = ''
  for (let i = 0; i < lobes; i++) {
    const a = a0 + (spread * (i + 0.5)) / lobes
    const len = r * (1 - Math.abs(i - (lobes - 1) / 2) * (o.taper || 0.1))
    const tip = pol(cx, cy, len * 0.92, a)
    d += `M${C.r1(cx)} ${C.r1(cy)}L${C.r1(tip[0])} ${C.r1(tip[1])}`
    for (let k = 0.35; k < 0.85; k += 0.2) {
      const p = pol(cx, cy, len * k, a)
      d += `M${C.r1(p[0])} ${C.r1(p[1])}L${C.r1(pol(p[0], p[1], len * 0.14, a - 35)[0])} ${C.r1(pol(p[0], p[1], len * 0.14, a - 35)[1])}M${C.r1(p[0])} ${C.r1(p[1])}L${C.r1(pol(p[0], p[1], len * 0.14, a + 35)[0])} ${C.r1(pol(p[0], p[1], len * 0.14, a + 35)[1])}`
    }
  }
  s += T(d.split('M').slice(0, lobes + 1).join('M')) + H('M' + d.split('M').slice(lobes + 1).join('M'))
  s += P(`M${cx} ${cy}L${cx + (o.petiole || 0) * 0.3} ${cy + (o.petiole == null ? 22 : o.petiole)}`)
  if (o.shade) s += H(hatch(clipHalf(outline, -1, 0, -cx), 50, 1.7))
  return s
}

/** 花（正面）：n 瓣，k 瓣形 round / point / notch / ruffle / long / heart / narrow；layers 层；center */
function flower(cx, cy, r, n = 5, o = {}) {
  const k = o.k || 'round'
  const rot = o.rot == null ? -90 : o.rot
  let s = ''
  const layers = o.layers || 1
  for (let L = layers - 1; L >= 0; L--) {
    const rr = r * (1 - L * 0.22) * (L ? 1 : 1)
    const off = (L * 180) / n
    for (let i = 0; i < n; i++) {
      const a = rot + off + (360 * i) / n
      s += petal(cx, cy, rr, a, (360 / n) * (o.wide || 0.9), k, L > 0)
    }
  }
  const c = o.center || 'stamens'
  if (c === 'stamens' && r < 7) {
    s += dot(cx, cy, Math.max(0.6, r * 0.16))
  } else if (c === 'stamens') {
    let d = ''
    const sr = r * (o.cs || 0.32)
    for (let i = 0; i < (o.ns || 14); i++) {
      const a = (360 * i) / (o.ns || 14) + 7
      const p = pol(cx, cy, sr, a)
      d += `M${C.r1(cx + Math.cos(rad(a)) * 1.2)} ${C.r1(cy + Math.sin(rad(a)) * 1.2)}L${C.r1(p[0])} ${C.r1(p[1])}`
      s += dot(p[0], p[1], 0.7)
    }
    s += H(d) + ring(cx, cy, 1.4, 0.7)
  } else if (c === 'disc') {
    const dr = r * (o.cs || 0.34)
    s += `<circle cx="${C.r1(cx)}" cy="${C.r1(cy)}" r="${C.r1(dr)}" ${PAPER}/>` + ring(cx, cy, dr)
    const rg = C.rng('disc' + cx)
    for (let i = 0; i < dr * 3; i++) {
      const a = rg() * 6.28, q = Math.sqrt(rg()) * dr * 0.85
      s += dot(cx + Math.cos(a) * q, cy + Math.sin(a) * q, 0.55)
    }
  } else if (c === 'cup') {
    s += `<circle cx="${C.r1(cx)}" cy="${C.r1(cy)}" r="${C.r1(r * 0.38)}" ${PAPER}/>` + ring(cx, cy, r * 0.38) + ring(cx, cy, r * 0.24, 0.6) + P(`M${C.r1(cx - r * 0.38)} ${C.r1(cy)}q${C.r1(r * 0.1)} ${C.r1(-r * 0.06)} ${C.r1(r * 0.19)} 0t${C.r1(r * 0.19)} 0t${C.r1(r * 0.19)} 0t${C.r1(r * 0.19)} 0`, 'stroke-width="0.6"')
  } else if (c === 'dark') {
    s += `<circle cx="${C.r1(cx)}" cy="${C.r1(cy)}" r="${C.r1(r * 0.22)}" fill="${C.INK}" stroke="none"/>`
    for (let i = 0; i < 10; i++) { const p = pol(cx, cy, r * 0.32, i * 36); s += dot(p[0], p[1], 0.6) }
  } else if (c === 'dot') s += dot(cx, cy, r * 0.12)
  if (o.face) for (let i = 0; i < 3; i++) {
    const a = rot + 60 + i * 120
    let d = ''
    for (let j = -2; j <= 2; j++) d += `M${C.r1(cx)} ${C.r1(cy)}L${C.r1(pol(cx, cy, r * 0.5, a + j * 7)[0])} ${C.r1(pol(cx, cy, r * 0.5, a + j * 7)[1])}`
    s += H(d)
  }
  return s
}

function petal(cx, cy, r, a, span, k, back) {
  const w = Math.tan(rad(span / 2)) * r * 0.55
  const at = (u, v) => [cx + Math.cos(rad(a)) * r * u - Math.sin(rad(a)) * w * v, cy + Math.sin(rad(a)) * r * u + Math.cos(rad(a)) * w * v]
  let pts
  if (k === 'point') pts = [at(0, 0), at(0.35, 0.8), at(0.7, 0.75), at(1, 0), at(0.7, -0.75), at(0.35, -0.8)]
  else if (k === 'narrow') pts = [at(0, 0), at(0.4, 0.45), at(0.85, 0.35), at(1, 0), at(0.85, -0.35), at(0.4, -0.45)]
  else if (k === 'notch') pts = [at(0, 0), at(0.4, 0.95), at(0.9, 0.85), at(0.94, 0.25), at(0.86, 0), at(0.94, -0.25), at(0.9, -0.85), at(0.4, -0.95)]
  else if (k === 'ruffle') pts = [at(0, 0), at(0.4, 1.05), at(0.82, 1.05), at(0.96, 0.6), at(0.92, 0.3), at(1, 0), at(0.92, -0.3), at(0.96, -0.6), at(0.82, -1.05), at(0.4, -1.05)]
  else if (k === 'long') pts = [at(0, 0), at(0.3, 0.55), at(0.75, 0.6), at(1, 0), at(0.75, -0.6), at(0.3, -0.55)]
  else if (k === 'heart') pts = [at(0, 0), at(0.4, 0.9), at(0.95, 0.9), at(0.88, 0), at(0.95, -0.9), at(0.4, -0.9)]
  else if (k === 'teeth') pts = [at(0, 0), at(0.5, 0.9), at(0.9, 0.85), at(1, 0.55), at(0.92, 0.3), at(1, 0), at(0.92, -0.3), at(1, -0.55), at(0.9, -0.85), at(0.5, -0.9)]
  else pts = [at(0, 0), at(0.35, 0.95), at(0.78, 0.98), at(1, 0.3), at(1, -0.3), at(0.78, -0.98), at(0.35, -0.95)]
  const small = r < 7
  const poly = sample(pts, true, small ? 2 : 5)
  let s = `<path d="${polyD(poly)}" ${PAPER} stroke-width="${small ? 0.7 : 0.9}"/>`
  const v = at(0.72, 0)
  if (!small) s += H(`M${C.r1(at(0.12, 0)[0])} ${C.r1(at(0.12, 0)[1])}L${C.r1(v[0])} ${C.r1(v[1])}`)
  if (back) s += H(hatch(poly, a + 70, 1.8))
  return s
}

/** 钟 / 漏斗 / 喇叭形花（侧视），ang 开口方向 */
function bell(x, y, len, wid, ang = -90, o = {}) {
  const ux = Math.cos(rad(ang)), uy = Math.sin(rad(ang))
  const at = (u, v) => [x + ux * len * u - uy * wid * v, y + uy * len * u + ux * wid * v]
  const k = o.k || 'bell'
  const prof = k === 'funnel' ? [[0, 0.12], [0.5, 0.2], [0.8, 0.5], [1, 1]] : k === 'trumpet' ? [[0, 0.15], [0.6, 0.28], [0.85, 0.55], [1, 0.9]] : k === 'tube' ? [[0, 0.3], [0.5, 0.36], [0.9, 0.42], [1, 0.5]] : [[0, 0.3], [0.3, 0.6], [0.75, 0.75], [1, 0.95]]
  const pts = prof.map(([u, v]) => at(u, v)).concat(prof.slice().reverse().map(([u, v]) => at(u, -v)))
  const poly = sample(pts, true, 5)
  let s = `<path d="${polyD(poly)}" ${PAPER}/>` + P(polyD(poly))
  const lips = o.lobes || 5
  let d = `M${C.r1(at(1, 1)[0])} ${C.r1(at(1, 1)[1])}`
  for (let i = 1; i <= lips; i++) {
    const v = 1 - (2 * i) / lips
    const m = at(1.06, v + 1 / lips)
    d += `Q${C.r1(m[0])} ${C.r1(m[1])} ${C.r1(at(1, v)[0])} ${C.r1(at(1, v)[1])}`
  }
  s += P(d, 'stroke-width="0.8"')
  let lines = ''
  for (let i = -2; i <= 2; i++) lines += `M${C.r1(at(0.1, i * 0.05)[0])} ${C.r1(at(0.1, i * 0.05)[1])}L${C.r1(at(0.92, i * 0.3)[0])} ${C.r1(at(0.92, i * 0.3)[1])}`
  s += H(lines)
  if (o.shade) s += H(hatch(clipHalf(poly, -uy, ux, -uy * x + ux * y), ang + 60, 1.6))
  if (o.calyx) s += P(`M${C.r1(at(0, 0.4)[0])} ${C.r1(at(0, 0.4)[1])}L${C.r1(at(0.22, 0.42)[0])} ${C.r1(at(0.22, 0.42)[1])}M${C.r1(at(0, -0.4)[0])} ${C.r1(at(0, -0.4)[1])}L${C.r1(at(0.22, -0.42)[0])} ${C.r1(at(0.22, -0.42)[1])}`)
  return s
}

/** 果：round 圆果 / bumpy 荔枝杨梅 / persimmon 柿 / pome 有萼 / berry 小浆果 */
function fruit(x, y, r, o = {}) {
  let s = `<circle cx="${C.r1(x)}" cy="${C.r1(y)}" r="${C.r1(r)}" ${PAPER}/>` + ring(x, y, r)
  if (o.k === 'bumpy') {
    for (let i = 0; i < r * 2.2; i++) {
      const rg = C.rng('b' + x + y + i)
      const a = rg() * 6.28, q = Math.sqrt(rg()) * r * 0.86
      s += ring(x + Math.cos(a) * q, y + Math.sin(a) * q, Math.max(0.6, r * 0.09), 0.5)
    }
  } else if (o.k !== 'berry') {
    s += H(hatch(clipHalf(ellipsePts(x, y, r - 0.6, r - 0.6, 0, 20), -1, -1, -(x + y) - r * 0.3), 45, Math.max(1.2, r * 0.14)))
    s += T(`M${C.r1(x - r * 0.45)} ${C.r1(y - r * 0.2)}q${C.r1(r * 0.1)} ${C.r1(-r * 0.3)} ${C.r1(r * 0.35)} ${C.r1(-r * 0.4)}`)
  } else s += dot(x - r * 0.3, y - r * 0.3, Math.max(0.5, r * 0.18))
  if (o.calyx === 'star') {
    let d = ''
    for (let i = 0; i < 5; i++) { const p = pol(x, y + r, r * 0.4, -90 + i * 72); d += `M${C.r1(x)} ${C.r1(y + r)}L${C.r1(p[0])} ${C.r1(p[1])}` }
    s += P(d)
  }
  if (o.calyx === 'persimmon') {
    let d = ''
    for (let i = 0; i < 4; i++) {
      const a = -90 + i * 90 + 45
      const p = pol(x, y - r + 1, r * 0.55, a)
      d += `M${C.r1(x)} ${C.r1(y - r + 1)}Q${C.r1(pol(x, y - r + 1, r * 0.4, a - 20)[0])} ${C.r1(pol(x, y - r + 1, r * 0.4, a - 20)[1])} ${C.r1(p[0])} ${C.r1(p[1])}Q${C.r1(pol(x, y - r + 1, r * 0.4, a + 20)[0])} ${C.r1(pol(x, y - r + 1, r * 0.4, a + 20)[1])} ${C.r1(x)} ${C.r1(y - r + 1)}`
    }
    s += P(d, PAPER)
  }
  if (o.calyx === 'crown') s += P(`M${C.r1(x - r * 0.3)} ${C.r1(y - r + 0.6)}l-1 -4l2.2 2l1 -3.4l1 3.4l2.2 -2l-1 4`)
  if (o.calyx === 'top') s += P(`M${C.r1(x - 2)} ${C.r1(y - r + 1)}l2 -2.4l2 2.4`)
  return s
}

/** 羽状复叶：沿轴生成 n 对小叶 */
function pinnate(base, ang, len, n, ll, lw, o = {}) {
  const ux = Math.cos(rad(ang)), uy = Math.sin(rad(ang))
  let s = P(`M${C.r1(base[0])} ${C.r1(base[1])}L${C.r1(base[0] + ux * len)} ${C.r1(base[1] + uy * len)}`)
  for (let i = 0; i < n; i++) {
    const u = 0.15 + (0.8 * i) / n
    const p = [base[0] + ux * len * u, base[1] + uy * len * u]
    s += leaf(p, ang - (o.splay || 55), ll, lw, { k: o.k || 'lance', vein: o.vein == null ? 2 : o.vein, serr: o.serr, thin: 1 })
    s += leaf(p, ang + (o.splay || 55), ll, lw, { k: o.k || 'lance', vein: o.vein == null ? 2 : o.vein, serr: o.serr, thin: 1 })
  }
  if (o.odd) s += leaf([base[0] + ux * len, base[1] + uy * len], ang, ll, lw, { k: o.k || 'lance', vein: 2, thin: 1 })
  return s
}

/** 总状 / 穗状花序：沿轴放小花 */
function raceme(pts, n, fn, o = {}) {
  let s = (o.axis === false ? '' : P(smooth(pts, false), 'stroke-width="0.9"'))
  const L = sample(pts, false, 10)
  for (let i = 0; i < n; i++) {
    const u = (o.from || 0.1) + ((1 - (o.from || 0.1)) * i) / Math.max(1, n - 1)
    const idx = Math.min(L.length - 1, Math.round(u * (L.length - 1)))
    const p = L[idx], q = L[Math.min(L.length - 1, idx + 1)], pp = L[Math.max(0, idx - 1)]
    const ang = (Math.atan2(q[1] - pp[1], q[0] - pp[0]) * 180) / Math.PI
    s += fn(p, ang, i, u)
  }
  return s
}

function ground(y = 104, w = 80) {
  return T(`M${60 - w / 2} ${y}h${w}`) + H(`M${60 - w * 0.3} ${y + 2.6}h${w * 0.2}M${60 + w * 0.05} ${y + 2.6}h${w * 0.25}`)
}

module.exports = { stem, leaf, palmate, flower, petal, bell, fruit, pinnate, raceme, ground, pol, PAPER }
