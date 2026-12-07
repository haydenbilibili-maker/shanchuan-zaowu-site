/**
 * 兽版：四足侧视（面朝左）由体 / 颈 / 头关键点平滑而成，足、尾、耳、角另画；松鼠 / 猴 / 蝠 / 豚 / 猬 / 鼠兔 / 鼯鼠为专版。
 */
const C = require('./core')
const { smooth, sample, clipHalf, hatch, P, T, H, dot, ring, mirror, ellipsePts, polyD } = C

const rad = (d) => (d * Math.PI) / 180
const PAPER = 'fill="#FBF7EE"'

function ground(x, y, w) {
  return T(`M${C.r1(x - w / 2)} ${C.r1(y)}h${w}`) + H(`M${C.r1(x - w * 0.35)} ${C.r1(y + 2.6)}h${C.r1(w * 0.22)}M${C.r1(x + w * 0.05)} ${C.r1(y + 2.6)}h${C.r1(w * 0.28)}`)
}

let LEGS = []
function leg(x, top, len, w, o = {}) {
  const bend = o.bend || 0
  const b = top + len
  const knee = top + len * 0.55
  const pts = [[x - w / 2, top], [x - w * 0.42 + bend, knee], [x - w * 0.32, b - 2], [x - w * 0.45 - (o.paw ? 1.6 : 0), b], [x + w * 0.4, b], [x + w * 0.3, b - 2], [x + w * 0.34 + bend, knee], [x + w / 2, top]]
  LEGS.push({ poly: sample(pts, true, 4, 0.3), top })
  return `<path d="${smooth(pts, true, 0.3)}" ${PAPER}/>` + (o.hoof ? T(`M${C.r1(x - w * 0.4)} ${C.r1(b - 2.6)}h${C.r1(w * 0.8)}`) : '')
}

/**
 * o = { cx, cy, bl, bh, hump, ll, lw, nl, na, hl, hh, ear, tail:{k,l,a,w}, horns, marks, paw, hoof }
 */
function quad(o) {
  const cx = o.cx || 64, cy = o.cy || 60
  const bl = o.bl || 50, bh = o.bh || 22
  const x0 = cx - bl / 2, x1 = cx + bl / 2
  const top = cy - bh / 2, bot = cy + bh / 2
  const ll = o.ll || 22, lw = o.lw || 6
  const nl = o.nl || 10, na = o.na == null ? 40 : o.na
  const hl = o.hl || 16, hh = o.hh || 12
  const hb = [x0 - nl * Math.cos(rad(na)) + 4, top - nl * Math.sin(rad(na)) + hh * 0.3]
  const hump = o.hump || 0
  const pts = [
    [hb[0] - hl, hb[1] - hh * 0.12],
    [hb[0] - hl * (o.snout || 0.55), hb[1] - hh * 0.5],
    [hb[0] - 1, hb[1] - hh * 0.62],
    [hb[0] + 3, hb[1] - hh * 0.45],
    [x0 + bl * 0.16, top - hump],
    [x0 + bl * 0.4, top - hump * 0.4],
    [cx + bl * 0.1, top + 0.6],
    [x1 - bl * 0.12, top + (o.rumpDrop || 0)],
    [x1, cy - bh * 0.05],
    [x1 - 1.6, cy + bh * 0.32],
    [x1 - bl * 0.2, bot - 0.6],
    [cx, bot + (o.belly || 1)],
    [x0 + bl * 0.16, bot - 0.4],
    [x0 + 0.5, cy + bh * 0.1],
    [x0 - 1, top + bh * 0.2],
    [hb[0] - 1, hb[1] + hh * 0.5],
    [hb[0] - hl * 0.55, hb[1] + hh * 0.42],
    [hb[0] - hl + 0.6, hb[1] + hh * 0.18]
  ]
  const sil = sample(pts, true, 6)
  let s = ''
  LEGS = []
  // 远侧足
  const fl = x0 + bl * 0.2, hlx = x1 - bl * 0.2
  s += leg(fl + 5, cy, ll + bh * 0.3, lw * 0.9, o) + leg(hlx + 4, cy - 2, ll + bh * 0.3 + 2, lw * 1.05, Object.assign({}, o, { bend: 2 }))
  // 尾（身体之下）
  s += tail(o.tail, [x1 - 1, cy - bh * 0.18])
  // 剪影
  s += `<path d="${polyD(sil)}" ${PAPER}/>`
  // 近侧足
  s += leg(fl, cy + 2, ll + bh * 0.3 - 2, lw, o) + leg(hlx - 2, cy, ll + bh * 0.3, lw * 1.1, Object.assign({}, o, { bend: 2.4 }))
  s += T(`M${C.r1(hlx - 2 - lw * 0.55)} ${C.r1(cy + 2)}C${C.r1(hlx - 6)} ${C.r1(cy - 8)} ${C.r1(hlx + 8)} ${C.r1(top + 2)} ${C.r1(x1 - 2)} ${C.r1(cy - 2)}`)
  // 耳
  s += ear(o.ear, [hb[0] + 1, hb[1] - hh * 0.55], hh)
  // 角
  s += horns(o.horns, [hb[0] - 2, hb[1] - hh * 0.6], hh)
  // 眼鼻口
  const eye = [hb[0] - hl * 0.42, hb[1] - hh * 0.2]
  s += dot(eye[0], eye[1], Math.max(0.9, hh * 0.08)) + dot(hb[0] - hl + 1.2, hb[1] - hh * 0.04, 1)
  s += T(`M${C.r1(hb[0] - hl + 1)} ${C.r1(hb[1] + hh * 0.2)}q${C.r1(hl * 0.2)} 1.4 ${C.r1(hl * 0.36)} 0.4`)
  s += ground(cx - 2, cy + ll + bh * 0.3 + 1.8, bl + 30)
  ;(o.marks || []).forEach((m) => { s += mark(m, { sil, cx, cy, bl, bh, x0, x1, top, bot, hb, hl, hh, eye, ll }) })
  return s
}

function tail(t, a) {
  if (!t) return ''
  const l = t.l || 16, ang = rad(t.a == null ? 60 : t.a), w = t.w || 3
  const b = [a[0] + Math.cos(ang) * l, a[1] + Math.sin(ang) * l]
  const n = [-Math.sin(ang), Math.cos(ang)]
  const mid = [(a[0] + b[0]) / 2 + n[0] * (t.curl || 0), (a[1] + b[1]) / 2 + n[1] * (t.curl || 0)]
  if (t.k === 'thin') return P(smooth([a, mid, b], false))
  const fat = t.k === 'bushy' ? w * 1.7 : t.k === 'ringed' ? w * 1.3 : w
  const tp = sample([[a[0] + n[0] * w * 0.6, a[1] + n[1] * w * 0.6], [mid[0] + n[0] * fat, mid[1] + n[1] * fat], [b[0] + n[0] * fat * 0.5, b[1] + n[1] * fat * 0.5], [b[0] + Math.cos(ang) * 2, b[1] + Math.sin(ang) * 2], [b[0] - n[0] * fat * 0.5, b[1] - n[1] * fat * 0.5], [mid[0] - n[0] * fat, mid[1] - n[1] * fat], [a[0] - n[0] * w * 0.6, a[1] - n[1] * w * 0.6]], false, 5)
  let s = `<path d="${polyD(tp)}" ${PAPER}/>`
  if (t.k === 'ringed' || t.rings) {
    let d = ''
    const rn = t.rings || 6
    for (let i = 1; i < rn; i++) {
      const u = i / rn
      const p = [a[0] + (b[0] - a[0]) * u + n[0] * (t.curl || 0) * Math.sin(u * Math.PI), a[1] + (b[1] - a[1]) * u + n[1] * (t.curl || 0) * Math.sin(u * Math.PI)]
      const ww = fat * (0.9 - 0.3 * Math.abs(u - 0.5))
      d += `M${C.r1(p[0] + n[0] * ww)} ${C.r1(p[1] + n[1] * ww)}L${C.r1(p[0] - n[0] * ww)} ${C.r1(p[1] - n[1] * ww)}`
    }
    s += P(d, 'stroke-width="1.6"')
  }
  if (t.k === 'bushy') s += H(hatch(tp, (t.a || 60) + 70, 2.2))
  if (t.tip) s += H(hatch(clipHalf(tp, -Math.cos(ang), -Math.sin(ang), -(Math.cos(ang) * (a[0] + (b[0] - a[0]) * 0.72) + Math.sin(ang) * (a[1] + (b[1] - a[1]) * 0.72))), (t.a || 60) + 60, 1.2))
  return s
}

function ear(k, p, hh) {
  const [x, y] = p
  const e = {
    point: [[x - 3, y + 2], [x - 1, y - hh * 0.6], [x + 3, y + 1]],
    tall: [[x - 3, y + 2], [x - 1, y - hh * 0.9], [x + 3, y + 1]],
    round: [[x - 3, y + 1.6], [x - 3.4, y - hh * 0.3], [x + 1, y - hh * 0.35], [x + 3, y + 1]],
    small: [[x - 2, y + 1], [x - 1, y - hh * 0.22], [x + 2, y + 1]],
    long: [[x - 2, y + 2], [x + 2, y - hh * 0.55], [x + 9, y - hh * 0.5], [x + 4, y + 2]],
    tuft: [[x - 3, y + 2], [x - 1, y - hh * 0.6], [x + 3, y + 1]]
  }[k || 'point']
  let s = `<path d="${smooth(e, k === 'round' || k === 'long')}" ${PAPER}/>`
  if (k === 'tuft') s += P(`M${C.r1(x - 1)} ${C.r1(y - hh * 0.6)}l-0.6 -5`)
  if (k === 'round') s += dot(x - 1, y - hh * 0.12, hh * 0.12)
  return s
}

function horns(k, p, hh) {
  if (!k) return ''
  const [x, y] = p
  if (k === 'antler' || k === 'antler3' || k === 'milu') {
    const back = k === 'milu'
    const main = back ? [[x, y], [x + 4, y - 8], [x + 12, y - 16], [x + 20, y - 20]] : [[x, y], [x + 2, y - 10], [x + 8, y - 22], [x + 16, y - 30]]
    let s = P(smooth(main, false)) + P(smooth(main.map(([a, b]) => [a - 3, b + 1]), false))
    const tines = k === 'antler3'
      ? [[x + 2, y - 8, -4, -5], [x + 6, y - 18, -3, -7]]
      : back
        ? [[x + 4, y - 8, -2, -10], [x + 10, y - 14, 0, -10], [x + 16, y - 18, 3, -8]]
        : [[x + 1.4, y - 6, -6, -4], [x + 3.6, y - 14, -6, -6], [x + 8, y - 22, -4, -8], [x + 12, y - 26, 0, -8]]
    tines.forEach(([a, b, dx, dy]) => { s += P(`M${a} ${b}q${dx * 0.4} ${dy * 0.6} ${dx} ${dy}`) })
    return s
  }
  if (k === 'curve') return P(smooth([[x, y], [x + 4, y - 7], [x + 12, y - 8], [x + 16, y - 2]], false)) + P(smooth([[x - 1, y + 2], [x + 5, y - 4], [x + 12, y - 4], [x + 15, y]], false)) + H(`M${x + 6} ${y - 6.6}l0.6 3M${x + 9} ${y - 7}l0.4 3M${x + 12} ${y - 6}l0 3`)
  if (k === 'spiral') {
    const pts = []
    for (let i = 0; i <= 28; i++) {
      const a = rad(-100 + i * 13)
      const r = 11 - i * 0.28
      pts.push([x + 6 + Math.cos(a) * r, y + 4 + Math.sin(a) * r])
    }
    let s = P(smooth(pts, false)) + P(smooth(pts.map(([a, b], i) => [a + (i < 20 ? 1.6 : 1) * Math.cos(rad(-100 + i * 13)) * -1.6, b + Math.sin(rad(-100 + i * 13)) * -1.6]), false))
    let d = ''
    for (let i = 2; i < 24; i += 2) {
      const a = rad(-100 + i * 13), r = 11 - i * 0.28
      d += `M${C.r1(x + 6 + Math.cos(a) * r)} ${C.r1(y + 4 + Math.sin(a) * r)}L${C.r1(x + 6 + Math.cos(a) * (r - 3))} ${C.r1(y + 4 + Math.sin(a) * (r - 3))}`
    }
    return s + H(d)
  }
  if (k === 'long') {
    let s = P(smooth([[x - 1, y], [x - 3, y - 18], [x - 2, y - 36]], false)) + P(smooth([[x + 2, y], [x + 1, y - 18], [x + 1.4, y - 34]], false))
    let d = ''
    for (let i = 0; i < 9; i++) d += `M${C.r1(x - 2.4)} ${C.r1(y - 3 - i * 3)}l3.6 0`
    return s + H(d)
  }
  if (k === 'lyre') return P(smooth([[x, y], [x - 1, y - 8], [x + 2, y - 14], [x - 2, y - 18]], false)) + P(smooth([[x + 2, y], [x + 2, y - 8], [x + 5, y - 13], [x + 2, y - 17]], false)) + H(`M${x} ${y - 4}h3M${x - 0.4} ${y - 7}h3`)
  if (k === 'yak') return P(smooth([[x - 2, y + 1], [x - 10, y - 2], [x - 12, y - 10], [x - 8, y - 16]], false)) + P(smooth([[x - 1, y - 2], [x - 7, y - 4], [x - 9, y - 10], [x - 8, y - 16]], false)) + P(smooth([[x + 4, y], [x + 10, y - 6], [x + 10, y - 14]], false))
  return ''
}

function mark(m, g) {
  const k = typeof m === 'string' ? m : m.k
  const { sil, cx, cy, bl, bh, x0, x1, top, bot, hb, hl, hh } = g
  const r = C.rng(k + cx)
  if (k === 'stripes') {
    let d = ''
    for (let i = 0; i < (m.n || 12); i++) {
      const x = x0 + 6 + (i * (bl - 8)) / (m.n || 12)
      d += `M${C.r1(x)} ${C.r1(top + 1)}q${C.r1(-2 + r() * 2)} ${C.r1(bh * 0.3)} ${C.r1(1 + r() * 2)} ${C.r1(bh * (0.45 + r() * 0.2))}`
    }
    return P(d, 'stroke-width="1.5"')
  }
  if (k === 'rosettes') {
    let s = ''
    for (let i = 0; i < (m.n || 16); i++) {
      const x = x0 + 4 + r() * (bl - 6), y = top + 3 + r() * (bh - 6)
      s += `<path d="M${C.r1(x - 1.6)} ${C.r1(y)}a1.6 1.6 0 1 1 3.2 0" stroke-width="0.8"/>` + dot(x + 0.3, y + 1, 0.4)
    }
    return s
  }
  if (k === 'spots') {
    let s = ''
    for (let i = 0; i < (m.n || 18); i++) s += ring(x0 + 6 + r() * (bl - 14), top + 3 + r() * (bh * 0.55), 0.9, 0.6)
    return s
  }
  if (k === 'rump') return T(smooth([[x1 - 6, top + 2], [x1 - 9, cy], [x1 - 4, cy + bh * 0.32]], false))
  if (k === 'back') return H(hatch(clipHalf(sil, 0, 1, cy - bh * 0.1), 60, m.gap || 1.8))
  if (k === 'body') return H(hatch(clipHalf(sil, -1, 0, -(x0 - 2)), 60, m.gap || 1.9))
  if (k === 'all') return H(hatch(sil, 60, m.gap || 1.9))
  if (k === 'belly') return H(hatch(clipHalf(sil, 0, -1, -(cy + bh * 0.18)), -40, 1.6))
  if (k === 'mask') return H(hatch(C.ellipsePts(g.eye[0] + 1, g.eye[1] + 1, hl * 0.28, hh * 0.26, 0, 16), 30, 1.1))
  if (k === 'eyepatch') return `<ellipse cx="${C.r1(g.eye[0] + 0.4)}" cy="${C.r1(g.eye[1] + 0.6)}" rx="${C.r1(hl * 0.16)}" ry="${C.r1(hh * 0.2)}" fill="${C.INK}" stroke="none" transform="rotate(-20 ${C.r1(g.eye[0])} ${C.r1(g.eye[1])})"/>` + `<circle cx="${C.r1(g.eye[0] - 0.2)}" cy="${C.r1(g.eye[1])}" r="0.7" fill="#FBF7EE" stroke="none"/>`
  if (k === 'legs') {
    // 只排近侧两足（远侧足被身体压住的部分不画）
    return H(LEGS.slice(2).map((l) => hatch(clipHalf(l.poly, 0, -1, -(cy + bh * 0.25)), 60, 1.2)).join('') + LEGS.slice(0, 2).map((l) => hatch(clipHalf(l.poly, 0, -1, -(bot + 1)), 60, 1.2)).join(''))
  }
  if (k === 'shoulder') return H(hatch(clipHalf(clipHalf(sil, 1, 0, x0 + bl * 0.34), -1, 0, -(x0 - 3)), 60, 1.3))
  if (k === 'throat') return T(smooth([[hb[0] - 2, hb[1] + hh * 0.5], [x0 + 2, top + bh * 0.45], [x0 + bl * 0.12, bot - 2]], false))
  if (k === 'skirt') {
    let d = ''
    for (let x = x0 + 2; x < x1 - 2; x += 2.4) d += `M${C.r1(x)} ${C.r1(bot - 4)}l${C.r1(-0.6 + r() * 1.2)} ${C.r1(6 + r() * 4)}`
    return P(d, 'stroke-width="0.7"')
  }
  if (k === 'fur') {
    let d = ''
    for (let i = 0; i < 26; i++) {
      const x = x0 + 4 + r() * (bl - 8), y = top + 3 + r() * (bh - 6)
      d += `M${C.r1(x)} ${C.r1(y)}l2.4 1`
    }
    return H(d)
  }
  return ''
}

// ———— 专版 ————
function squirrel(o = {}) {
  let s = ''
  // 大尾
  const tp = sample([[70, 92], [88, 84], [96, 64], [92, 40], [84, 28], [76, 30], [82, 44], [84, 62], [76, 80], [66, 88]], true, 5)
  s += `<path d="${polyD(tp)}" ${PAPER}/>` + H(hatch(tp, 70, 2))
  const body = sample([[48, 40], [42, 54], [44, 74], [52, 90], [66, 94], [74, 84], [70, 66], [62, 50], [58, 40]], true, 6)
  s += `<path d="${polyD(body)}" ${PAPER}/>`
  const head = sample([[34, 40], [38, 30], [48, 26], [58, 32], [60, 42], [52, 48], [40, 48]], true, 6)
  s += `<path d="${polyD(head)}" ${PAPER}/>`
  s += `<path d="${smooth([[50, 28], [51, 18], [55, 27]])}" ${PAPER}/>` + (o.tufts ? P('M51 18l-1 -5M51 18l1.6 -4.4M51 18l3 -3') : '')
  s += dot(44, 35, 1.3) + dot(34.6, 41, 0.9)
  s += P('M44 56 C38 58 36 62 38 66 M46 60 C42 64 40 68 42 70') + ring(37, 66, 2.6, 0.7)
  s += P('M52 90 C46 92 42 94 38 94 M64 94 L56 96')
  if (o.belly) s += H(hatch(clipHalf(body, 1, 0, 52), -40, 1.5))
  s += ground(60, 97, 70)
  return s
}

function monkey() {
  let s = ''
  s += P('M74 88 C90 92 98 104 96 116', 'stroke-width="2.2"')
  const body = sample([[50, 46], [40, 60], [40, 82], [48, 94], [70, 96], [78, 82], [74, 58], [64, 46]], true, 6)
  s += `<path d="${polyD(body)}" ${PAPER}/>` + H(hatch(clipHalf(body, 0, 1, 70), 70, 1.8))
  let fur = ''
  for (let i = 0; i < 10; i++) fur += `M${42 + i * 3.4} ${58 + (i % 3) * 3}l-1 ${8 + (i % 4) * 2}`
  s += T(fur)
  const head = sample([[46, 26], [42, 36], [46, 48], [58, 50], [66, 44], [66, 30], [58, 22]], true, 6)
  s += `<path d="${polyD(head)}" ${PAPER}/>`
  s += P(smooth([[48, 34], [52, 31], [58, 31], [62, 35], [60, 44], [52, 45]])) + dot(52, 36, 1.1) + dot(58.6, 36, 1.1) + P('M54 39 q1.4 -1 2.6 0') + T('M53 42 q2 1.2 4 0')
  s += P('M46 30 l-3 -3 M64 28 l3 -3') + T('M48 24 l2 -4 M54 22 l1 -5 M60 23 l2 -4')
  s += P('M44 70 C38 78 40 88 48 92 M74 70 C80 78 78 88 70 92')
  s += P('M48 94 L44 102 L52 104 M68 96 L72 104 L64 104')
  s += P('M30 104 C50 100 80 102 100 106', 'stroke-width="1.6"') + P('M30 108 C50 104 80 106 100 110')
  return s
}

function bat() {
  let s = ''
  const w = sample([[56, 46], [44, 36], [28, 30], [10, 40], [16, 50], [20, 62], [28, 58], [32, 70], [40, 64], [46, 76], [56, 66]], true, 5)
  s += mirror(`<path d="${polyD(w)}" ${PAPER}/>` + P(polyD(w)) + T('M56 48 L28 30 M44 38 L16 50 M44 40 L28 58 M46 42 L40 64'))
  s += P(smooth(ellipsePts(60, 58, 6, 14, 0, 12))) + H(hatch(ellipsePts(60, 58, 5, 12, 0, 16), 90, 1.4))
  s += P(smooth(ellipsePts(60, 40, 6, 6, 0, 10)))
  s += mirror(P('M56 37 L52 27 L58 34'))
  s += P('M57 42 C58 39 62 39 63 42 C62 45 58 45 57 42 Z') + mirror(dot(57.4, 38, 0.9))
  s += mirror(P('M57 72 L54 80 M54 80 l-2 2 M54 80 l0 3'))
  return s
}

function cetacean(o = {}) {
  const fin = o.fin !== false
  let s = ''
  const body = o.beak
    ? [[12, 60], [20, 56], [28, 54], [36, 48], [56, 44], [80, 48], [98, 56], [108, 58], [98, 62], [80, 66], [56, 70], [36, 66], [26, 62], [18, 62]]
    : [[14, 58], [22, 48], [40, 44], [62, 46], [84, 50], [100, 57], [108, 58], [98, 63], [80, 66], [56, 70], [32, 68], [18, 64]]
  const sp = sample(body, true, 6)
  s += `<path d="${polyD(sp)}" ${PAPER}/>`
  if (fin) s += P(smooth([[58, 45], [64, 34], [70, 34], [74, 46]], false))
  else s += T('M44 45 Q60 43 78 48') + H('M50 45l1 1.4M56 44.6l1 1.4M62 45l1 1.4M68 45.6l1 1.4')
  s += P(smooth([[104, 58], [112, 48], [116, 50], [110, 58], [116, 66], [112, 68], [104, 58]], false))
  s += P(smooth([[40, 62], [44, 72], [52, 74], [50, 66]], false))
  s += dot(o.beak ? 32 : 26, o.beak ? 54 : 53, 1)
  s += T(o.beak ? 'M14 60 Q22 59 30 58' : 'M16 60 Q22 61 28 59')
  if (o.pink) s += H(hatch(clipHalf(sp, 0, 1, 52), 20, 2.6))
  s += C.P('M10 86q4 -3 8 0t8 0t8 0t8 0t8 0t8 0t8 0t8 0t8 0t8 0t8 0', 'stroke-width="0.7"')
  return s
}

function hedgehog() {
  let s = ''
  const body = sample([[30, 72], [36, 56], [52, 44], [74, 44], [92, 56], [98, 74], [90, 82], [40, 82]], true, 6)
  s += `<path d="${polyD(body)}" ${PAPER}/>`
  let sp = ''
  const r = C.rng('hog')
  for (let i = 0; i < 70; i++) {
    const a = rad(195 + r() * 155), rr = 0.55 + r() * 0.4
    const x = 64 + Math.cos(a) * 32 * rr, y = 74 + Math.sin(a) * 28 * rr
    sp += `M${C.r1(x)} ${C.r1(y)}l${C.r1(Math.cos(a) * 5 + 2)} ${C.r1(Math.sin(a) * 5)}`
  }
  s += P(sp, 'stroke-width="0.7"')
  s += `<path d="${smooth([[38, 62], [26, 72], [18, 78], [26, 82], [40, 82]])}" ${PAPER}/>` + dot(19, 78, 1.4) + dot(28, 73, 1.1) + P('M32 64 a3 3 0 1 1 4 -2')
  s += P('M40 82 L38 88 M50 82 L50 88 M80 82 L80 88 M90 80 L92 88')
  s += ground(60, 90, 90)
  return s
}

function pika() {
  let s = ''
  const body = sample([[30, 70], [34, 54], [50, 46], [72, 48], [86, 60], [88, 76], [76, 84], [40, 84]], true, 6)
  s += `<path d="${polyD(body)}" ${PAPER}/>` + H(hatch(clipHalf(body, 0, 1, 58), 60, 2))
  s += `<path d="${smooth([[34, 52], [34, 42], [42, 42], [42, 50]])}" ${PAPER}/>` + dot(36, 60, 1.4) + dot(29, 66, 1) + T('M30 68 l-6 -1 M30 69 l-6 2 M31 66 l-6 -3')
  s += P('M40 84 L38 90 L44 90 M70 84 L72 90 L78 90')
  s += ground(60, 92, 84) + P('M88 92 C92 80 100 80 104 92')
  return s
}

function glider() {
  let s = ''
  const m = sample([[60, 36], [40, 40], [20, 46], [22, 62], [30, 76], [44, 80], [60, 84]], false, 5)
  s += mirror(`<path d="${polyD(m.concat([[60, 84]]))}" ${PAPER}/>` + P(smooth([[60, 36], [40, 40], [20, 46], [22, 62], [30, 76], [44, 80], [60, 84]], false)) + T('M50 46 L22 46 M50 72 L30 76') + H(hatch(m.concat([[60, 60]]), 20, 2.6)))
  s += P(smooth(ellipsePts(60, 62, 9, 22, 0, 12)))
  s += P(smooth(ellipsePts(60, 34, 7, 7, 0, 10))) + mirror(dot(56.4, 33, 1.3)) + mirror(P('M55 29 L53 24 L58 28'))
  const t = sample([[56, 84], [54, 100], [60, 112], [66, 100], [64, 84]], true, 5)
  s += `<path d="${polyD(t)}" ${PAPER}/>` + H(hatch(t, 90, 1.8))
  return s
}

module.exports = { quad, squirrel, monkey, bat, cetacean, hedgehog, pika, glider }
