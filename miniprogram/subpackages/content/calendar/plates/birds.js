/**
 * 鸟版：侧视剪影由十几个关键点平滑而成（身体椭圆 + 颈 + 头 + 尾），再叠翅、喙、足与羽纹排线。
 * 面朝左。o 见 bird() 注释；鸮另有正面版 owl()。
 */
const C = require('./core')
const { smooth, sample, clipHalf, hatch, P, T, H, dot, ring, mirror, ellipsePts, polyD } = C

const rad = (d) => (d * Math.PI) / 180
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k]
const mid = (a, b, k = 0.5) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]
const dir = (deg) => [Math.cos(rad(deg)), Math.sin(rad(deg))]

/**
 * o = {
 *   cx, cy, bl 体长, bh 体高, tilt 身体倾角（正 = 尾低）,
 *   nl 颈长, na 颈角（自水平向上）, hr 头半径,
 *   beak: { k:'cone'|'thin'|'dagger'|'curve'|'hook'|'spoon'|'duck'|'goose'|'chicken'|'pigeon', l },
 *   tail: { k:'short'|'long'|'fork'|'fan'|'streamer'|'bustle'|'arch'|'stiff'|'none', l, a 角, w 宽 },
 *   legs: { l, k:'stand'|'perch'|'swim'|'cling'|'none', x 偏移 },
 *   crest:'tuft'|'fan'|'plume'|'shaggy'|'comb'|'sail'|'shield'|'ruff',
 *   marks: [...] 羽纹
 * }
 */
function bird(o) {
  const c = [o.cx || 62, o.cy || 58]
  const rx = (o.bl || 40) / 2, ry = (o.bh || 22) / 2
  const t = rad(o.tilt || 0)
  const E = (a, k = 1) => {
    const x = Math.cos(rad(a)) * rx * k, y = Math.sin(rad(a)) * ry * k
    return [c[0] + x * Math.cos(t) - y * Math.sin(t), c[1] + x * Math.sin(t) + y * Math.cos(t)]
  }
  const hr = o.hr || 6
  const na = o.na == null ? 60 : o.na
  const nb = mid(E(200), E(238))
  const H0 = add(nb, [-Math.cos(rad(na)), -Math.sin(rad(na))], o.nl || 8)
  const hp = (dx, dy) => [H0[0] + dx * hr, H0[1] + dy * hr]
  // 尾
  const tl = (o.tail && o.tail.l) || 12
  const ta = (o.tail && o.tail.a != null ? o.tail.a : 18) + (o.tilt || 0)
  const tw = (o.tail && o.tail.w) || 4
  const tk = (o.tail && o.tail.k) || 'short'
  const rump = E(345), vent = E(22)
  const tailBase = mid(rump, vent)
  const tip = add(tailBase, dir(ta), tl)
  const nrm = dir(ta - 90)
  const tipTop = add(tip, nrm, tw / 2), tipBot = add(tip, nrm, -tw / 2)
  // 颈中点（长颈弯一点）
  const sway = o.sway || 0
  const nFront = add(mid(hp(-0.4, 0.8), E(200)), [sway, 0])
  const nBack = add(mid(hp(0.9, 0.2), E(238)), [sway, 0])

  const pts = [hp(-0.95, -0.25), hp(-0.6, -0.85), hp(0.15, -1.02), hp(0.9, -0.45), hp(1, 0.25)]
  if ((o.nl || 8) > 10) pts.push(nBack)
  pts.push(E(242), E(270), E(305), rump)
  const tailPts = []
  if (tk !== 'none' && tk !== 'streamer' && tk !== 'long' && tk !== 'bustle') {
    tailPts.push(add(rump, dir(ta), tl * 0.5), tipTop)
    if (tk === 'fork') tailPts.push(add(tip, dir(ta), -tl * 0.28))
    if (tk === 'fan') tailPts.push(add(tip, dir(ta), 1.4))
    tailPts.push(tipBot, add(vent, dir(ta), tl * 0.35))
  }
  pts.push(...tailPts, vent, E(65), E(100), E(140), E(180))
  if ((o.nl || 8) > 10) pts.push(nFront)
  pts.push(hp(0.2, 0.95), hp(-0.6, 0.62))
  const sil = sample(pts, true, 6)
  let s = ''
  // 长尾 / 飘带尾：单独一片
  if (tk === 'long' || tk === 'streamer') {
    const a0 = add(rump, dir(ta - 90), 1.2), b0 = add(vent, dir(ta + 90), 0)
    const tp = sample([a0, add(mid(a0, tip), nrm, tw * 0.55), add(tip, nrm, tw * 0.3), add(tip, dir(ta), 1.5), add(tip, nrm, -tw * 0.3), add(mid(b0, tip), nrm, -tw * 0.55), b0], false, 5)
    s += P(polyD(tp))
    if (o.tail.bars) {
      let b = ''
      for (let i = 1; i < o.tail.bars; i++) {
        const q = add(rump, dir(ta), (tl * i) / o.tail.bars)
        const ww = tw * (0.55 - (0.25 * i) / o.tail.bars)
        b += `M${C.r1(q[0] + nrm[0] * ww)} ${C.r1(q[1] + nrm[1] * ww)}L${C.r1(q[0] - nrm[0] * ww)} ${C.r1(q[1] - nrm[1] * ww)}`
      }
      s += T(b)
    } else s += T(`M${C.r1(tailBase[0])} ${C.r1(tailBase[1])}L${C.r1(tip[0])} ${C.r1(tip[1])}`)
    if (tk === 'streamer') {
      const st = o.tail.st || 26
      const sa = ta + (o.tail.sa || 4)
      const s1 = add(tip, dir(sa), st)
      s += P(smooth([tip, add(mid(tip, s1), nrm, 2), s1], false)) + P(smooth([tip, add(mid(tip, s1), nrm, -1), add(s1, nrm, -3)], false))
    }
    if (o.tail.dark) s += H(hatch(tp, ta + 60, 1.7))
  }
  if (tk === 'bustle') {
    const bp = sample([E(300), add(E(330), [6, -2]), add(E(355), [10, 4]), add(E(15), [6, 8]), add(E(10), [-2, 2])], false, 5)
    s += P(smooth([E(300), add(E(330), [6, -2]), add(E(355), [10, 4]), add(E(15), [6, 8]), add(E(30), [0, 4])], false))
    s += T(smooth([E(320), add(E(345), [7, 3]), add(E(10), [4, 7])], false))
    if (o.tail.dark) s += H(hatch(bp.concat([E(20)]), 70, 1.5))
  }
  if (tk === 'arch') {
    const a = E(330)
    s += P(smooth([E(300), add(a, [10, -14]), add(a, [24, -6]), add(a, [28, 14]), add(a, [20, 6]), add(a, [12, -2]), add(a, [6, 2]), E(10)], false))
    s += T(smooth([add(a, [4, -6]), add(a, [16, -10]), add(a, [24, 4])], false) + smooth([add(a, [2, -2]), add(a, [12, -4]), add(a, [18, 8])], false))
  }
  if (tk === 'stiff') s += T(`M${C.r1(tipTop[0])} ${C.r1(tipTop[1])}L${C.r1(tailBase[0])} ${C.r1(tailBase[1])}`)
  // 足（画在身体下面）
  const lg = o.legs || { k: 'stand', l: 14 }
  const ll = lg.l || 14
  const legTop1 = E(lg.a1 || 75), legTop2 = E(lg.a2 || 95)
  if (lg.k === 'stand' || lg.k === 'wade') {
    ;[legTop1, legTop2].forEach((p, i) => {
      const foot = [p[0] + (i ? 2 : -2) + (lg.x || 0), p[1] + ll]
      const knee = [mid(p, foot)[0] + (lg.bend || 1.6), mid(p, foot)[1]]
      s += P(`M${C.r1(p[0])} ${C.r1(p[1] - 2)}L${C.r1(knee[0])} ${C.r1(knee[1])}L${C.r1(foot[0])} ${C.r1(foot[1])}`)
      s += P(`M${C.r1(foot[0])} ${C.r1(foot[1])}l-${lg.toe || 5} 0.6M${C.r1(foot[0])} ${C.r1(foot[1])}l-${(lg.toe || 5) * 0.6} 1.4M${C.r1(foot[0])} ${C.r1(foot[1])}l2.6 0.4`)
    })
    if (lg.ground !== false) {
      const gy = legTop1[1] + ll + 1.6
      s += T(`M${C.r1(legTop1[0] - 22)} ${C.r1(gy)}h44`) + H(`M${C.r1(legTop1[0] - 16)} ${C.r1(gy + 2.4)}h10M${C.r1(legTop1[0] + 6)} ${C.r1(gy + 2.4)}h12`)
    }
  }
  if (lg.k === 'perch') {
    const p = E(lg.a1 || 85)
    const by = p[1] + (lg.l || 5)
    s += P(`M${C.r1(p[0] - 1)} ${C.r1(p[1] - 2)}L${C.r1(p[0] - 2)} ${C.r1(by)}M${C.r1(p[0] + 3)} ${C.r1(p[1] - 2)}L${C.r1(p[0] + 2)} ${C.r1(by)}`)
    s += branch(p[0], by, lg.bw || 70)
  }
  if (lg.k === 'swim') {
    const wy = E(90)[1] - (lg.sink || 3)
    s += waves(c[0], wy, rx * 2.6)
  }
  if (lg.k === 'cling') s += trunk(lg.x || 92, c[1] - 34, c[1] + 38)
  // 剪影
  const silD = polyD(sil)
  s += `<path d="${silD}" fill="#FBF7EE"/>`
  // 翅
  const wk = o.wing || {}
  const wtip = add(E(335 + (wk.da || 0)), dir(ta - 4), wk.ext || 6)
  const wingPts = [E(222, 0.82), E(250, 0.95), E(290, 0.98), wtip, add(E(15, 0.7), [0, -1]), E(120, 0.55), E(170, 0.6)]
  const wp = sample(wingPts, true, 6)
  s += P(polyD(wp))
  let feathers = ''
  for (let i = 0; i < 5; i++) {
    const a = add(E(300 - i * 4, 0.92 - i * 0.05), [0, i * 1.8])
    feathers += `M${C.r1(a[0])} ${C.r1(a[1])}L${C.r1(wtip[0] - i * 2.2)} ${C.r1(wtip[1] + i * 0.9)}`
  }
  s += T(feathers)
  // 覆羽鳞纹
  let cov = ''
  for (let i = 0; i < 4; i++) {
    const p = E(210 + i * 22, 0.62)
    cov += `M${C.r1(p[0] - 2.4)} ${C.r1(p[1])}q2.4 2.6 4.8 0`
  }
  s += H(cov)
  // 冠羽 / 饰物
  s += crest(o.crest, hp, hr, E)
  // 喙
  s += beak(o.beak || { k: 'cone' }, hp, hr)
  // 眼
  s += dot(hp(-0.3, -0.15)[0], hp(-0.3, -0.15)[1], Math.max(0.9, hr * 0.16))
  if (o.eyering) s += ring(hp(-0.3, -0.15)[0], hp(-0.3, -0.15)[1], hr * 0.3, 0.6)
  // 羽纹
  ;(o.marks || []).forEach((m) => { s += mark(m, { sil, wp, hp, hr, E, H0, c, rx, ry, wtip }) })
  return s
}

function branch(x, y, w) {
  const a = [x - w * 0.45, y + 1.4], b = [x + w * 0.55, y - 1]
  return P(smooth([a, [x, y + 0.6], b], false)) + P(smooth([[a[0], a[1] + 3.6], [x, y + 4], [b[0], b[1] + 3]], false)) +
    T(`M${C.r1(x + w * 0.2)} ${C.r1(y)}l6 -7l3 -1M${C.r1(x - w * 0.25)} ${C.r1(y + 1)}l-5 -5`) + H(`M${C.r1(x - 14)} ${C.r1(y + 2)}h6M${C.r1(x + 8)} ${C.r1(y + 2)}h8`)
}

function trunk(x, y0 = 22, y1 = 96) {
  return P(`M${x} ${y0} C${x - 2} ${y0 + 20} ${x + 2} ${y1 - 20} ${x} ${y1} M${x + 10} ${y0} C${x + 8} ${y0 + 20} ${x + 12} ${y1 - 20} ${x + 10} ${y1}`) +
    H(`M${x + 2} ${y0 + 8}l3 6M${x + 5} ${y0 + 26}l2 7M${x + 2} ${y0 + 46}l4 6M${x + 6} ${y0 + 62}l2 6`) + T(`M${x + 10} ${y0 + 30}l8 -10M${x + 14} ${y0 + 25}l4 1`)
}

function waves(cx, y, w) {
  let d = ''
  for (let x = cx - w / 2; x < cx + w / 2; x += 6) d += `M${C.r1(x)} ${C.r1(y)}q1.5 -1.4 3 0t3 0`
  return P(d, 'stroke-width="0.8"') + H(`M${C.r1(cx - w * 0.3)} ${C.r1(y + 3.4)}h${C.r1(w * 0.25)}M${C.r1(cx + w * 0.05)} ${C.r1(y + 3.4)}h${C.r1(w * 0.2)}M${C.r1(cx - w * 0.12)} ${C.r1(y + 6.4)}h${C.r1(w * 0.22)}`)
}

function beak(b, hp, hr) {
  const top = hp(-0.95, -0.25), bot = hp(-0.75, 0.55)
  const l = b.l || hr
  const m = mid(top, bot)
  const tipAt = (dy = 0) => [m[0] - l, m[1] + dy]
  switch (b.k) {
    case 'cone': return P(polyD([top, tipAt(0.4), bot])) + T(`M${C.r1(m[0])} ${C.r1(m[1])}L${C.r1(m[0] - l * 0.85)} ${C.r1(m[1] + 0.3)}`)
    case 'thin': return P(polyD([top, tipAt(0.6), bot]))
    case 'dagger': return P(smooth([top, tipAt(0.8), bot], false)) + T(`M${C.r1(m[0])} ${C.r1(m[1] + 0.2)}L${C.r1(m[0] - l * 0.9)} ${C.r1(m[1] + 0.7)}`)
    case 'curve': return P(smooth([top, [m[0] - l * 0.5, m[1] - 0.4], [m[0] - l, m[1] + l * 0.35], [m[0] - l * 0.5, m[1] + 1.8], bot]))
    case 'hook': return P(smooth([top, [m[0] - l * 0.7, m[1] - 1.4], [m[0] - l, m[1] + 1.6], [m[0] - l * 0.75, m[1] + 1.2], bot])) + T(`M${C.r1(top[0] + 0.6)} ${C.r1(top[1])}q1.4 1.6 0 3.4`)
    case 'spoon': return P(smooth([top, [m[0] - l * 0.75, m[1] - 0.2], [m[0] - l - 2, m[1] - 1.4], [m[0] - l - 2.8, m[1] + 1.8], [m[0] - l * 0.75, m[1] + 1.4], bot]))
    case 'duck': return P(smooth([top, [m[0] - l * 0.6, m[1] - 0.6], [m[0] - l, m[1] + 0.6], [m[0] - l * 0.6, m[1] + 2], bot])) + dot(m[0] - l + 1.2, m[1] + 0.4, 0.7)
    case 'goose': return P(smooth([top, [m[0] - l * 0.6, m[1] - 0.2], [m[0] - l, m[1] + 0.8], [m[0] - l * 0.5, m[1] + 2.2], bot])) + T(`M${C.r1(m[0])} ${C.r1(m[1] + 0.6)}L${C.r1(m[0] - l * 0.9)} ${C.r1(m[1] + 1)}`)
    case 'chicken': return P(polyD([top, [m[0] - l, m[1] + 0.8], bot]))
    case 'pigeon': return P(polyD([top, [m[0] - l, m[1] + 0.6], bot])) + dot(top[0] - 0.4, top[1] + 0.6, 0.6)
    default: return P(polyD([top, tipAt(0.4), bot]))
  }
}

function crest(k, hp, hr, E) {
  if (!k) return ''
  const ks = Array.isArray(k) ? k : [k]
  let s = ''
  ks.forEach((kk) => {
    if (kk === 'tuft') s += P(smooth([hp(0.2, -0.95), hp(0.9, -1.7), hp(1.4, -1.6), hp(0.95, -0.6)], false))
    if (kk === 'fan') {
      let d = ''
      for (let i = 0; i < 7; i++) {
        const a = -150 + i * 22
        const p0 = hp(0.1 + i * 0.12, -0.9)
        const p1 = [p0[0] + Math.cos(rad(a)) * hr * 1.5, p0[1] + Math.sin(rad(a)) * hr * 1.5]
        d += `M${C.r1(p0[0])} ${C.r1(p0[1])}L${C.r1(p1[0])} ${C.r1(p1[1])}`
        s += dot(p1[0], p1[1], 0.9)
      }
      s += P(d)
    }
    if (kk === 'plume') s += P(smooth([hp(0.8, -0.5), hp(2.2, -0.2), hp(3.6, 0.6)], false)) + P(smooth([hp(0.9, -0.3), hp(2.2, 0.3), hp(3.2, 1.2)], false))
    if (kk === 'shaggy') s += P(`M${C.r1(hp(0.6, -0.8)[0])} ${C.r1(hp(0.6, -0.8)[1])}l4 -3l-1 3l4 -1l-2 3l4 0l-3 2`)
    if (kk === 'comb') s += P(smooth([hp(-0.7, -0.8), hp(-0.6, -1.5), hp(-0.2, -1.2), hp(0.1, -1.8), hp(0.4, -1.2), hp(0.8, -1.6), hp(0.9, -0.7)], false)) + P(smooth([hp(-0.5, 0.7), hp(-0.4, 1.6), hp(0.1, 1.3), hp(0.2, 0.8)], false))
    if (kk === 'shield') s += P(smooth([hp(-0.95, -0.25), hp(-0.7, -1.1), hp(-0.2, -0.8)], false))
    if (kk === 'sail') {
      const b = E(250, 0.7)
      s += P(smooth([b, [b[0] + 2, b[1] - 12], [b[0] + 9, b[1] - 9], [b[0] + 8, b[1] + 1]], false)) + H(`M${C.r1(b[0] + 3)} ${C.r1(b[1] - 8)}l3 7M${C.r1(b[0] + 6)} ${C.r1(b[1] - 8)}l1 6`)
    }
    if (kk === 'ruff') {
      const b = E(225, 0.95)
      s += P(smooth([[b[0] - 6, b[1] + 2], [b[0] - 2, b[1] - 4], [b[0] + 6, b[1] - 5], [b[0] + 9, b[1] + 1]], false)) + H(`M${C.r1(b[0] - 3)} ${C.r1(b[1] - 1)}l1.4 2.4M${C.r1(b[0] + 1)} ${C.r1(b[1] - 3)}l1 3M${C.r1(b[0] + 5)} ${C.r1(b[1] - 3)}l0.6 3`)
    }
    if (kk === 'mane') s += P(smooth([hp(0.9, -0.2), hp(1.8, 0.6), hp(2.2, 1.8), hp(1.4, 2.4)], false)) + H(`M${C.r1(hp(1.2, 0.4)[0])} ${C.r1(hp(1.2, 0.4)[1])}l2 2.4M${C.r1(hp(1.4, 1.2)[0])} ${C.r1(hp(1.4, 1.2)[1])}l2 2`)
  })
  return s
}

/** 羽纹：head 头部排线 / neck 颈 / back 背 / wing 翅 / belly 腹 / mask 贯眼纹 / brow 眉纹 / cheek 颊斑 / collar 颈环 / spots 点斑 / bars 横斑 / primaries 飞羽 */
function mark(m, g) {
  const k = typeof m === 'string' ? m : m.k
  const gap = (m && m.gap) || 1.6
  const { sil, wp, hp, hr, E, c } = g
  if (k === 'head') return H(hatch(clipHalf(sil, 1, 0, hp(1.05, 0)[0]), 45, gap))
  if (k === 'cap') return H(hatch(clipHalf(clipHalf(sil, 1, 0, hp(1, 0)[0]), 0, 1, hp(0, -0.25)[1]), 40, gap))
  if (k === 'neck') {
    const a = E(205)[1] + 2
    let r = clipHalf(sil, 0, -1, -hp(0, 0.6)[1])
    r = clipHalf(r, 0, 1, a)
    r = clipHalf(r, 1, 0, E(250)[0] + 2)
    return H(hatch(r, 50, gap))
  }
  if (k === 'throat') {
    let r = clipHalf(sil, 0, -1, -hp(0, 0.5)[1])
    r = clipHalf(r, 0, 1, E(200)[1])
    r = clipHalf(r, 1, 0, hp(0.5, 0)[0])
    return H(hatch(r, 40, gap))
  }
  if (k === 'back') return H(hatch(clipHalf(sil, 0, 1, c[1] - 2), 30, gap))
  if (k === 'wing') return H(hatch(wp, 35, gap))
  if (k === 'primaries') return H(hatch(clipHalf(wp, -1, 0, -(E(300)[0])), 35, gap))
  if (k === 'belly') return H(hatch(clipHalf(sil, 0, -1, -(c[1] + 3)), -30, gap))
  if (k === 'breast') return H(hatch(clipHalf(clipHalf(sil, 1, 0, c[0] - 4), 0, -1, -(c[1] - 4)), -40, gap))
  if (k === 'all') return H(hatch(sil, 40, gap))
  if (k === 'mask') {
    const a = hp(-0.9, -0.2), b = hp(1, 0.1)
    return P(`M${C.r1(a[0])} ${C.r1(a[1])}L${C.r1(b[0])} ${C.r1(b[1])}`, 'stroke-width="2"')
  }
  if (k === 'brow') {
    const a = hp(-0.7, -0.55), b = hp(1.1, -0.3)
    return P(smooth([a, hp(0.2, -0.65), b], false), 'stroke-width="0.8"')
  }
  if (k === 'cheek') return dot(hp(0.4, 0.3)[0], hp(0.4, 0.3)[1], hr * 0.28)
  if (k === 'collar') {
    const a = mid(hp(1, 0.4), E(238)), b = mid(hp(0.1, 0.9), E(200))
    return P(smooth([a, mid(a, b, 0.5), b], false), 'stroke-width="1.6"')
  }
  if (k === 'nspots') {
    let s = ''
    const a = mid(hp(1, 0.3), E(238), 0.5)
    for (let i = 0; i < 6; i++) s += dot(a[0] - 1 + (i % 3) * 1.8, a[1] + Math.floor(i / 3) * 1.8, 0.6)
    return s
  }
  if (k === 'spots') {
    let s = ''
    const r = C.rng(m.seed || 'spots')
    for (let i = 0; i < (m.n || 14); i++) {
      const a = 60 + r() * 120, k2 = 0.3 + r() * 0.6
      const p = E(a, k2)
      s += dot(p[0], p[1], m.r || 0.8)
    }
    return s
  }
  if (k === 'wspots') {
    let s = ''
    const r = C.rng(m.seed || 'w')
    for (let i = 0; i < (m.n || 8); i++) {
      const a = 230 + r() * 90, k2 = 0.35 + r() * 0.45
      const p = E(a, k2)
      s += ring(p[0], p[1], m.r || 0.9, 0.6)
    }
    return s
  }
  if (k === 'bars') {
    let d = ''
    for (let i = 0; i < (m.n || 6); i++) {
      const p = E(60 + i * 16, 0.7)
      d += `M${C.r1(p[0] - 2)} ${C.r1(p[1])}q2 -1 4 0`
    }
    return H(d)
  }
  if (k === 'wingbar') {
    const a = E(250, 0.7), b = E(320, 0.65)
    return P(`M${C.r1(a[0])} ${C.r1(a[1] + 3)}L${C.r1(b[0])} ${C.r1(b[1] + 3)}`, 'stroke-width="1.4"')
  }
  if (k === 'flank') {
    const a = E(160, 0.5), b = E(30, 0.65)
    return P(`M${C.r1(a[0])} ${C.r1(a[1])}L${C.r1(b[0])} ${C.r1(b[1])}`, 'stroke-width="1.4"')
  }
  if (k === 'scales') {
    let d = ''
    for (let i = 0; i < 10; i++) {
      const p = E(40 + (i % 5) * 22, 0.5 + Math.floor(i / 5) * 0.2)
      d += `M${C.r1(p[0] - 1.6)} ${C.r1(p[1])}q1.6 1.8 3.2 0`
    }
    return H(d)
  }
  if (k === 'patch') {
    const p = m.at === 'nape' ? hp(1, -0.2) : m.at === 'face' ? hp(-0.4, 0.1) : hp(0, -0.9)
    return dot(p[0], p[1], m.r || hr * 0.35)
  }
  if (k === 'facering') return ring(hp(-0.25, 0)[0], hp(-0.25, 0)[1], hr * 0.55, 0.6)
  if (k === 'cheekwhite') return T(smooth([hp(-0.6, 0.2), hp(0.2, 0.55), hp(0.9, 0.2)], false))
  return ''
}

/** 鸮：正面立在枝上 */
function owl(o = {}) {
  let s = ''
  const tufts = o.tufts || 1
  s += branch(60, 100, 90)
  const body = sample([[60, 46], [44, 52], [40, 72], [46, 92], [60, 98], [74, 92], [80, 72], [76, 52]], true, 6)
  s += `<path d="${polyD(body)}" fill="#FBF7EE"/>`
  s += P(polyD(body))
  const head = sample([[60, 22], [46, 24], [40, 36], [46, 48], [60, 52], [74, 48], [80, 36], [74, 24]], true, 6)
  s += `<path d="${polyD(head)}" fill="#FBF7EE"/>` + P(polyD(head))
  s += mirror(P(smooth([[46, 25], [42, 16 - tufts * 3], [48, 12 - tufts * 4], [52, 23]], false)))
  s += mirror(ring(51.5, 36, 6, 0.7) + ring(51.5, 36, 3.2) + dot(51.5, 36, 1.8))
  s += P('M58.4 40 L60 45 L61.6 40 Z')
  s += mirror(T('M44 30 q4 -4 10 -2') + H('M43 38 l3 1M43 42 l3 0M45 45 l3 -1'))
  // 胸前纵纹 / 横斑
  let d = ''
  if (o.bars) for (let y = 58; y < 94; y += 4) d += `M${50 - (y > 80 ? 2 : 0)} ${y}q10 3 20 0`
  else for (let i = 0; i < 12; i++) {
    const x = 48 + (i % 4) * 8, y = 58 + Math.floor(i / 4) * 12
    d += `M${x} ${y}l0.6 6`
  }
  s += T(d)
  s += mirror(P(smooth([[46, 54], [40, 70], [44, 90], [52, 96]], false)) + H('M42 66l4 4M42 72l4 4M43 78l4 4M45 84l4 4'))
  s += P('M54 98 L52 104 M58 98 L58 104 M62 98 L62 104 M66 98 L68 104')
  return s
}

module.exports = { bird, owl, branch, waves, trunk }
