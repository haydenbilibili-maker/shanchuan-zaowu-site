/**
 * 昆虫版：蝶 / 蛾（翅形 × 斑纹参数）、甲虫（体形 × 角 / 上颚）、蜻蜓豆娘、蝉、螳螂、鸣虫、蜂
 */
const C = require('./core')
const { smooth, sample, along, clipHalf, hatch, P, T, H, dot, ring, line, mirror, tf, ellipsePts, polyD } = C

// ———————————————— 蝶 / 蛾 ————————————————
const FORE = {
  round: [[57, 45], [46, 33], [30, 26], [16, 28], [9, 38], [13, 50], [30, 57], [57, 56]],
  point: [[57, 45], [44, 31], [26, 23], [9, 21], [12, 34], [26, 50], [57, 56]],
  falcate: [[57, 45], [42, 30], [22, 25], [9, 23], [15, 33], [10, 42], [28, 55], [57, 56]],
  long: [[57, 45], [38, 32], [16, 26], [4, 25], [9, 36], [32, 51], [57, 55]],
  rounded: [[57, 45], [45, 33], [28, 28], [16, 31], [13, 42], [24, 54], [57, 56]],
  hook: [[57, 45], [40, 31], [18, 26], [7, 22], [9, 30], [14, 30], [14, 40], [30, 54], [57, 56]],
  hawk: [[57, 46], [38, 39], [16, 33], [5, 33], [9, 40], [34, 51], [57, 55]],
  tri: [[57, 45], [40, 31], [20, 25], [8, 24], [12, 36], [26, 54], [57, 56]]
}
const HIND = {
  round: [[57, 59], [40, 58], [24, 64], [20, 78], [30, 90], [46, 90], [56, 76]],
  tail: [[57, 59], [40, 59], [28, 66], [26, 80], [31, 88], [31, 101], [36, 101], [39, 90], [49, 85], [56, 72]],
  scallop: [[57, 59], [40, 59], [27, 64], [22, 72], [25, 79], [22, 85], [30, 90], [36, 88], [44, 92], [50, 84], [56, 72]],
  longtail: [[57, 59], [44, 60], [34, 66], [32, 78], [33, 86], [29, 100], [24, 113], [29, 113], [36, 96], [42, 86], [50, 80], [56, 70]],
  /** 三尾：外侧一条最长，末端略宽，往臀角依次变短 */
  threetail: [[57, 59], [40, 59], [28, 66], [26, 78], [28, 86], [25, 97], [26, 102], [30, 102], [32, 95], [33, 88], [35, 95], [38, 95], [39, 88], [42, 92], [45, 91], [45, 85], [52, 79], [56, 70]],
  twotail: [[57, 59], [40, 59], [28, 66], [27, 80], [30, 87], [27, 97], [32, 96], [37, 89], [40, 97], [44, 94], [44, 87], [52, 80], [56, 70]],
  small: [[57, 59], [44, 59], [34, 64], [32, 74], [38, 82], [50, 82], [56, 72]],
  moth: [[57, 59], [42, 58], [26, 62], [20, 74], [28, 86], [44, 88], [56, 74]],
  mothtail: [[57, 59], [42, 59], [30, 64], [28, 76], [34, 86], [34, 100], [30, 114], [36, 114], [40, 98], [46, 84], [56, 72]],
  multitail: [[57, 59], [42, 59], [30, 65], [27, 76], [30, 84], [26, 93], [31, 92], [35, 88], [36, 97], [40, 92], [42, 88], [50, 82], [56, 72]],
  hawk: [[57, 58], [44, 58], [34, 61], [32, 68], [40, 72], [56, 66]]
}

function wingPoly(pts, s) {
  return sample(tf(pts, [58, 56], s), true, 8)
}

/** 从翅基向外缘放射的翅脉 */
function veins(poly, base, n, from = 0.12, to = 0.72) {
  let d = ''
  for (let i = 0; i < n; i++) {
    const p = along(poly.concat([poly[0]]), from + ((to - from) * i) / Math.max(1, n - 1))
    const q = [base[0] + (p[0] - base[0]) * 0.92, base[1] + (p[1] - base[1]) * 0.92]
    d += line(base, q)
  }
  return d
}

/** 翅的分区：apex 翅端 / margin 外缘带 / base 翅基 / band 中带 / all 全翅 / spotband 外缘一列斑 */
function region(kind, poly, base, opt = {}) {
  if (kind === 'all') return [poly]
  if (kind === 'apex') return [clipHalf(poly, 1, 0, opt.x || 26)]
  if (kind === 'base') return [clipHalf(poly, -1, 0, -(opt.x || 42))]
  if (kind === 'margin') {
    const k = opt.f || 0.72
    const inner = poly.map(([x, y]) => [base[0] + (x - base[0]) * k, base[1] + (y - base[1]) * k])
    return [poly, inner]
  }
  if (kind === 'inner') {
    const k = opt.f || 0.62
    return [poly.map(([x, y]) => [base[0] + (x - base[0]) * k, base[1] + (y - base[1]) * k])]
  }
  if (kind === 'allbut') {
    // 全翅排线，留出一条浅色带（opt.a / opt.b）或一个圆斑（opt.c = [x, y, r]）
    const hole = opt.c ? C.ellipsePts(opt.c[0], opt.c[1], opt.c[2], opt.c[3] || opt.c[2], 0, 20) : region('band', poly, base, opt)[0]
    return [poly, hole]
  }
  if (kind === 'band') {
    // 与「翅基 → 某方向」垂直的一条带：opt.a, opt.b 为离翅基的距离
    const dir = opt.dir || [-1, -0.25]
    const l = Math.hypot(dir[0], dir[1])
    const ux = dir[0] / l, uy = dir[1] / l
    const c0 = ux * base[0] + uy * base[1]
    let r = clipHalf(poly, -ux, -uy, -(c0 + opt.a))
    r = clipHalf(r, ux, uy, c0 + opt.b)
    return [r]
  }
  return [poly]
}

function eyespot(x, y, r) {
  return ring(x, y, r) + ring(x, y, r * 0.62, 0.7) + C.dot(x, y, r * 0.28)
}

function antenna(kind) {
  if (kind === 'feather') {
    let d = 'M59 40 C55 33 50 28 44 24 M61 40 C65 33 70 28 76 24'
    let t = ''
    for (let i = 1; i < 7; i++) {
      const u = i / 7
      const x = 59 - 15 * u, y = 40 - 16 * u
      t += `M${C.r1(x)} ${C.r1(y)}l-2.4 1.6M${C.r1(x)} ${C.r1(y)}l1.2 -2.6`
      t += `M${C.r1(120 - x)} ${C.r1(y)}l2.4 1.6M${C.r1(120 - x)} ${C.r1(y)}l-1.2 -2.6`
    }
    return P(d) + H(t)
  }
  if (kind === 'short') return P('M59 40 C57 36 54 34 51 33 M61 40 C63 36 66 34 69 33')
  return P('M59.4 41 C56 32 52 26 47 21 M60.6 41 C64 32 68 26 73 21') + dot(47, 21, 1.6) + dot(73, 21, 1.6)
}

function lepBody(kind) {
  if (kind === 'moth') {
    return P(smooth(ellipsePts(60, 49, 4.2, 8, 0, 10))) + P(smooth(ellipsePts(60, 68, 3.6, 12, 0, 10))) +
      H('M57 62h6M56.6 66h6.8M56.6 70h6.8M57 74h6M57.6 78h4.8') + ring(60, 39.5, 2.6)
  }
  if (kind === 'hawk') {
    return P(smooth(ellipsePts(60, 50, 4.8, 9, 0, 10))) + P(smooth(ellipsePts(60, 72, 4.2, 15, 0, 10))) +
      H('M56.4 64h7.2M56 68h8M56 72h8M56.4 76h7.2M57 80h6M57.8 84h4.4') + ring(60, 39, 3)
  }
  return '<path d="M60 40 C58.5 50 58.5 72 60 86 C61.5 72 61.5 50 60 40 Z" fill="' + C.INK + '" stroke="none"/>' + ring(60, 39, 1.9)
}

/**
 * 蝶 / 蛾
 * o = { fore, hind, s, veins:[nf, nh], dark:[{w, k, ...}], eyes:[{w, x, y, r}], spots:{w, n, r}, body, ant, window }
 */
function lepidoptera(o) {
  const s = o.s || 1
  const fb = tf([[57, 50]], [58, 56], s)[0]
  const hb = tf([[57, 63]], [58, 56], s)[0]
  const fp = wingPoly(FORE[o.fore || 'round'], s)
  const hp = wingPoly(HIND[o.hind || 'round'], s)
  let left = P(polyD(fp)) + P(polyD(hp))
  const nv = o.veins || [6, 5]
  left += T(veins(fp, fb, nv[0], 0.14, 0.7) + veins(hp, hb, nv[1], 0.1, 0.62))
  ;(o.dark || []).forEach((dk) => {
    const poly = dk.w === 'hind' ? hp : fp
    const base = dk.w === 'hind' ? hb : fb
    left += H(hatch(region(dk.k, poly, base, dk), dk.ang || (dk.w === 'hind' ? -35 : 40), dk.gap || 1.9))
  })
  ;(o.spots || []).forEach((sp) => {
    const poly = sp.w === 'hind' ? hp : fp
    const base = sp.w === 'hind' ? hb : fb
    for (let i = 0; i < sp.n; i++) {
      const p = along(poly.concat([poly[0]]), sp.from + ((sp.to - sp.from) * i) / Math.max(1, sp.n - 1))
      const k = sp.k || 0.84
      left += dot(base[0] + (p[0] - base[0]) * k, base[1] + (p[1] - base[1]) * k, sp.r || 1.3)
    }
  })
  ;(o.eyes || []).forEach((e) => { left += eyespot(e.x, e.y, e.r) })
  ;(o.windows || []).forEach((w) => { left += T(smooth(w)) })
  return mirror(left) + lepBody(o.body) + antenna(o.ant)
}

// ———————————————— 甲虫 ————————————————
function legPaths(y0, spread = 1, len = 1) {
  const L = (x0, y, a, b, c) =>
    `M${x0} ${y} L${C.r1(x0 - a[0] * spread)} ${C.r1(y + a[1] * len)} L${C.r1(x0 - b[0] * spread)} ${C.r1(y + b[1] * len)} L${C.r1(x0 - c[0] * spread)} ${C.r1(y + c[1] * len)}`
  return P(L(54, y0, [10, -4], [16, -12], [18, -16]) + L(53, y0 + 10, [12, 1], [21, -1], [25, -2]) + L(54, y0 + 20, [12, 10], [18, 22], [20, 27]))
}

/**
 * o = { kind:'chafer'|'ladybug'|'stag'|'rhino'|'bup'|'long'|'weevil'|'tiger'|'scarab'|'firefly',
 *       w, l, horns, mand, spots, stripes }
 */
function beetle(o) {
  const k = o.kind
  const w = o.w || 20 // 鞘翅半宽
  const top = o.top || 50 // 鞘翅前缘
  const len = o.l || 44
  let el
  if (k === 'ladybug') el = sample(C.ellipsePts(60, 64, 22, 22, 0, 24), true, 3)
  else if (k === 'bup') el = sample([[60, top], [60 - w, top + 2], [60 - w + 1, top + len * 0.55], [60 - w * 0.55, top + len * 0.9], [60, top + len], [60 + w * 0.55, top + len * 0.9], [60 + w - 1, top + len * 0.55], [60 + w, top + 2]], true, 6)
  else el = sample([[60, top], [60 - w, top + 3], [60 - w - 1, top + len * 0.6], [60 - w * 0.7, top + len * 0.92], [60, top + len], [60 + w * 0.7, top + len * 0.92], [60 + w + 1, top + len * 0.6], [60 + w, top + 3]], true, 6)
  let s = ''
  // 足在最底层
  const legY = top - 6
  s += mirror(legPaths(legY, o.legSpread || 1, o.legLen || 1))
  s += P(polyD(el)) + P(`M60 ${top}L60 ${C.r1(top + len - 1)}`)
  // 前胸背板
  const pw = o.pw || w * 0.82
  const pt = top - (o.ph || 14)
  let pr
  if (k === 'ladybug') pr = smooth([[60 - 11, 44], [60 - 9, 38], [60, 36], [60 + 9, 38], [60 + 11, 44]], false)
  else pr = smooth([[60 - pw * 0.7, pt + 1], [60 - pw, pt + (top - pt) * 0.55], [60 - pw * 0.92, top], [60 + pw * 0.92, top], [60 + pw, pt + (top - pt) * 0.55], [60 + pw * 0.7, pt + 1]], true)
  s += P(pr)
  // 头
  const hy = k === 'ladybug' ? 34 : pt - 4
  if (k !== 'firefly') s += P(smooth(ellipsePts(60, hy, k === 'tiger' ? 8 : 6, 4.6, 0, 8)))
  if (k === 'tiger') s += mirror(ring(53, hy, 2.6) + dot(53, hy, 1.2))
  // 触角
  if (k === 'long') s += P('M55 ' + (hy - 2) + ' C44 20 30 22 22 40 C16 54 14 70 12 92 M65 ' + (hy - 2) + ' C76 20 90 22 98 40 C104 54 106 70 108 92') + H(antennaTicks())
  else if (k === 'weevil') s += P(`M57 ${hy - 3} L56 ${hy - 14} M63 ${hy - 3} L64 ${hy - 14} M56 ${hy - 10} L48 ${hy - 16} M64 ${hy - 10} L72 ${hy - 16}`)
  else if (k === 'chafer' || k === 'scarab' || k === 'rhino') s += P(`M55 ${hy - 2} L50 ${hy - 6} M65 ${hy - 2} L70 ${hy - 6}`) + H(`M50 ${hy - 6}l-2 -2M50 ${hy - 6}l-2.6 0M70 ${hy - 6}l2 -2M70 ${hy - 6}l2.6 0`)
  else s += P(`M56 ${hy - 2} C52 ${hy - 8} 48 ${hy - 10} 44 ${hy - 12} M64 ${hy - 2} C68 ${hy - 8} 72 ${hy - 10} 76 ${hy - 12}`)
  // 上颚 / 角
  if (o.mand) s += mandibles(o.mand, hy)
  if (o.horns) s += horns(o.horns, hy, pt)
  if (k === 'weevil') s += P(`M58 ${hy - 3} L58.5 ${hy - 16} L61.5 ${hy - 16} L62 ${hy - 3}`)
  if (k === 'scarab') s += P(`M53 ${hy - 2} L54 ${hy - 6} L57 ${hy - 4} L60 ${hy - 7} L63 ${hy - 4} L66 ${hy - 6} L67 ${hy - 2}`)
  if (k === 'firefly') s += mirror(dot(55, pt + 5, 1.6))
  // 纹样
  if (o.stripes) s += H(stripes(el, o.stripes))
  if (o.dark) s += H(hatch(el, o.dark.ang || 60, o.dark.gap || 2))
  if (o.band) s += H(hatch(clipHalf(clipHalf(el, 0, -1, -(top + len * o.band[0])), 0, 1, top + len * o.band[1]), 30, 1.6))
  if (o.spots) o.spots.forEach(([x, y, r]) => { s += mirror(dot(x, y, r)) })
  if (o.rings) o.rings.forEach(([x, y, r]) => { s += mirror(ring(x, y, r, 0.8)) })
  if (o.pspots) o.pspots.forEach(([x, y, r]) => { s += mirror(dot(x, y, r)) })
  if (o.gloss) s += T(`M${60 - w * 0.55} ${top + 6} C${60 - w * 0.7} ${top + len * 0.35} ${60 - w * 0.6} ${top + len * 0.6} ${60 - w * 0.4} ${top + len * 0.8}`)
  return s
}

function antennaTicks() {
  let t = ''
  const pts = sample([[55, 28], [44, 20], [30, 22], [22, 40], [16, 54], [14, 70], [12, 92]], false, 4)
  for (let i = 3; i < pts.length; i += 3) {
    const [x, y] = pts[i]
    t += `M${C.r1(x - 1.4)} ${C.r1(y)}h2.8M${C.r1(120 - x - 1.4)} ${C.r1(y)}h2.8`
  }
  return t
}

function stripes(el, n) {
  const xs = el.map((p) => p[0])
  const mn = Math.min(...xs), mx = Math.max(...xs)
  let d = ''
  for (let i = 1; i < n; i++) {
    const x = mn + ((mx - mn) * i) / n
    if (Math.abs(x - 60) < 1.5) continue
    const ys = []
    for (let j = 0; j < el.length; j++) {
      const p = el[j], q = el[(j + 1) % el.length]
      if ((p[0] - x) * (q[0] - x) < 0) ys.push(p[1] + ((q[1] - p[1]) * (x - p[0])) / (q[0] - p[0]))
    }
    ys.sort((a, b) => a - b)
    if (ys.length >= 2) d += `M${C.r1(x)} ${C.r1(ys[0] + 2)}L${C.r1(x)} ${C.r1(ys[ys.length - 1] - 2)}`
  }
  return d
}

/** 上颚：antler 鹿角形 / straight 长直带齿 / curved 长弯 / short 短钳 / up 上翘 */
function mandibles(kind, hy) {
  const m = {
    antler: [[56, hy - 3], [50, hy - 12], [46, hy - 22], [47, hy - 30], [52, hy - 34]],
    straight: [[56, hy - 3], [53, hy - 14], [51, hy - 26], [50, hy - 38], [53, hy - 44]],
    curved: [[56, hy - 3], [47, hy - 10], [43, hy - 22], [46, hy - 34], [54, hy - 40]],
    short: [[56, hy - 3], [51, hy - 8], [50, hy - 14], [54, hy - 18]],
    up: [[56, hy - 3], [48, hy - 8], [44, hy - 18], [48, hy - 28], [56, hy - 32]]
  }[kind]
  let d = smooth(m, false)
  let t = ''
  if (kind === 'antler') t = `M47 ${hy - 20}L53 ${hy - 22}M48 ${hy - 14}L52 ${hy - 13}`
  if (kind === 'straight') for (let i = 0; i < 5; i++) t += `M${C.r1(52.5 - i * 0.6)} ${hy - 12 - i * 6}l2 0.6`
  if (kind === 'curved') t = `M45 ${hy - 20}l3 1M44 ${hy - 26}l3 0`
  if (kind === 'short') t = `M51 ${hy - 10}l2.6 0.4`
  return mirror(P(d) + T(t))
}

/** 角：hercules / atlas / fork / elephas */
function horns(kind, hy, pt) {
  if (kind === 'hercules') {
    return P(`M57 ${pt + 2} C56 ${pt - 14} 56 ${hy - 30} 60 ${hy - 46} C64 ${hy - 30} 64 ${pt - 14} 63 ${pt + 2}`) +
      P(`M58 ${hy - 3} C56 ${hy - 12} 57 ${hy - 22} 60 ${hy - 30} C63 ${hy - 22} 64 ${hy - 12} 62 ${hy - 3}`) +
      H(`M58.6 ${hy - 36}h2.8M58.4 ${hy - 31}h3.2M58 ${hy - 26}h4`) + T(`M57.6 ${hy - 16}l-1.6 -1M62.4 ${hy - 16}l1.6 -1`)
  }
  if (kind === 'atlas') {
    return mirror(P(`M50 ${pt + 3} C44 ${pt - 6} 42 ${hy - 18} 44 ${hy - 30}`)) +
      P(`M58 ${hy - 3} C57 ${hy - 14} 58 ${hy - 24} 60 ${hy - 32} C62 ${hy - 24} 63 ${hy - 14} 62 ${hy - 3}`)
  }
  if (kind === 'fork') {
    return P(`M58.5 ${hy - 3} L59 ${hy - 20} M61.5 ${hy - 3} L61 ${hy - 20}`) +
      mirror(P(`M59 ${hy - 20} L54 ${hy - 28} M56.5 ${hy - 24} L54 ${hy - 31}`)) +
      mirror(P(`M58 ${pt + 1} L56 ${pt - 5}`))
  }
  if (kind === 'elephas') {
    return P(`M57 ${hy - 3} C55 ${hy - 16} 56 ${hy - 28} 60 ${hy - 36} C64 ${hy - 28} 65 ${hy - 16} 63 ${hy - 3}`) +
      mirror(P(`M52 ${pt + 2} L49 ${pt - 4}`)) + H(`M58 ${hy - 20}h4M57.6 ${hy - 14}h4.8M58.6 ${hy - 26}h2.8`)
  }
  return ''
}

// ———————————————— 蜻蜓 / 豆娘 ————————————————
function odonata(o) {
  const damsel = o.damsel
  const fw = damsel
    ? [[57, 38], [44, 33], [22, 31], [8, 34], [8, 38], [24, 39], [44, 41], [57, 41]]
    : [[57, 37], [44, 31], [24, 28], [6, 30], [6, 36], [26, 39], [46, 41], [57, 41]]
  const hw = damsel
    ? [[57, 45], [44, 46], [22, 47], [9, 51], [10, 54], [26, 53], [44, 50], [57, 48]]
    : [[57, 44], [44, 44], [24, 46], [7, 50], [8, 57], [26, 56], [46, 50], [57, 48]]
  const fp = sample(fw, true, 6), hp = sample(hw, true, 6)
  let L = P(polyD(fp)) + P(polyD(hp))
  // 翅脉：前缘脉 + 网格
  let net = ''
  ;[fp, hp].forEach((pl) => {
    for (let i = 1; i < 9; i++) {
      const x = 57 - i * 5.4
      const ys = []
      for (let j = 0; j < pl.length; j++) {
        const p = pl[j], q = pl[(j + 1) % pl.length]
        if ((p[0] - x) * (q[0] - x) < 0) ys.push(p[1] + ((q[1] - p[1]) * (x - p[0])) / (q[0] - p[0]))
      }
      ys.sort((a, b) => a - b)
      if (ys.length >= 2) net += `M${C.r1(x)} ${C.r1(ys[0])}L${C.r1(x)} ${C.r1(ys[ys.length - 1])}`
    }
  })
  L += H(net) + T(smooth([[57, 39], [40, 36], [20, 34], [8, 35]], false) + smooth([[57, 46], [40, 48], [20, 50], [9, 53]], false))
  // 翅痣
  L += `<rect x="12" y="${damsel ? 33.4 : 30.6}" width="3.4" height="1.8" fill="${C.INK}" stroke="none"/>`
  if (o.wingDark === 'all') L += H(hatch(fp, 30, 1.6) + hatch(hp, 30, 1.6))
  if (o.wingDark === 'half') L += H(hatch(clipHalf(fp, -1, 0, -34), 30, 1.6) + hatch(clipHalf(hp, -1, 0, -30), 30, 1.6))
  if (o.wingDark === 'tip') L += H(hatch(clipHalf(fp, 1, 0, 20), 30, 1.4) + hatch(clipHalf(hp, 1, 0, 20), 30, 1.4))
  let body = ''
  body += P(smooth(ellipsePts(60, 32, damsel ? 5.5 : 7, 4.4, 0, 10)))
  if (!damsel) body += mirror(P(smooth(ellipsePts(55.4, 31, 3.4, 3.6, 0, 8))))
  else body += mirror(dot(54.6, 32, 1.6))
  body += P(smooth(ellipsePts(60, 42, 4, 6.4, 0, 10)))
  const tail = damsel ? 3 : 3.8
  body += P(`M${60 - tail / 2} 48 L${60 - tail / 2 + 0.4} 106 Q60 110 ${60 + tail / 2 - 0.4} 106 L${60 + tail / 2} 48`)
  let seg = ''
  for (let y = 54; y < 106; y += 6) seg += `M${C.r1(60 - tail / 2)} ${y}h${tail}`
  body += H(seg)
  if (o.bodyDark) body += H(hatch([[58.2, 50], [58.6, 104], [61.4, 104], [61.8, 50]], 90, 1.2))
  return mirror(L) + body
}

// ———————————————— 蝉 ————————————————
function cicada(o = {}) {
  const w = [[56, 40], [40, 42], [22, 52], [14, 70], [20, 92], [34, 104], [50, 98], [57, 80]]
  const wp = sample(w, true, 6)
  let L = P(polyD(wp))
  let v = ''
  for (let i = 0; i < 6; i++) {
    const p = along(wp, 0.18 + i * 0.1)
    v += line([56, 44], p)
  }
  L += T(v) + T(smooth([[50, 60], [30, 64], [22, 80]], false))
  if (o.dark) L += H(hatch(clipHalf(wp, 0, -1, -86), 40, 1.8))
  const body = P(smooth(ellipsePts(60, 34, 13, 6.4, 0, 12))) + mirror(P(smooth(ellipsePts(48.6, 33, 3.6, 3.2, 0, 8)))) +
    P(smooth([[50, 39], [70, 39], [68, 54], [52, 54]])) + H('M55 44h10M54 48h12') +
    P(smooth(ellipsePts(60, 68, 8, 15, 0, 12))) + H('M53 62h14M52.4 67h15.2M53 72h14M54 77h12')
  return mirror(L) + body
}

// ———————————————— 螳螂（俯视）————————————————
function mantis() {
  let s = ''
  s += P('M60 20 L52 28 L60 32 L68 28 Z') + mirror(dot(53.6, 26.6, 1.4))
  s += P('M52 23 C44 14 36 10 28 8 M68 23 C76 14 84 10 92 8')
  s += P('M58 32 L58.6 58 L61.4 58 L62 32')
  // 捕捉足
  s += mirror(P('M57 36 L44 30 L40 40 L46 46') + T('M44 31l-1.6 -2M42.4 34l-2 -1.4M41.2 37.6l-2.2 -0.6'))
  s += P(smooth([[56, 58], [52, 70], [53, 96], [60, 108], [67, 96], [68, 70], [64, 58]]))
  s += T('M60 60 L60 104') + H(hatch(sample([[56, 60], [53, 72], [54, 94], [59, 104]], false, 3).concat([[60, 104], [60, 60]]), 50, 2))
  s += mirror(P('M57 60 L40 56 L32 66 M57 66 L42 76 L36 92'))
  return s
}

// ———————————————— 鸣虫（侧视）：蟋蟀 / 螽斯 ————————————————
function orthoptera(o) {
  const katy = o.kind === 'katydid'
  let s = ''
  // 身体
  s += P(smooth([[30, 62], [36, 54], [48, 52], [62, 54], [80, 56], [96, 60], [100, 66], [92, 70], [72, 70], [48, 70], [34, 70]]))
  s += P(smooth(ellipsePts(28, 62, 7, 8, 0, 10))) + dot(26, 60, 1.6)
  // 翅
  if (katy) s += P(smooth([[40, 54], [62, 46], [92, 48], [108, 58], [92, 62], [60, 60]])) + T(smooth([[44, 55], [70, 52], [104, 57]], false)) + H('M56 52l2 6M64 50l2 8M72 50l2 8M80 50l2 8M88 51l2 8M96 53l2 6')
  else s += P(smooth([[42, 54], [64, 50], [92, 54], [98, 62], [70, 60], [44, 58]])) + H(hatch(sample([[42, 54], [64, 50], [92, 54], [98, 62], [70, 60], [44, 58]], true, 4), 20, 2))
  // 触角
  s += P(katy ? 'M24 56 C30 30 60 14 104 10' : 'M24 56 C32 36 56 24 96 22') + P(katy ? 'M23 56 C26 34 48 18 86 6' : 'M23 57 C28 40 46 30 80 32')
  // 足
  s += P('M34 70 L30 84 L24 88 M44 70 L46 84 L40 90')
  s += P(smooth([[70, 66], [86, 50], [94, 46], [98, 52], [80, 70]])) + P('M96 50 L86 92 L80 96') + H('M88 84l-2 -1M89.6 76l-2 -1M91 68l-2 -1')
  s += P('M100 66 L110 72')
  return s
}

// ———————————————— 蜂（俯视）————————————————
function bee() {
  let s = ''
  const w1 = sample([[57, 44], [42, 34], [20, 30], [12, 36], [26, 44], [57, 49]], true, 5)
  const w2 = sample([[57, 50], [40, 50], [26, 56], [32, 62], [50, 58]], true, 5)
  s += mirror(P(polyD(w1)) + P(polyD(w2)) + T('M54 46 L30 36 M54 47 L24 40 M38 38 L34 44 M28 34 L26 40'))
  s += P(smooth(ellipsePts(60, 32, 6, 5, 0, 8))) + mirror(P(smooth(ellipsePts(55, 31, 2, 3.4, 0, 6))))
  s += P('M57 28 C54 20 50 16 46 15 M63 28 C66 20 70 16 74 15')
  s += P(smooth(ellipsePts(60, 46, 8, 8, 0, 10))) + H(hatch(C.ellipsePts(60, 46, 7, 7, 0, 16), 60, 1.6))
  s += P(smooth([[52, 54], [50, 66], [54, 82], [60, 88], [66, 82], [70, 66], [68, 54]]))
  s += H(hatch(clipHalf(clipHalf(sample([[52, 54], [50, 66], [54, 82], [60, 88], [66, 82], [70, 66], [68, 54]], true, 4), 0, -1, -60), 0, 1, 65), 0, 1.3) +
    hatch(clipHalf(clipHalf(sample([[52, 54], [50, 66], [54, 82], [60, 88], [66, 82], [70, 66], [68, 54]], true, 4), 0, -1, -71), 0, 1, 76), 0, 1.3))
  s += mirror(P('M54 52 L44 60 L40 72 M55 56 L46 70 L44 84'))
  return s
}

module.exports = { lepidoptera, beetle, odonata, cicada, mantis, orthoptera, bee }
