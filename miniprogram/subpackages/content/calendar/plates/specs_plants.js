/** 植物：日期 → 图版 */
const C = require('./core')
const Pl = require('./plants')
const { stem, leaf, palmate, flower, bell, fruit, pinnate, raceme, ground, pol, PAPER } = Pl
const { smooth, sample, hatch, P, T, H, dot, ring, mirror, ellipsePts, polyD, clipHalf } = C
const rad = (d) => (d * Math.PI) / 180
const ATLAS = require('./atlas_shapes')

const MAIN = [[14, 112], [34, 88], [54, 66], [76, 44], [102, 18]]
const TWIGS = [[[46, 75], [32, 56], [24, 34]], [[68, 52], [86, 56], [106, 50]]]

/** 枝 + 物件。items: ['f', x, y, r, opts] 花 / ['b', x, y, r, ang] 苞 / ['l', x, y, ang, len, wid, opts] 叶 / ['fr', x, y, r, opts] 果 / ['bell', x, y, len, wid, ang, opts] / ['ped', x0, y0, x1, y1] 花梗 */
function branch(o) {
  return () => {
    let s = stem(o.main || MAIN, o.bw || 4.4, o.bw1 == null ? 1.2 : o.bw1)
    ;(o.twigs || TWIGS).forEach((t) => { s += stem(t, o.tw || 2.2, 0.8) })
    const it = o.items || []
    it.filter((i) => i[0] === 'ped').forEach(([, a, b, c, d]) => { s += P(smooth([[a, b], [(a + c) / 2 + 2, (b + d) / 2], [c, d]], false), 'stroke-width="0.8"') })
    it.filter((i) => i[0] === 'l').forEach(([, x, y, a, l, w, op]) => { s += leaf([x, y], a, l, w, Object.assign({ k: o.lk || 'ovate', serr: o.serr }, op || {})) })
    it.forEach((i) => {
      if (i[0] === 'f') s += flower(i[1], i[2], i[3], o.n || 5, Object.assign({ k: o.k || 'round', center: o.center || 'stamens', layers: o.layers, rot: i[4] && i[4].rot }, i[4] || {}))
      if (i[0] === 'b') s += bud(i[1], i[2], i[3], i[4] || -60)
      if (i[0] === 'fr') s += fruit(i[1], i[2], i[3], Object.assign({}, o.fr || {}, i[4] || {}))
      if (i[0] === 'bell') s += bell(i[1], i[2], i[3], i[4], i[5], Object.assign({}, o.bell || {}, i[6] || {}))
    })
    return s + (o.extra ? o.extra() : '')
  }
}

function bud(x, y, r, ang) {
  const ux = Math.cos(rad(ang)), uy = Math.sin(rad(ang))
  const pts = [[x - uy * r * 0.6, y + ux * r * 0.6], [x + ux * r * 0.9 - uy * r * 0.5, y + uy * r * 0.9 + ux * r * 0.5], [x + ux * r * 1.5, y + uy * r * 1.5], [x + ux * r * 0.9 + uy * r * 0.5, y + uy * r * 0.9 - ux * r * 0.5], [x + uy * r * 0.6, y - ux * r * 0.6]]
  return `<path d="${smooth(pts)}" ${PAPER}/>` + P(smooth(pts), 'stroke-width="0.9"') + H(hatch(sample(pts, true, 4), ang + 70, 1.3))
}

/** 直立草本：茎 + 叶 + 顶花 */
function herb(o) {
  return () => {
    let s = ''
    const st = o.stem || [[60, 112], [60, 80], [61, 50], [60, 30]]
    s += stem(st, o.sw || 2, 0.9)
    ;(o.leaves || []).forEach(([x, y, a, l, w, op]) => { s += leaf([x, y], a, l, w, Object.assign({ k: o.lk || 'lance', serr: o.serr }, op || {})) })
    s += o.top ? o.top() : ''
    if (o.ground !== false) s += ground(112, 70)
    return s
  }
}

const S = {
  // ——— 一月 ———
  '0101': branch({ n: 6, k: 'round', center: 'cup', items: [['f', 26, 34, 7], ['f', 34, 54, 6.4], ['b', 54, 64, 3, -40], ['f', 62, 58, 7], ['f', 86, 54, 6.4], ['b', 102, 18, 3, -50], ['f', 80, 40, 6], ['b', 106, 50, 2.6, -20]] }),
  '0102': () => {
    let s = ''
    for (let i = 0; i < 9; i++) {
      const a = -90 + (i - 4) * 22
      const tip = pol(60, 92, 34 - Math.abs(i - 4) * 3, a)
      const pts = [[60, 92], pol(60, 92, 14, a - 6), tip]
      s += P(smooth(pts, false), 'stroke-width="1.6"')
      const L = sample(pts, false, 6)
      let d = ''
      L.forEach((p, k) => { if (k % 2 && k > 2) d += `M${C.r1(p[0])} ${C.r1(p[1])}l${C.r1(Math.cos(rad(a - 50)) * 3.6)} ${C.r1(Math.sin(rad(a - 50)) * 3.6)}M${C.r1(p[0])} ${C.r1(p[1])}l${C.r1(Math.cos(rad(a + 50)) * 3.6)} ${C.r1(Math.sin(rad(a + 50)) * 3.6)}` })
      s += T(d)
    }
    s += P('M60 92 L58 104 M60 92 L64 106 M60 94 L54 108') + ground(108, 60)
    return s
  },
  '0107': branch({ main: [[14, 110], [30, 86], [52, 72], [70, 50], [92, 22]], twigs: [[[40, 80], [26, 60], [30, 38]], [[60, 62], [80, 64], [104, 58]]], items: [['f', 30, 40, 8], ['f', 26, 60, 6.4], ['b', 40, 70, 2.6, -120], ['f', 52, 72, 7], ['f', 70, 50, 7.4], ['f', 84, 64, 6], ['b', 92, 24, 3, -60], ['f', 102, 58, 6.6], ['b', 62, 40, 2.6, -80]] }),
  '0109': () => {
    let s = ''
    s += `<path d="M40 112 L44 10 L64 10 L62 112 Z" ${PAPER}/>` + P('M40 112 L44 10 M62 112 L64 10')
    let d = ''
    const r = C.rng('birch')
    for (let i = 0; i < 16; i++) { const y = 16 + i * 6 + r() * 3; d += `M${C.r1(44 + r() * 4)} ${C.r1(y)}h${C.r1(6 + r() * 8)}` }
    s += P(d, 'stroke-width="1.6"') + H(hatch([[46, 30], [52, 30], [52, 34], [46, 34]], 0, 1.4))
    s += stem([[62, 40], [78, 30], [100, 26]], 1.8, 0.6) + stem([[62, 70], [82, 66], [104, 72]], 1.6, 0.6)
    ;[[90, 28], [100, 27], [94, 68], [104, 72]].forEach(([x, y]) => {
      s += P(`M${x} ${y}l0 3`, 'stroke-width="0.6"')
      for (let k = 0; k < 7; k++) s += `<ellipse cx="${x + Math.sin(k * 0.5) * 0.8}" cy="${y + 5 + k * 2.6}" rx="${2 - k * 0.12}" ry="1.6" fill="#FBF7EE"/>`
    })
    return s
  },
  '0112': () => flower(60, 56, 26, 6, { k: 'round', layers: 2, center: 'stamens', ns: 22, cs: 0.3 }) + leaf([60, 82], 120, 26, 10, { k: 'ovate', serr: 0.6, shade: 1 }) + leaf([60, 82], 60, 24, 9, { k: 'ovate', serr: 0.6 }) + stem([[60, 82], [60, 112]], 2, 1.2),
  '0117': herb({ stem: [[56, 112], [57, 70], [58, 34]], sw: 2.4, leaves: [[50, 112, -96, 70, 4.4, { k: 'linear', vein: 0 }], [64, 112, -78, 64, 4.2, { k: 'linear', vein: 0 }], [58, 112, -102, 56, 4, { k: 'linear', vein: 0 }]], top: () => flower(50, 32, 11, 6, { k: 'point', center: 'cup' }) + flower(70, 40, 10, 6, { k: 'point', center: 'cup', rot: -80 }) + bud(60, 26, 3, -100) + P('M58 36 L52 34 M58 38 L68 40', 'stroke-width="0.8"') }),
  '0122': branch({ main: [[20, 110], [40, 84], [60, 66], [80, 50]], twigs: [[[50, 74], [42, 54]], [[66, 62], [92, 66]]], lk: 'lance', items: [['l', 80, 50, -30, 22, 6], ['l', 80, 50, 30, 20, 6], ['l', 42, 54, -140, 22, 6], ['l', 92, 66, 20, 20, 6], ['f', 80, 44, 4.4, { n: 4 }], ['f', 86, 50, 4.2], ['f', 74, 42, 4], ['f', 82, 38, 3.8], ['f', 42, 48, 4.2], ['f', 36, 52, 4], ['f', 46, 44, 3.8], ['f', 94, 60, 4], ['f', 98, 66, 3.6]], n: 4, k: 'point', center: 'dot' }),
  '0127': () => {
    let s = ''
    ;[[-100, 80], [-80, 76], [-120, 64], [-60, 60], [-110, 82]].forEach(([a, l], i) => { s += P(smooth([[60, 110], pol(60, 110, l * 0.5, a + (i % 2 ? 6 : -6)), pol(60, 110, l, a + (i % 2 ? 18 : -14))], false), 'stroke-width="1.2"') + P(smooth([[61, 110], pol(61, 110, l * 0.5, a + (i % 2 ? 6 : -6) + 2), pol(60, 110, l, a + (i % 2 ? 18 : -14))], false), 'stroke-width="0.6"') })
    s += P('M62 110 C64 90 66 70 70 46', 'stroke-width="1.4"')
    // 兰花：三萼片 + 两侧瓣 + 唇瓣
    const cx = 72, cy = 40
    s += flower(cx, cy, 14, 3, { k: 'long', center: 'none', rot: -100 }) + Pl.petal(cx, cy, 8, 160, 40, 'round') + Pl.petal(cx, cy, 8, 20, 40, 'round')
    s += P(smooth([[cx - 2, cy + 2], [cx - 4, cy + 9], [cx + 1, cy + 12], [cx + 4, cy + 8], [cx + 2, cy + 2]]), PAPER) + dot(cx, cy + 7, 0.8) + dot(cx + 1.6, cy + 9, 0.7)
    return s + ground(110, 70)
  },
  // ——— 二月 ———
  '0201': branch({ main: [[18, 112], [40, 84], [60, 64], [86, 40]], twigs: [[[46, 76], [30, 60]], [[70, 54], [98, 58]]], lk: 'lance', serr: 0.5, items: [['l', 60, 64, 60, 20, 6], ['l', 46, 76, 70, 18, 5], ['l', 86, 40, 70, 18, 5], ['f', 30, 56, 3.6], ['f', 26, 62, 3.4], ['f', 34, 62, 3.2], ['f', 86, 36, 3.6], ['f', 92, 40, 3.4], ['f', 80, 34, 3.2], ['f', 98, 56, 3.6], ['f', 102, 60, 3.2], ['f', 94, 62, 3]], n: 5, center: 'stamens' }),
  '0203': () => {
    let s = ''
    const pts = [[60, 112]]
    const r = C.rng('gyps')
    const tips = []
    for (let i = 0; i < 26; i++) {
      const a = -90 + (r() * 2 - 1) * 60, l = 40 + r() * 52
      tips.push(pol(60, 112, l, a))
    }
    let d = ''
    tips.forEach((t) => { const m = [(60 + t[0]) / 2 + (r() * 6 - 3), (112 + t[1]) / 2]; d += `M60 112Q${C.r1(m[0])} ${C.r1(m[1])} ${C.r1(t[0])} ${C.r1(t[1])}` })
    s += P(d, 'stroke-width="0.6"')
    tips.forEach((t) => { s += flower(t[0], t[1], 2.6, 5, { k: 'notch', center: 'dot' }) })
    return s
  },
  '0204': branch({ main: [[14, 70], [36, 44], [62, 34], [90, 40], [110, 62]], bw: 2.2, bw1: 1, twigs: [[[40, 42], [30, 70], [26, 100]], [[70, 35], [74, 66], [70, 104]]], n: 6, k: 'round', center: 'dot', items: [['f', 30, 50, 5], ['f', 28, 76, 5], ['f', 26, 98, 4.6], ['f', 56, 34, 5.2], ['f', 74, 58, 5], ['f', 70, 86, 4.8], ['f', 92, 40, 5], ['f', 106, 58, 4.6], ['b', 70, 104, 2.4, 90]] }),
  '0208': () => {
    let s = ''
    s += `<path d="${smooth([[30, 96], [36, 72], [60, 64], [84, 72], [90, 96], [60, 104]])}" ${PAPER}/>` + P(smooth([[30, 96], [36, 72], [60, 64], [84, 72], [90, 96], [60, 104]])) + H(hatch(sample([[30, 96], [36, 72], [60, 64], [84, 72], [90, 96], [60, 104]], true, 4), 30, 2))
    const fr = (a, l, sp) => {
      const p0 = [60, 72], p1 = pol(60, 72, l * 0.55, a), t1 = pol(p1[0], p1[1], l * 0.5, a - sp), t2 = pol(p1[0], p1[1], l * 0.5, a + sp)
      const t3 = pol(t1[0], t1[1], l * 0.3, a - sp - 12), t4 = pol(t1[0], t1[1], l * 0.3, a - sp + 18)
      return P(smooth([p0, p1, t1, t3], false), 'stroke-width="4"') + P(smooth([p0, p1, t1, t3], false), 'stroke="#FBF7EE" stroke-width="2.4"') + P(smooth([p1, t2], false), 'stroke-width="4"') + P(smooth([p1, t2], false), 'stroke="#FBF7EE" stroke-width="2.4"') + P(smooth([t1, t4], false), 'stroke-width="3.4"') + P(smooth([t1, t4], false), 'stroke="#FBF7EE" stroke-width="1.8"')
    }
    s += fr(-120, 52, 22) + fr(-70, 56, 24) + fr(-160, 40, 20) + fr(-20, 40, 20)
    return s
  },
  '0211': branch({ main: [[18, 112], [40, 86], [62, 62], [84, 34]], twigs: [[[50, 76], [32, 60]], [[70, 52], [96, 56]]], n: 5, k: 'notch', items: [['ped', 32, 60, 26, 48], ['ped', 32, 60, 38, 46], ['ped', 84, 34, 78, 22], ['ped', 84, 34, 92, 24], ['ped', 96, 56, 102, 44], ['f', 26, 46, 6.4], ['f', 38, 44, 6], ['f', 78, 20, 6.4], ['f', 92, 22, 6], ['f', 102, 42, 5.6], ['b', 62, 60, 2.6, -40]] }),
  '0213': branch({ main: [[56, 112], [58, 80], [60, 46]], bw: 2.4, twigs: [[[60, 60], [80, 50]], [[59, 72], [36, 64]]], lk: 'lance', items: [['l', 80, 50, -20, 14, 4], ['l', 80, 50, 20, 14, 4], ['l', 36, 64, -160, 14, 4], ['l', 36, 64, 160, 14, 4], ['l', 68, 54, -60, 12, 3.4], ['l', 46, 66, -120, 12, 3.4], ['fr', 56, 30, 3], ['fr', 62, 26, 3], ['fr', 66, 32, 3], ['fr', 60, 36, 3], ['fr', 52, 38, 2.8], ['fr', 68, 40, 2.8], ['fr', 58, 44, 2.8]], fr: { k: 'berry' }, extra: () => P('M60 46 L58 32 M60 46 L64 30 M60 46 L54 38 M60 46 L67 38', 'stroke-width="0.7"') }),
  '0216': branch({ main: [[20, 112], [40, 84], [60, 60], [76, 36]], twigs: [[[48, 74], [30, 52]], [[64, 54], [94, 44]]], items: [['bell', 30, 52, 22, 9, -110, { k: 'bell', lobes: 3 }], ['bell', 76, 36, 24, 10, -80, { lobes: 3 }], ['bell', 94, 44, 20, 8, -50, { lobes: 3 }], ['b', 58, 60, 3, -60]], extra: () => P('M30 54 l-3 3 M76 38 l-3 3') }),
  '0217': branch({ main: [[16, 110], [38, 84], [62, 62], [90, 42]], twigs: [[[46, 76], [30, 56]], [[70, 56], [100, 66]]], lk: 'obovate', items: [['l', 30, 56, -110, 12, 4.4], ['l', 62, 62, -70, 12, 4.4], ['l', 90, 42, -40, 12, 4.4], ['l', 100, 66, 20, 12, 4.4], ['fr', 26, 50, 3.4], ['fr', 32, 48, 3.4], ['fr', 30, 42, 3.2], ['fr', 36, 54, 3.2], ['fr', 84, 36, 3.4], ['fr', 92, 34, 3.4], ['fr', 88, 30, 3.2], ['fr', 96, 40, 3.2], ['fr', 100, 58, 3.4], ['fr', 106, 62, 3.2], ['fr', 104, 54, 3]], fr: { k: 'round', calyx: 'top' }, extra: () => P('M44 78 l-4 -4 M78 52 l2 -5') }),
  '0220': branch({ main: [[20, 112], [44, 86], [66, 66], [90, 50]], twigs: [[[50, 80], [34, 60]], [[72, 62], [96, 76]]], lk: 'ovate', items: [['l', 34, 60, -120, 20, 7], ['l', 66, 66, -60, 18, 6.6], ['l', 90, 50, -30, 18, 6.4], ['l', 96, 76, 30, 18, 6.4], ['fr', 40, 52, 7, { calyx: 'star' }], ['fr', 82, 60, 7.4], ['fr', 98, 50, 6.4], ['fr', 54, 76, 6]] }),
  '0221': herb({ stem: [[60, 112], [60, 80], [61, 46], [60, 24]], leaves: [[60, 98, -150, 24, 8, { k: 'oblong' }], [60, 92, -30, 22, 7, { k: 'oblong' }], [60, 72, -150, 16, 5, { k: 'lance' }], [61, 66, -30, 14, 5, { k: 'lance' }]], top: () => raceme([[60, 54], [60, 40], [61, 24]], 9, (p, a, i) => flower(p[0] + (i % 2 ? 6 : -6), p[1], 4.4, 4, { k: 'round', center: 'dot', rot: -45 }) + P(`M${C.r1(p[0])} ${C.r1(p[1])}l${i % 2 ? 4 : -4} 0`, 'stroke-width="0.6"')) + raceme([[60, 62], [70, 60], [78, 72]], 4, (p) => P(`M${C.r1(p[0])} ${C.r1(p[1])}l2 8`) + `<path d="M${C.r1(p[0] + 2)} ${C.r1(p[1] + 8)}q1 4 0.6 8" stroke-width="1.6"/>`) }),
  '0226': branch({ main: [[16, 112], [38, 86], [60, 62], [86, 34]], twigs: [[[46, 76], [28, 58], [22, 40]], [[68, 54], [92, 58]]], n: 5, k: 'round', items: [['f', 22, 40, 7.4], ['f', 30, 58, 6.6], ['f', 50, 70, 6.4], ['f', 66, 56, 7], ['f', 86, 34, 7.4], ['f', 92, 58, 6.4], ['b', 100, 52, 2.8, -30], ['b', 40, 80, 2.6, -150]], extra: () => H('M24 44l-2 4M28 46l-3 3') }),
  // ——— 三月 ———
  '0301': herb({ stem: [[60, 112], [60, 70], [62, 26]], sw: 1.4, leaves: [[60, 110, -170, 30, 6, { k: 'lance', serr: 2 }], [60, 110, -10, 28, 6, { k: 'lance', serr: 2 }], [60, 110, -140, 24, 5, { serr: 2 }], [60, 110, -40, 24, 5, { serr: 2 }]], top: () => raceme([[60, 96], [61, 70], [62, 40], [62, 26]], 12, (p, a, i, u) => {
    const side = i % 2 ? 1 : -1
    const e = [p[0] + side * 9, p[1] - 3]
    if (u > 0.8) return flower(p[0] + side * 2, p[1] - 2, 2.6, 4, { center: 'dot' })
    return P(`M${C.r1(p[0])} ${C.r1(p[1])}L${C.r1(e[0])} ${C.r1(e[1])}`, 'stroke-width="0.6"') + P(`M${C.r1(e[0])} ${C.r1(e[1])}l${-3 * side} -3l${3 * side} -1l${3 * side} 1l${-3 * side} 3z`.replace(/l(-?\d+) /g, 'l$1 '), PAPER)
  }) }),
  '0302': branch({ main: [[16, 112], [40, 86], [62, 62], [88, 36]], twigs: [[[48, 78], [30, 60]], [[70, 54], [98, 60]]], n: 5, k: 'notch', items: [['ped', 30, 60, 22, 48], ['ped', 30, 60, 34, 44], ['ped', 30, 60, 40, 52], ['ped', 88, 36, 80, 24], ['ped', 88, 36, 96, 26], ['ped', 98, 60, 104, 48], ['f', 22, 46, 6.6], ['f', 34, 42, 6.4], ['f', 42, 52, 6], ['f', 80, 22, 6.6], ['f', 96, 24, 6.4], ['f', 104, 46, 6]] }),
  '0304': branch({ main: [[16, 110], [38, 86], [62, 62], [90, 34]], twigs: [[[46, 76], [28, 58]], [[70, 54], [100, 58]]], n: 5, k: 'round', center: 'stamens', items: [['ped', 28, 58, 22, 48], ['ped', 28, 58, 32, 46], ['ped', 28, 58, 38, 54], ['ped', 62, 62, 60, 50], ['ped', 62, 62, 70, 52], ['ped', 90, 34, 86, 22], ['ped', 90, 34, 98, 26], ['ped', 100, 58, 104, 46], ['f', 22, 46, 5.2], ['f', 32, 44, 5], ['f', 40, 54, 4.8], ['f', 60, 48, 5.2], ['f', 72, 50, 4.8], ['f', 86, 20, 5.2], ['f', 98, 24, 5], ['f', 104, 44, 4.8]] }),
  '0305': () => flower(60, 54, 26, 5, { k: 'round', center: 'dot', face: 1, rot: -54 }) + stem([[60, 74], [62, 112]], 1.8, 1) + leaf([62, 98], 210, 22, 7, { k: 'ovate', serr: 1.4 }) + leaf([62, 92], -30, 20, 6.4, { k: 'ovate', serr: 1.4 }),
  '0306': branch({ main: [[16, 112], [38, 86], [60, 62], [86, 34]], twigs: [[[46, 76], [28, 56]], [[68, 54], [98, 56]]], lk: 'lance', items: [['l', 86, 34, -40, 16, 4], ['l', 98, 56, 0, 16, 4], ['l', 28, 56, -150, 16, 4], ['f', 28, 50, 8.4], ['f', 46, 74, 7], ['f', 62, 58, 8], ['f', 80, 40, 7.6], ['f', 98, 50, 7], ['b', 38, 66, 3, -140], ['b', 88, 30, 3, -60]], n: 5, k: 'round' }),
  '0307': branch({ main: [[14, 64], [38, 40], [62, 32], [90, 38], [110, 58]], bw: 2.2, bw1: 1, twigs: [[[40, 40], [32, 70], [30, 100]], [[74, 34], [78, 66], [76, 104]]], n: 4, k: 'long', center: 'dot', items: [['f', 32, 48, 6], ['f', 30, 72, 6], ['f', 30, 96, 5.6], ['f', 56, 32, 6], ['f', 78, 56, 6], ['f', 76, 84, 5.6], ['f', 96, 42, 6], ['f', 108, 56, 5.4]] }),
  '0308': branch({ main: [[30, 112], [36, 82], [50, 56], [70, 30]], bw: 2, bw1: 1, twigs: [[[40, 72], [66, 66], [90, 54]]], lk: 'ovate', serr: 1.2, items: [['l', 50, 56, -150, 18, 6], ['l', 66, 66, 40, 18, 6], ['l', 40, 84, 200, 16, 5], ['f', 70, 26, 9], ['f', 90, 50, 8.4], ['b', 58, 44, 3, -40]], n: 5, k: 'round', center: 'stamens' }),
  '0309': () => {
    let s = ''
    s += P('M16 104 Q60 96 104 104', 'stroke-width="1.2"') + ground(106, 90)
    const r = C.rng('moss')
    let d = ''
    for (let i = 0; i < 70; i++) {
      const x = 18 + r() * 84, h = 8 + r() * 12
      d += `M${C.r1(x)} ${C.r1(103 - r() * 4)}q${C.r1(r() * 4 - 2)} ${C.r1(-h / 2)} ${C.r1(r() * 4 - 2)} ${C.r1(-h)}`
    }
    s += P(d, 'stroke-width="0.6"')
    for (let i = 0; i < 9; i++) {
      const x = 26 + i * 8 + r() * 4, h = 30 + r() * 30
      s += P(`M${C.r1(x)} 90 Q${C.r1(x + 2)} ${C.r1(90 - h / 2)} ${C.r1(x + 1)} ${C.r1(90 - h)}`, 'stroke-width="0.7"') + P(smooth(ellipsePts(x + 1, 90 - h - 3, 1.4, 3.4, 20, 8)), PAPER)
    }
    return s
  },
  '0312': () => {
    let s = stem([[60, 112], [60, 60], [60, 12]], 2, 0.8)
    for (let i = 0; i < 7; i++) {
      const y = 96 - i * 12
      const L = 30 - i * 2.4
      ;[-1, 1].forEach((sd) => {
        s += P(`M60 ${y}L${60 + sd * L} ${y - L * 0.5}`, 'stroke-width="0.8"')
        let d = ''
        for (let k = 0.15; k < 1; k += 0.11) {
          const x = 60 + sd * L * k, yy = y - L * 0.5 * k
          d += `M${C.r1(x)} ${C.r1(yy)}l${C.r1(-2.4)} ${C.r1(-5)}M${C.r1(x)} ${C.r1(yy)}l${C.r1(2.4)} ${C.r1(5)}`
        }
        s += T(d)
      })
    }
    return s
  },
  '0313': branch({ main: [[14, 100], [40, 80], [70, 70], [104, 60]], bw: 2.2, twigs: [[[50, 76], [44, 54]], [[80, 66], [86, 44]]], n: 5, k: 'heart', items: [['f', 44, 48, 6], ['f', 36, 54, 5.4], ['f', 50, 54, 5], ['f', 86, 40, 6], ['f', 94, 46, 5.4], ['f', 80, 46, 5], ['f', 104, 56, 5.4]], extra: () => pinnate([30, 88], 120, 22, 2, 9, 3.4, { k: 'ovate', odd: 1, serr: 0.6 }) + pinnate([66, 72], 70, 22, 2, 9, 3.4, { k: 'ovate', odd: 1, serr: 0.6 }) + T('M24 92l-2 -3M58 76l2 -3M92 64l2 -3') }),
  '0318': herb({ stem: [[60, 112], [60, 70], [60, 40]], sw: 1.4, leaves: [[60, 104, -160, 24, 9, { k: 'heart' }], [60, 98, -20, 22, 8, { k: 'heart' }], [60, 76, -150, 14, 6, { k: 'heart' }]], top: () => flower(52, 36, 9, 4, { k: 'round', center: 'dot', rot: -45 }) + flower(70, 30, 9, 4, { k: 'round', center: 'dot' }) + flower(64, 48, 8, 4, { k: 'round', center: 'dot', rot: -30 }) + bud(60, 22, 2.6, -90) + P('M60 40 L52 36 M60 40 L70 30 M60 46 L64 48', 'stroke-width="0.7"') }),
  '0323': branch({ main: [[16, 112], [40, 84], [62, 60], [86, 32]], twigs: [[[48, 76], [30, 60]], [[70, 54], [96, 56]]], lk: 'ovate', serr: 0.8, items: [['ped', 30, 60, 22, 76], ['ped', 30, 60, 30, 80], ['ped', 30, 60, 40, 78], ['ped', 86, 32, 82, 48], ['ped', 86, 32, 92, 50], ['ped', 96, 56, 102, 72], ['l', 62, 60, -60, 16, 6], ['l', 86, 32, -40, 16, 6], ['f', 22, 78, 6.4], ['f', 31, 84, 6], ['b', 41, 81, 2.8, 80], ['f', 82, 52, 6.6], ['b', 92, 54, 3, 70], ['f', 102, 76, 6]] }),
  '0327': herb({ stem: [[60, 112], [61, 80], [60, 50]], sw: 1.6, leaves: [[60, 110, -160, 22, 8, { k: 'round', serr: 2 }], [60, 110, -20, 22, 8, { k: 'round', serr: 2 }]], top: () => bell(60, 52, 26, 12, -95, { k: 'bell', lobes: 6, shade: 1 }) + H('M54 52l-3 -2M54 56l-3 -1M66 52l3 -2M66 56l3 -1M57 60l-2 1M63 60l2 1') + P('M60 36 L58 26 M61 36 L64 24 M59 36 L54 28', 'stroke-width="0.7"') }),
  '0328': branch({ main: [[16, 112], [40, 84], [62, 60], [88, 34]], twigs: [[[48, 76], [30, 58]], [[70, 54], [98, 58]]], lk: 'ovate', serr: 0.6, items: [['l', 62, 60, -70, 18, 7], ['l', 30, 58, -150, 16, 6], ['l', 98, 58, 10, 16, 6], ['ped', 30, 58, 24, 44], ['ped', 30, 58, 36, 42], ['ped', 88, 34, 82, 20], ['ped', 88, 34, 94, 22], ['f', 24, 42, 6.6, { center: 'dark' }], ['f', 36, 40, 6.2, { center: 'dark' }], ['f', 82, 18, 6.6, { center: 'dark' }], ['f', 96, 20, 6, { center: 'dark' }], ['f', 52, 70, 5.6, { center: 'dark' }]] }),
  '0331': herb({ stem: [[60, 112], [58, 80], [60, 50]], sw: 1.4, top: () => {
    let s = ''
    for (let i = 0; i < 9; i++) { const a = -90 + (i - 4) * 22; const p = pol(60, 50, 10, a); s += P(`M60 50L${C.r1(p[0])} ${C.r1(p[1])}`, 'stroke-width="0.6"') + bell(p[0], p[1], 7, 3.2, a, { k: 'tube', lobes: 2 }) }
    return s + pinnate([58, 90], -150, 26, 4, 6, 3, { k: 'obovate', odd: 1, vein: 0 }) + pinnate([59, 84], -30, 24, 3, 6, 3, { k: 'obovate', odd: 1, vein: 0 })
  } }),
  // ——— 四月 ———
  '0401': herb({ stem: [[60, 112], [60, 70], [60, 44]], sw: 1.4, leaves: [[60, 110, -170, 32, 6, { k: 'lance', serr: 3 }], [60, 110, -10, 30, 6, { k: 'lance', serr: 3 }], [60, 110, -140, 26, 5, { serr: 3 }]], top: () => {
    let s = ring(60, 30, 2.4)
    let d = ''
    for (let i = 0; i < 40; i++) {
      const a = (i * 360) / 40, p = pol(60, 30, 20, a)
      d += `M60 30L${C.r1(p[0])} ${C.r1(p[1])}`
      s += P(`M${C.r1(p[0])} ${C.r1(p[1])}l${C.r1(Math.cos(rad(a - 40)) * 2.4)} ${C.r1(Math.sin(rad(a - 40)) * 2.4)}M${C.r1(p[0])} ${C.r1(p[1])}l${C.r1(Math.cos(rad(a + 40)) * 2.4)} ${C.r1(Math.sin(rad(a + 40)) * 2.4)}`, 'stroke-width="0.4"')
    }
    return s + H(d)
  } }),
  '0402': branch({ main: [[20, 112], [40, 84], [60, 60], [76, 36]], twigs: [[[48, 74], [30, 52]], [[64, 54], [94, 44]]], items: [['bell', 30, 54, 24, 11, -105, { k: 'bell', lobes: 3 }], ['bell', 76, 38, 26, 12, -85, { lobes: 3 }], ['bell', 94, 46, 22, 10, -55, { lobes: 3 }], ['b', 58, 62, 3, -60]] }),
  '0403': () => palmate(60, 60, 34, 1, { deep: 0, spread: 40 }).slice(0, 0) + leaf([60, 104], -90, 70, 30, { k: 'heart', vein: 5, serr: 0.8 }) + leaf([30, 100], -120, 34, 15, { k: 'heart', vein: 3, serr: 0.6 }),
  '0404': () => {
    let s = stem([[14, 20], [40, 26], [70, 22], [104, 30]], 2.6, 1.4)
    ;[[30, 24, 9], [62, 23, 10], [92, 27, 8]].forEach(([x, y, n]) => {
      s += raceme([[x, y], [x + 2, y + 30], [x - 1, y + 60]], n, (p, a, i) => Pl.petal(p[0] + (i % 2 ? 2 : -2), p[1], 5 - i * 0.2, i % 2 ? 40 : 140, 60, 'round'), { from: 0.06 })
    })
    s += pinnate([96, 30], 20, 22, 3, 7, 2.6, { k: 'ovate', odd: 1 })
    return s
  },
  '0405': branch({ main: [[50, 112], [56, 70], [60, 36]], bw: 4, twigs: [[[58, 52], [36, 38]], [[60, 44], [86, 30]]], items: [['bell', 36, 38, 18, 7, -150, { k: 'funnel', calyx: 1 }], ['bell', 42, 30, 18, 7, -120, { k: 'funnel', calyx: 1 }], ['bell', 30, 46, 16, 6, 170, { k: 'funnel', calyx: 1 }], ['bell', 86, 30, 18, 7, -30, { k: 'funnel', calyx: 1 }], ['bell', 82, 22, 18, 7, -60, { k: 'funnel', calyx: 1 }], ['bell', 94, 38, 16, 6, 10, { k: 'funnel', calyx: 1 }], ['bell', 60, 30, 18, 7, -90, { k: 'funnel', calyx: 1 }]] }),
  '0406': () => {
    let s = stem([[50, 112], [54, 70], [58, 20]], 6, 3) + stem([[54, 70], [84, 46], [104, 40]], 3, 1)
    const r = C.rng('cercis')
    for (let i = 0; i < 30; i++) {
      const y = 24 + r() * 80, x = 52 + (r() - 0.5) * 12 + (y < 70 ? 4 : 0)
      s += Pl.petal(x, y, 4, r() * 360, 50, 'round')
    }
    for (let i = 0; i < 12; i++) s += Pl.petal(60 + i * 3.6, 66 - i * 2, 4, r() * 360, 50, 'round')
    s += leaf([104, 40], -20, 14, 9, { k: 'heart' })
    return s
  },
  '0407': () => {
    let s = stem([[60, 112], [60, 70], [58, 46]], 1.8, 1) + leaf([60, 90], -140, 40, 3.4, { k: 'linear', vein: 0 }) + leaf([60, 80], -40, 34, 3, { k: 'linear', vein: 0 })
    s += raceme([[58, 48], [57, 30], [56, 12]], 9, (p, a, i) => {
      const sd = i % 2 ? 1 : -1
      return `<path d="${smooth(ellipsePts(p[0] + sd * 3, p[1], 3, 4.4, sd * 20, 8))}" ${PAPER}/>` + P(smooth(ellipsePts(p[0] + sd * 3, p[1], 3, 4.4, sd * 20, 8)), 'stroke-width="0.8"') + P(`M${C.r1(p[0] + sd * 4)} ${C.r1(p[1] - 4)}l${sd * 8} -18`, 'stroke-width="0.4"')
    }, { from: 0 })
    return s
  },
  '0409': branch({ main: [[18, 112], [40, 86], [60, 64], [80, 44]], bw: 2.6, twigs: [[[46, 78], [30, 60]], [[66, 58], [94, 58]]], lk: 'lance', items: [['l', 30, 60, -150, 12, 4], ['l', 94, 58, 20, 12, 4], ['l', 80, 44, -30, 12, 4], ['bell', 30, 56, 18, 11, -120, { k: 'funnel', shade: 1 }], ['bell', 80, 40, 20, 12, -70, { k: 'funnel' }], ['bell', 96, 54, 18, 11, -20, { k: 'funnel' }]], extra: () => P('M30 44l-4 -6M80 24l0 -7M106 46l4 -5', 'stroke-width="0.6"') }),
  '0412': () => {
    let s = stem([[20, 12], [50, 16], [90, 20], [112, 30]], 3.4, 1.4)
    ;[[32, 14], [50, 16], [68, 18], [86, 20], [102, 24]].forEach(([x, y], i) => {
      const tw = [[x, y], [x - 4 + i, y + 30], [x - 6 + i * 2, y + 60], [x - 4 + i * 2, y + 88 - i * 6]]
      s += P(smooth(tw, false), 'stroke-width="0.7"')
      const L = sample(tw, false, 6)
      L.forEach((p, k) => { if (k % 3 === 1) s += leaf(p, 90 + (k % 2 ? 30 : -30), 9, 1.6, { k: 'lance', vein: 0, thin: 1 }) })
    })
    return s
  },
  '0413': () => {
    let s = stem([[60, 112], [60, 64]], 2, 1.2) + leaf([60, 88], -150, 22, 12, { k: 'heart' }) + leaf([60, 84], -30, 22, 12, { k: 'heart' })
    const r = C.rng('lilac')
    for (let i = 0; i < 34; i++) {
      const a = r() * 6.28, rr = Math.sqrt(r())
      s += flower(60 + Math.cos(a) * 18 * rr, 40 + Math.sin(a) * 24 * rr, 3.2, 4, { k: 'round', center: 'dot', rot: r() * 90 })
    }
    return s
  },
  '0415': branch({ main: [[14, 40], [40, 50], [70, 52], [108, 44]], bw: 3, twigs: [[[40, 50], [40, 62]], [[80, 52], [82, 64]]], lk: 'heart', serr: 1, items: [['l', 24, 44, 220, 18, 9], ['l', 100, 46, -40, 18, 9], ['l', 60, 52, -80, 16, 8]], extra: () => {
    let s = ''
    ;[[40, 64], [82, 66]].forEach(([x, y]) => {
      s += `<path d="${smooth([[x, y], [x - 12, y + 8], [x - 10, y + 30], [x - 2, y + 40], [x + 2, y + 20]])}" ${PAPER}/>` + P(smooth([[x, y], [x - 12, y + 8], [x - 10, y + 30], [x - 2, y + 40], [x + 2, y + 20]]))
      s += `<path d="${smooth([[x, y], [x + 10, y + 6], [x + 10, y + 22], [x + 4, y + 28], [x + 1, y + 16]])}" ${PAPER}/>` + P(smooth([[x, y], [x + 10, y + 6], [x + 10, y + 22], [x + 4, y + 28], [x + 1, y + 16]]))
      s += P(smooth(ellipsePts(x + 0.6, y + 6, 4, 4, 0, 10)), PAPER) + H(hatch(ellipsePts(x + 0.6, y + 6, 3.4, 3.4, 0, 12), 45, 1.1))
      s += H(`M${x - 6} ${y + 12}q-2 12 2 22M${x + 6} ${y + 10}q1 8 -1 14`)
    })
    return s
  } }),
  '0416': () => stem([[60, 112], [60, 60]], 4, 3) + pinnate([60, 66], -150, 44, 4, 12, 4, { k: 'lance', odd: 1, serr: 0.6, splay: 50 }) + pinnate([60, 62], -30, 44, 4, 12, 4, { k: 'lance', odd: 1, serr: 0.6, splay: 50 }) + pinnate([60, 62], -92, 50, 4, 12, 4, { k: 'lance', odd: 1, serr: 0.6, splay: 50 }) + H('M58 70 l-4 -4M62 70 l4 -4'),
  '0420': () => {
    let s = P('M10 70q6 -3 12 0t12 0t12 0t12 0t12 0t12 0t12 0t12 0t12 0', 'stroke-width="0.7"') + H('M16 80h20M54 82h26M90 78h16M30 90h30')
    const r = C.rng('lemna')
    for (let i = 0; i < 22; i++) {
      const x = 16 + r() * 88, y = 60 + r() * 30, a = r() * 180
      s += `<path d="${smooth(ellipsePts(x, y, 4.4, 3, a, 10))}" ${PAPER}/>` + P(smooth(ellipsePts(x, y, 4.4, 3, a, 10)), 'stroke-width="0.8"') + P(`M${C.r1(x)} ${C.r1(y + 2)}l${C.r1(r() * 2 - 1)} ${C.r1(6 + r() * 6)}`, 'stroke-width="0.4"')
    }
    return s
  },
  '0421': () => flower(60, 50, 30, 7, { k: 'ruffle', layers: 3, center: 'stamens', ns: 24, cs: 0.22 }) + stem([[60, 76], [62, 112]], 2.4, 1.6) + pinnate([62, 96], -150, 26, 1, 10, 4, { k: 'ovate', odd: 1 }) + pinnate([62, 92], -30, 26, 1, 10, 4, { k: 'ovate', odd: 1 }),
  '0427': branch({ main: [[14, 96], [40, 80], [70, 72], [106, 64]], bw: 2, twigs: [[[46, 78], [44, 52]], [[80, 70], [86, 46]]], n: 8, k: 'round', layers: 2, center: 'dot', items: [['f', 44, 46, 10], ['f', 86, 40, 9], ['b', 104, 58, 3, -60]], extra: () => pinnate([30, 86], 110, 18, 2, 8, 3, { k: 'lance', odd: 1, serr: 0.8 }) + pinnate([66, 74], 80, 18, 2, 8, 3, { k: 'lance', odd: 1, serr: 0.8 }) }),
  // ——— 五月 ———
  '0501': () => {
    let s = stem([[60, 112], [60, 80]], 6, 5) + H('M58 86l4 0M58 92l4 0M58 98l4 0M58 104l4 0')
    ;[[-150, 46], [-110, 52], [-70, 52], [-30, 46], [-90, 40]].forEach(([a, l]) => { s += pinnate([60, 80], a, l, 6, 9, 2.6, { k: 'lance', vein: 0, splay: 70 }) })
    return s
  },
  '0502': () => stem([[20, 112], [50, 70], [80, 40]], 3, 1.2) + pinnate([50, 70], -160, 34, 3, 10, 3.4, { k: 'ovate', serr: 0.8, odd: 1 }) + pinnate([62, 58], -20, 30, 3, 9, 3, { k: 'ovate', serr: 0.8, odd: 1 }) + raceme([[80, 40], [86, 30], [96, 22]], 12, (p, a, i) => flower(p[0] + (i % 3 - 1) * 6, p[1] + (i % 2) * 4, 3.4, 5, { k: 'long', center: 'dot', rot: i * 30 }), { from: 0 }),
  '0503': branch({ main: [[40, 112], [52, 80], [60, 50]], bw: 3, twigs: [[[56, 60], [80, 44]]], lk: 'oblong', serr: 1, items: [['l', 60, 50, -120, 34, 9, { shade: 1 }], ['l', 60, 50, -60, 34, 9], ['l', 54, 72, 200, 30, 8], ['fr', 66, 60, 6.4], ['fr', 76, 54, 6.4], ['fr', 72, 66, 6], ['fr', 82, 62, 6], ['fr', 86, 50, 5.6]], fr: { calyx: 'top' } }),
  '0504': () => {
    const tulip = (x, y, s) => {
      const pts = [[x, y], [x - 10 * s, y - 6 * s], [x - 20 * s, y - 8 * s], [x - 22 * s, y - 24 * s], [x - 12 * s, y - 30 * s], [x - 4 * s, y - 38 * s], [x, y - 34 * s], [x + 4 * s, y - 38 * s], [x + 12 * s, y - 30 * s], [x + 22 * s, y - 24 * s], [x + 20 * s, y - 8 * s], [x + 10 * s, y - 6 * s]]
      const poly = sample(pts, true, 4)
      return `<path d="${polyD(poly)}" ${PAPER}/>` + P(polyD(poly)) + T(`M${x} ${y}L${x} ${C.r1(y - 34 * s)}`) + H(`M${x} ${C.r1(y - 10 * s)}L${C.r1(x - 18 * s)} ${C.r1(y - 14 * s)}M${x} ${C.r1(y - 10 * s)}L${C.r1(x + 18 * s)} ${C.r1(y - 14 * s)}M${x} ${C.r1(y - 20 * s)}L${C.r1(x - 18 * s)} ${C.r1(y - 24 * s)}M${x} ${C.r1(y - 20 * s)}L${C.r1(x + 18 * s)} ${C.r1(y - 24 * s)}`)
    }
    return tulip(60, 92, 1.6) + P('M60 92 L60 112')
  },
  '0505': () => {
    let s = stem([[60, 112], [58, 80], [52, 56], [44, 40]], 1.4, 0.8) + stem([[58, 80], [70, 60], [80, 46]], 1.2, 0.8)
    ;[[44, 36], [38, 40], [48, 32], [36, 32], [42, 28], [80, 42], [86, 46], [76, 38], [84, 36], [52, 46], [72, 54]].forEach(([x, y], i) => { s += flower(x, y, 3.6, 5, { k: 'round', center: 'dot', rot: i * 20 }) })
    s += leaf([58, 96], -150, 18, 5, { k: 'oblong' }) + leaf([58, 88], -30, 16, 5, { k: 'oblong' }) + P('M44 30 q2 -6 6 -6', 'stroke-width="0.6"')
    return s
  },
  '0507': () => {
    let s = stem([[60, 112], [60, 64]], 1.6, 1.2) + leaf([56, 112], -100, 64, 4, { k: 'linear', vein: 0 }) + leaf([64, 112], -80, 60, 4, { k: 'linear', vein: 0 })
    const cx = 60, cy = 50
    ;[-90, 30, 150].forEach((a) => { s += Pl.petal(cx, cy - 2, 18, a, 50, 'round') })
    ;[-30, 90, 210].forEach((a) => { s += Pl.petal(cx, cy, 26, a, 64, 'ruffle', false) })
    ;[-30, 90, 210].forEach((a) => { const p = pol(cx, cy, 8, a), q = pol(cx, cy, 18, a); s += P(`M${C.r1(p[0])} ${C.r1(p[1])}L${C.r1(q[0])} ${C.r1(q[1])}`, 'stroke-width="1.8"') + H(hatch(ellipsePts((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, 5, 3, a, 10), a + 60, 1.1)) })
    return s
  },
  '0509': () => flower(56, 46, 24, 6, { k: 'round', layers: 2, center: 'dot', rot: -70 }) + leaf([60, 70], 150, 30, 10, { k: 'oblong', shade: 1 }) + leaf([60, 70], 30, 30, 10, { k: 'oblong' }) + stem([[58, 64], [60, 112]], 2.2, 1.6) + bud(78, 26, 4, -60) + P('M70 46 L78 30', 'stroke-width="0.8"'),
  '0510': () => flower(60, 44, 26, 4, { k: 'round', center: 'dark', wide: 1.1, rot: -45 }) + P(smooth([[60, 64], [56, 86], [62, 112]], false), 'stroke-width="1.2"') + H('M58 74l-2 -1M57 82l-2 -1M58 92l2 -1') + bud(76, 72, 3.4, -120) + P('M60 90 Q70 84 74 76', 'stroke-width="0.8"') + leaf([60, 100], -150, 20, 6, { serr: 3 }),
  '0513': branch({ main: [[18, 112], [40, 84], [62, 62], [90, 40]], bw: 2.6, twigs: [[[48, 76], [30, 58]], [[70, 56], [100, 62]]], lk: 'oblong', items: [['l', 30, 58, -150, 14, 4.6], ['l', 62, 62, -60, 14, 4.6], ['l', 90, 40, -30, 14, 4.6], ['bell', 34, 56, 16, 6, -120, { k: 'tube', lobes: 6 }], ['bell', 92, 38, 18, 7, -60, { k: 'tube', lobes: 6 }], ['bell', 100, 58, 14, 6, -10, { k: 'tube', lobes: 6 }]], extra: () => flower(24, 38, 8, 6, { k: 'ruffle', center: 'stamens' }) + flower(88, 20, 9, 6, { k: 'ruffle', center: 'stamens' }) }),
  '0516': () => {
    let s = stem([[14, 100], [40, 86], [70, 80], [106, 70]], 1.4, 0.8) + P('M40 86 C36 78 44 74 40 68 M70 80 C66 70 76 68 72 60', 'stroke-width="0.6"')
    s += leaf([60, 82], -110, 26, 14, { k: 'heart', vein: 4 }) + leaf([94, 74], 20, 18, 10, { k: 'heart' })
    const cx = 34, cy = 54
    for (let i = 0; i < 5; i++) {
      const a = -90 + i * 72
      s += Pl.petal(cx, cy, 10, a, 50, 'round')
      let d = ''
      for (let k = -2; k <= 2; k++) { const p = pol(cx, cy, 10, a + k * 7); const q = pol(cx, cy, 20, a + k * 9); d += `M${C.r1(p[0])} ${C.r1(p[1])}Q${C.r1((p[0] + q[0]) / 2 + 2)} ${C.r1((p[1] + q[1]) / 2)} ${C.r1(q[0])} ${C.r1(q[1])}` }
      s += P(d, 'stroke-width="0.45"')
    }
    s += P(`M${cx} ${cy + 8}L40 86`, 'stroke-width="0.8"') + fruit(86, 98, 6, { calyx: 'top' })
    return s
  },
  '0521': herb({ stem: [[60, 112], [60, 70], [58, 40]], sw: 1.6, leaves: [[60, 106, -160, 30, 8, { k: 'lance', serr: 3 }], [60, 104, -20, 28, 8, { k: 'lance', serr: 3 }], [60, 80, -150, 18, 5, { serr: 2 }]], top: () => flower(50, 34, 10, 20, { k: 'teeth', center: 'dot' }) + flower(72, 40, 8, 18, { k: 'teeth', center: 'dot' }) + P('M58 46 L50 38 M60 50 L70 44', 'stroke-width="0.8"') }),
  '0526': herb({ stem: [[60, 112], [60, 70], [60, 30]], sw: 1.2, top: () => {
    let s = ''
    for (let i = 0; i < 6; i++) {
      const y = 100 - i * 10, sd = i % 2 ? 1 : -1
      const b = [60 + sd * 2, y]
      for (let k = 0; k < 4; k++) s += P(`M${b[0]} ${b[1]}l${sd * (6 + k * 4)} ${-4 - k * 3}`, 'stroke-width="0.5"') + P(`M${C.r1(b[0] + sd * (6 + k * 4))} ${C.r1(b[1] - 4 - k * 3)}l${sd * 3} -3M${C.r1(b[0] + sd * (6 + k * 4))} ${C.r1(b[1] - 4 - k * 3)}l${sd * 3} 2`, 'stroke-width="0.4"')
    }
    s += raceme([[60, 42], [61, 30], [60, 18]], 8, (p, a, i) => (i < 5 ? P(`M${C.r1(p[0])} ${C.r1(p[1])}l${i % 2 ? 7 : -7} -2`, 'stroke-width="0.9"') : flower(p[0] + (i % 2 ? 2 : -2), p[1], 2.2, 4, { center: 'dot' })))
    return s
  } }),
  // ——— 六月 ———
  '0601': () => {
    let s = P(smooth([[60, 112], [58, 80], [60, 50], [66, 18]], false), 'stroke-width="1.2"')
    const L = sample([[60, 112], [58, 80], [60, 50], [66, 18]], false, 8)
    L.forEach((p, i) => { if (i % 3 === 1 && i < L.length - 2) { const sd = i % 2 ? 1 : -1; for (let k = 0; k < 3; k++) { const q = [p[0] + sd * (6 + k * 6), p[1] - 2 - k * 3]; s += P(`M${C.r1(p[0])} ${C.r1(p[1])}L${C.r1(q[0])} ${C.r1(q[1])}`, 'stroke-width="0.5"') + `<path d="${smooth([[q[0], q[1]], pol(q[0], q[1], 5, -90 + sd * 30), pol(q[0], q[1], 6, -40 + sd * 50 + (sd < 0 ? 180 : 0)), pol(q[0], q[1], 5, 10 * sd + (sd < 0 ? 180 : 0))])}" ${PAPER}/>` + P(smooth([[q[0], q[1]], pol(q[0], q[1], 5, -90 + sd * 30), pol(q[0], q[1], 6, -40 + sd * 50 + (sd < 0 ? 180 : 0)), pol(q[0], q[1], 5, 10 * sd + (sd < 0 ? 180 : 0))]), 'stroke-width="0.6"') } } })
    return s
  },
  '0602': () => {
    let s = stem([[60, 112], [60, 72]], 2.4, 1.6) + leaf([60, 90], -160, 30, 14, { k: 'ovate', serr: 1.4, shade: 1 }) + leaf([60, 86], -20, 30, 14, { k: 'ovate', serr: 1.4 })
    const r = C.rng('hyd')
    for (let i = 0; i < 26; i++) { const a = r() * 6.28, rr = Math.sqrt(r()); s += flower(60 + Math.cos(a) * 24 * rr, 46 + Math.sin(a) * 20 * rr, 6, 4, { k: 'round', center: 'dot', rot: r() * 90 }) }
    return s
  },
  '0603': branch({ main: [[30, 112], [44, 82], [60, 54]], bw: 2.6, twigs: [[[50, 70], [80, 60]]], lk: 'obovate', items: [['l', 60, 54, -120, 30, 7], ['l', 60, 54, -60, 30, 7], ['l', 44, 82, 200, 26, 6], ['fr', 74, 72, 7, { k: 'bumpy' }], ['fr', 86, 66, 6.6, { k: 'bumpy' }], ['fr', 80, 82, 6, { k: 'bumpy' }]], extra: () => P('M80 60 L74 65 M80 60 L86 59 M80 60 L80 76', 'stroke-width="0.8"') }),
  '0604': () => {
    let s = ''
    ;[[-100, 0], [-90, 4], [-80, -4], [-95, 8], [-86, -8]].forEach(([a], i) => {
      const base = [60 + (i - 2) * 2, 112], tip = pol(base[0], base[1], 90 - i * 4, a)
      s += P(`M${base[0]} ${base[1]}L${C.r1(tip[0])} ${C.r1(tip[1])}`, 'stroke-width="0.8"')
      for (let k = 0; k < 8; k++) { const p = pol(base[0], base[1], 90 - i * 4 - k * 3.4, a); s += `<path d="${smooth(ellipsePts(p[0], p[1], 1.6, 2.4, a, 8))}" ${PAPER}/>` + P(smooth(ellipsePts(p[0], p[1], 1.6, 2.4, a, 8)), 'stroke-width="0.6"') }
    })
    return s + P('M50 112 C52 106 68 106 70 112', 'stroke-width="1.6"')
  },
  '0607': herb({ stem: [[60, 112], [60, 70], [60, 22]], sw: 1.6, leaves: [[60, 100, -160, 26, 9, { k: 'oblong', vein: 6 }], [60, 98, -20, 26, 9, { k: 'oblong', vein: 6 }], [60, 80, -150, 18, 7, { k: 'oblong', vein: 4 }], [60, 78, -30, 18, 7, { k: 'oblong', vein: 4 }]], top: () => raceme([[60, 60], [60, 40], [60, 22]], 8, (p, a, i) => bell(p[0], p[1], 7, 3, i % 2 ? -30 : -150, { k: 'tube', lobes: 2 })) + H(hatch(sample([[48, 92], [56, 88], [60, 100], [52, 104]], true, 3), 30, 1.2)) }),
  '0609': () => {
    let s = ''
    ;[[-100, 96], [-92, 104], [-84, 90], [-108, 80], [-76, 74]].forEach(([a, l], i) => { s += leaf([56 + i * 2, 114], a, l, 3.4, { k: 'linear', vein: 0 }) })
    s += P(smooth([[70, 70], [78, 46], [80, 38]], false), 'stroke-width="5"') + P(smooth([[70, 70], [78, 46], [80, 38]], false), 'stroke="#FBF7EE" stroke-width="3.4"')
    let d = ''
    for (let i = 0; i < 9; i++) d += `M${C.r1(70 + i * 1.1 - 2)} ${C.r1(68 - i * 3.4)}h4`
    return s + H(d)
  },
  '0610': herb({ stem: [[60, 112], [60, 70], [60, 22]], sw: 1.6, top: () => {
    let s = ''
    ;[[96, -150], [92, -30], [80, -150], [76, -30], [62, -150], [58, -30], [44, -140], [40, -40]].forEach(([y, a], i) => { s += palmate(60 + Math.cos(rad(a)) * 14, y + Math.sin(rad(a)) * 6, 13 - i * 0.6, 5, { deep: 0.6, spread: 120, petiole: 0, taper: 0.15 }).replace(/<path d="M\d[^"]*L[^"]*"\/>$/, '') })
    return s
  } }),
  '0612': () => {
    let s = ''
    ;[[-110, 90], [-95, 98], [-80, 92], [-125, 70], [-60, 72]].forEach(([a, l]) => {
      const base = [60, 112], tip = pol(60, 112, l, a)
      s += P(smooth([base, pol(60, 112, l * 0.5, a + 3), tip], false), 'stroke-width="0.9"')
      for (let k = 0.12; k < 0.96; k += 0.06) {
        const p = pol(60, 112, l * k, a)
        const sz = 5 * (1 - Math.abs(k - 0.5)) + 1
        s += Pl.petal(p[0], p[1], sz, a - 80, 60, 'round') + Pl.petal(p[0], p[1], sz, a + 80, 60, 'round')
      }
    })
    return s
  },
  '0614': branch({ main: [[30, 112], [44, 86], [56, 56]], bw: 2.4, twigs: [[[50, 70], [74, 60]]], lk: 'lance', items: [['l', 56, 56, -130, 30, 7], ['l', 56, 56, -70, 28, 7], ['l', 44, 86, 200, 26, 6], ['fr', 70, 74, 7, { k: 'bumpy' }], ['fr', 84, 70, 7, { k: 'bumpy' }], ['fr', 78, 86, 6.6, { k: 'bumpy' }], ['fr', 92, 84, 6, { k: 'bumpy' }]], extra: () => P('M74 60 L70 67 M74 60 L84 63 M74 60 L78 79 M74 60 L90 78', 'stroke-width="0.7"') }),
  '0628': branch({ main: [[14, 30], [40, 40], [70, 46], [104, 40]], bw: 2.4, twigs: [[[56, 44], [60, 62]], [[86, 44], [92, 62]]], items: [['bell', 60, 62, 26, 11, 80, { k: 'trumpet', shade: 1 }], ['bell', 92, 62, 24, 10, 60, { k: 'trumpet' }], ['bell', 40, 42, 22, 9, 110, { k: 'trumpet' }]], extra: () => pinnate([20, 32], 60, 24, 3, 8, 3, { k: 'lance', serr: 0.8, odd: 1 }) }),
  // ——— 七月 ———
  '0701': () => {
    let s = stem([[60, 112], [62, 70], [66, 30]], 1.2, 0.8) + stem([[60, 112], [52, 88], [48, 70]], 1.2, 0.8)
    s += leaf([48, 70], -150, 18, 5, { k: 'lance' }) + leaf([48, 70], -90, 20, 5, { k: 'lance' }) + leaf([48, 70], -30, 18, 5, { k: 'lance' })
    s += `<path d="${smooth([[64, 60], [58, 44], [62, 30], [70, 26], [70, 44], [68, 60]])}" ${PAPER}/>` + P(smooth([[64, 60], [58, 44], [62, 30], [70, 26], [70, 44], [68, 60]])) + H(hatch(sample([[64, 60], [58, 44], [62, 30], [66, 40]], true, 4), 60, 1.4))
    s += P('M68 28 C76 14 84 10 92 6', 'stroke-width="0.8"') + `<circle cx="60" cy="110" r="5" ${PAPER}/>` + ring(60, 110, 5)
    return s
  },
  '0702': () => ATLAS.lotus + P('M10 110q6 -3 12 0t12 0t12 0t12 0t12 0t12 0t12 0t12 0t12 0', 'stroke-width="0.7"'),
  '0704': () => {
    let s = stem([[60, 112], [60, 64]], 1.6, 1.2) + leaf([60, 100], -150, 20, 4, { k: 'lance', vein: 0 }) + leaf([60, 96], -30, 18, 4, { k: 'lance', vein: 0 })
    s += flower(60, 46, 26, 9, { k: 'long', center: 'none', wide: 0.6 })
    ;[[60, 46], [54, 40], [66, 40], [52, 50], [68, 50], [60, 54]].forEach(([x, y]) => { s += `<circle cx="${x}" cy="${y}" r="4" ${PAPER}/>` + ring(x, y, 4, 0.8) + H(hatch(ellipsePts(x, y, 3.4, 3.4, 0, 10), 30, 1.1)) })
    let f = ''
    const r = C.rng('edel')
    for (let i = 0; i < 40; i++) { const a = r() * 6.28, rr = 8 + r() * 16; f += `M${C.r1(60 + Math.cos(a) * rr)} ${C.r1(46 + Math.sin(a) * rr)}l${C.r1(r() * 2 - 1)} ${C.r1(r() * 2 - 1)}` }
    return s + H(f)
  },
  '0705': () => {
    let s = `<path d="${smooth(ellipsePts(60, 84, 40, 12, 0, 20))}" ${PAPER}/>` + P(smooth(ellipsePts(60, 84, 40, 12, 0, 20))) + P('M60 84 L96 80') + H(hatch(ellipsePts(60, 84, 38, 10, 0, 20), 10, 3))
    s += flower(56, 64, 18, 10, { k: 'point', layers: 2, center: 'stamens', ns: 16, rot: -90 }).replace(/<\/?g[^>]*>/g, '')
    return s + P('M10 98q6 -3 12 0t12 0t12 0t12 0t12 0t12 0t12 0t12 0t12 0', 'stroke-width="0.7"')
  },
  '0707': branch({ main: [[14, 96], [40, 80], [70, 72], [106, 66]], bw: 2.4, twigs: [[[40, 80], [36, 56]], [[76, 70], [80, 46]]], items: [], extra: () => {
    let s = ''
    ;[[36, 50], [80, 40], [100, 60]].forEach(([x, y]) => {
      let d = ''
      for (let i = 0; i < 30; i++) { const a = -170 + i * 5.6; const p = pol(x, y + 10, 18, a); d += `M${x} ${y + 10}L${C.r1(p[0])} ${C.r1(p[1])}`; s += dot(p[0], p[1], 0.6) }
      s += P(d, 'stroke-width="0.45"')
    })
    return s + pinnate([50, 78], 110, 30, 4, 10, 2, { k: 'linear', vein: 0, splay: 80 }) + pinnate([90, 68], 70, 26, 4, 9, 2, { k: 'linear', vein: 0, splay: 80 })
  } }),
  '0709': herb({ stem: [[60, 112], [60, 70], [60, 26]], sw: 3, leaves: [[60, 96, -150, 26, 6, { k: 'lance', serr: 1.4 }], [60, 90, -30, 26, 6, { k: 'lance', serr: 1.4 }], [60, 68, -150, 22, 5, { serr: 1.4 }], [60, 64, -30, 22, 5, { serr: 1.4 }], [60, 40, -120, 18, 4, { serr: 1.2 }]], top: () => flower(46, 58, 8, 5, { k: 'heart', center: 'dot' }) + flower(76, 76, 8, 5, { k: 'heart', center: 'dot' }) + flower(72, 48, 7, 5, { k: 'heart', center: 'dot' }) + fruit(44, 82, 3, { k: 'berry' }).replace('<circle', '<ellipse rx="3" ry="6"').replace(/ r="3"/, '') }),
  '0713': () => flower(58, 50, 26, 5, { k: 'round', center: 'stamens', rot: -50, cs: 0.2 }) + P('M58 50 L64 30', 'stroke-width="1.4"') + dot(64, 30, 1.6) + H(hatch(ellipsePts(58, 50, 6, 6, 0, 12), 45, 1.2)) + leaf([60, 76], 150, 22, 10, { k: 'ovate', serr: 1.4 }) + stem([[60, 74], [62, 112]], 2, 1.4) + bud(84, 82, 4, -50),
  '0716': herb({ stem: [[60, 112], [60, 70], [62, 36]], sw: 1.6, leaves: [[56, 112, -110, 60, 4, { k: 'linear', vein: 0 }], [64, 112, -70, 56, 4, { k: 'linear', vein: 0 }], [60, 112, -140, 40, 3.6, { k: 'linear', vein: 0 }]], top: () => bell(62, 36, 30, 16, -60, { k: 'funnel', lobes: 6, shade: 1 }) + bud(54, 30, 4, -120) + P('M60 46 L56 34', 'stroke-width="0.8"') }),
  '0730': () => {
    let s = stem([[60, 112], [60, 76]], 3, 2.4) + leaf([60, 86], -165, 40, 12, { k: 'oblong', shade: 1 }) + leaf([60, 84], -15, 40, 12, { k: 'oblong' })
    ;[-150, -110, -70, -30].forEach((a, i) => { s += Pl.petal(60, 66, 30, a, 46, 'round', i % 3 === 0) })
    ;[-125, -90, -55].forEach((a) => { s += Pl.petal(60, 66, 22, a, 40, 'round') })
    return s + `<path d="${smooth(ellipsePts(60, 54, 4.4, 8, 0, 10))}" ${PAPER}/>` + P(smooth(ellipsePts(60, 54, 4.4, 8, 0, 10))) + H('M57 50h6M57 54h6M57 58h6')
  },
  // ——— 八月 ———
  '0801': herb({ stem: [[60, 112], [60, 70], [60, 46]], sw: 1.4, leaves: [[60, 92, -150, 18, 6, { k: 'oblong' }], [60, 88, -30, 18, 6, { k: 'oblong' }]], top: () => {
    let s = ''
    ;[[60, 32, 12], [38, 52, 9], [84, 50, 9]].forEach(([x, y, r]) => {
      s += `<circle cx="${x}" cy="${y}" r="${r}" ${PAPER}/>` + ring(x, y, r)
      for (let i = 0; i < r * 2.6; i++) { const rg = C.rng('g' + x + i); const a = rg() * 6.28, q = Math.sqrt(rg()) * r * 0.86; s += P(`M${C.r1(x + Math.cos(a) * q)} ${C.r1(y + Math.sin(a) * q)}l1.4 -1.4l1.4 1.4`, 'stroke-width="0.5"') }
    })
    return s + P('M60 46 L60 44 M60 60 L40 60 M60 60 L82 58', 'stroke-width="0.8"')
  } }),
  '0804': herb({ stem: [[60, 112], [58, 70], [62, 40]], sw: 1.2, leaves: [[58, 90, -150, 36, 3, { k: 'linear', vein: 0 }], [60, 76, -30, 30, 3, { k: 'linear', vein: 0 }]], top: () => {
    let s = `<path d="${smooth([[62, 42], [58, 30], [60, 14], [66, 8], [68, 20], [66, 34]])}" ${PAPER}/>` + P(smooth([[62, 42], [58, 30], [60, 14], [66, 8], [68, 20], [66, 34]]))
    let d = ''
    const r = C.rng('setaria')
    for (let i = 0; i < 50; i++) { const y = 10 + r() * 32, x = 60 + r() * 8 - (y < 20 ? 0 : 1); d += `M${C.r1(x)} ${C.r1(y)}l${C.r1(r() * 8 - 4)} ${C.r1(-r() * 4)}` }
    return s + P(d, 'stroke-width="0.4"')
  } }),
  '0805': () => {
    let s = `<circle cx="60" cy="62" r="46" ${PAPER}/>` + ring(60, 62, 46) + ring(60, 62, 42, 0.7)
    let d = ''
    for (let i = 0; i < 18; i++) {
      const a = (i * 360) / 18
      const p = pol(60, 62, 42, a)
      d += `M60 62L${C.r1(p[0])} ${C.r1(p[1])}`
      const q = pol(60, 62, 22, a), r1 = pol(60, 62, 34, a - 10), r2 = pol(60, 62, 34, a + 10)
      d += `M${C.r1(q[0])} ${C.r1(q[1])}L${C.r1(r1[0])} ${C.r1(r1[1])}M${C.r1(q[0])} ${C.r1(q[1])}L${C.r1(r2[0])} ${C.r1(r2[1])}`
    }
    s += P(d, 'stroke-width="0.7"')
    let c = ''
    for (let k = 12; k < 42; k += 6) c += `M${60 + k} 62A${k} ${k} 0 1 1 ${60 + k - 0.01} 61.9`
    s += H(c) + ring(60, 62, 3)
    return s
  },
  '0808': () => {
    let s = P(smooth([[20, 112], [30, 80], [24, 56], [40, 36], [60, 30], [80, 40], [96, 30], [106, 14]], false), 'stroke-width="1"')
    s += leaf([30, 80], 170, 20, 14, { k: 'heart' }) + leaf([60, 30], -80, 18, 12, { k: 'heart' }) + leaf([96, 30], 40, 16, 11, { k: 'heart' })
    s += bell(40, 38, 30, 18, 120, { k: 'funnel', lobes: 5 }) + bell(80, 42, 24, 14, 60, { k: 'funnel', lobes: 5, shade: 1 }) + bud(106, 16, 3, -60)
    return s
  },
  '0813': herb({ stem: [[30, 112], [44, 86], [58, 66], [62, 50]], sw: 1.4, leaves: [[44, 86, -150, 24, 6, { k: 'lance' }], [58, 66, -10, 22, 6, { k: 'lance' }]], top: () => {
    let s = `<path d="${smooth([[56, 60], [62, 50], [74, 50], [80, 58], [68, 62]])}" ${PAPER}/>` + P(smooth([[56, 60], [62, 50], [74, 50], [80, 58], [68, 62]]))
    s += Pl.petal(66, 46, 14, -140, 80, 'round', true) + Pl.petal(66, 46, 14, -40, 80, 'round', true) + Pl.petal(66, 48, 6, 90, 50, 'round')
    s += P('M66 48 C64 58 60 62 56 66 M66 48 C70 58 74 62 78 64', 'stroke-width="0.6"') + dot(56, 66, 1) + dot(78, 64, 1)
    return s
  } }),
  '0816': () => {
    let s = P('M10 70q6 -3 12 0t12 0t12 0t12 0t12 0t12 0t12 0t12 0t12 0', 'stroke-width="0.7"')
    for (let i = 0; i < 9; i++) {
      const a = (i * 360) / 9
      const p = pol(60, 46, 18, a)
      const pts = [[60, 46], pol(p[0], p[1], 8, a - 60), pol(p[0], p[1], 10, a), pol(p[0], p[1], 8, a + 60)]
      s += `<path d="${polyD(sample(pts, true, 3, 0.2))}" ${PAPER}/>` + P(polyD(sample(pts, true, 3, 0.2)), 'stroke-width="0.8"')
    }
    // 菱角
    s += `<path d="${smooth([[34, 96], [46, 90], [60, 92], [74, 90], [86, 96], [74, 100], [60, 104], [46, 100]])}" ${PAPER}/>` + P(smooth([[34, 96], [46, 90], [60, 92], [74, 90], [86, 96], [74, 100], [60, 104], [46, 100]])) + P('M34 96 L24 92 M86 96 L96 92 M60 92 L60 86') + H(hatch(sample([[46, 98], [60, 100], [74, 98], [60, 104]], true, 3), 20, 1.4))
    return s
  },
  '0820': () => {
    let s = `<path d="${smooth(ellipsePts(50, 84, 32, 10, 0, 20))}" ${PAPER}/>` + P(smooth(ellipsePts(50, 84, 32, 10, 0, 20))) + P('M50 84 L78 80') + H(hatch(ellipsePts(50, 84, 30, 8, 0, 20), 10, 3))
    s += P('M80 92 C82 80 80 64 76 54', 'stroke-width="1.2"') + flower(76, 46, 12, 5, { k: 'round', center: 'disc', cs: 0.36, wide: 1.1 })
    return s + P('M10 98q6 -3 12 0t12 0t12 0t12 0t12 0t12 0t12 0t12 0t12 0', 'stroke-width="0.7"')
  },
  '0828': () => {
    let s = stem([[60, 112], [60, 64]], 2, 1.2) + leaf([60, 92], -160, 18, 8, { k: 'ovate' }) + leaf([60, 88], -20, 18, 8, { k: 'ovate' })
    const r = C.rng('lager')
    for (let i = 0; i < 16; i++) { const a = r() * 6.28, rr = Math.sqrt(r()); s += flower(60 + Math.cos(a) * 20 * rr, 40 + Math.sin(a) * 24 * rr, 6, 6, { k: 'ruffle', center: 'stamens', ns: 8, rot: r() * 60 }) }
    return s
  },
  '0830': herb({ stem: [[60, 112], [60, 70]], sw: 2.4, leaves: [[60, 96, -150, 24, 8, { k: 'ovate' }], [60, 92, -30, 22, 7, { k: 'ovate' }]], top: () => {
    const pts = []
    for (let i = 0; i <= 16; i++) { const x = 32 + i * 3.5, w = Math.sin((i / 16) * Math.PI); pts.push([x, 60 - w * 26 + (i % 2 ? 3 : -2)]) }
    const crest = sample([[34, 70], ...pts, [88, 70], [60, 76]], true, 2, 0.3)
    let s = `<path d="${polyD(crest)}" ${PAPER}/>` + P(polyD(crest))
    let d = ''
    for (let i = 0; i < 16; i++) d += `M${C.r1(34 + i * 3.5)} 72Q${C.r1(36 + i * 3.5)} 60 ${C.r1(pts[i][0])} ${C.r1(pts[i][1] + 4)}`
    return s + H(d)
  } }),
  // ——— 九月 ———
  '0901': herb({ stem: [[60, 112], [58, 80], [60, 50]], sw: 1.2, top: () => flower(60, 40, 22, 8, { k: 'teeth', center: 'disc', cs: 0.24 }) + bud(84, 74, 3, -60) + P('M58 86 Q74 82 84 76', 'stroke-width="0.7"') + pinnate([58, 96], -150, 22, 3, 8, 1, { k: 'linear', vein: 0, splay: 60 }) + pinnate([58, 90], -30, 20, 3, 8, 1, { k: 'linear', vein: 0, splay: 60 }) }),
  '0902': () => {
    let s = stem([[50, 112], [52, 70], [62, 40], [80, 28]], 1.6, 0.8) + leaf([51, 96], -120, 44, 3, { k: 'linear', vein: 0 })
    s += raceme([[62, 40], [80, 28], [96, 40], [100, 64]], 6, (p, a, i) => {
      const br = [[p[0], p[1]], [p[0] + 6, p[1] + 10], [p[0] + 4, p[1] + 24]]
      let t = P(smooth(br, false), 'stroke-width="0.5"')
      sample(br, false, 3).forEach((q, k) => { if (k % 2) t += `<path d="${smooth(ellipsePts(q[0] + 2, q[1], 1.6, 3, 20, 8))}" ${PAPER}/>` + P(smooth(ellipsePts(q[0] + 2, q[1], 1.6, 3, 20, 8)), 'stroke-width="0.6"') })
      return t
    }, { from: 0.2 })
    return s
  },
  '0903': () => {
    let s = leaf([60, 70], -150, 40, 12, { k: 'oblong', serr: 2.4, vein: 8 }) + leaf([60, 70], -30, 40, 12, { k: 'oblong', serr: 2.4, vein: 8 })
    s += `<circle cx="60" cy="84" r="20" ${PAPER}/>`
    let d = ''
    for (let i = 0; i < 90; i++) { const rg = C.rng('chest' + i); const a = rg() * 6.28, q = 10 + rg() * 11; const p = pol(60, 84, q, (a * 180) / Math.PI); d += `M${C.r1(p[0])} ${C.r1(p[1])}l${C.r1(Math.cos(a) * 5)} ${C.r1(Math.sin(a) * 5)}` }
    s += P(d, 'stroke-width="0.5"')
    s += `<path d="${smooth([[50, 82], [54, 72], [62, 70], [66, 80], [60, 90]])}" ${PAPER}/>` + P(smooth([[50, 82], [54, 72], [62, 70], [66, 80], [60, 90]])) + H(hatch(sample([[50, 82], [54, 72], [62, 70], [66, 80], [60, 90]], true, 3), 40, 1.3))
    return s
  },
  '0904': () => {
    let s = ''
    ;[[-100, 80], [-84, 70], [-114, 64]].forEach(([a, l], i) => {
      const tip = pol(60, 112, l, a)
      s += P(`M60 112L${C.r1(tip[0])} ${C.r1(tip[1])}`, 'stroke-width="0.8"')
      s += `<path d="${smooth(ellipsePts(tip[0], tip[1] - 8, 6, 11, a + 90, 12))}" ${PAPER}/>` + P(smooth(ellipsePts(tip[0], tip[1] - 8, 6, 11, a + 90, 12)), 'stroke-width="0.9"')
      let d = ''
      const r = C.rng('lag' + i)
      for (let k = 0; k < 30; k++) { const aa = r() * 6.28, q = Math.sqrt(r()); d += `M${C.r1(tip[0] + Math.cos(aa) * 5 * q)} ${C.r1(tip[1] - 8 + Math.sin(aa) * 10 * q)}l${C.r1(r() * 3 - 1.5)} ${C.r1(-r() * 3)}` }
      s += P(d, 'stroke-width="0.35"')
    })
    return s + leaf([58, 112], -150, 22, 2.4, { k: 'linear', vein: 0 })
  },
  '0905': branch({ main: [[20, 112], [40, 84], [60, 62], [86, 40]], bw: 2.6, twigs: [[[48, 76], [72, 78]]], lk: 'ovate', serr: 1.6, items: [['l', 60, 62, -100, 24, 12, { vein: 3 }], ['l', 86, 40, -40, 22, 11], ['fr', 66, 86, 6, { calyx: 'star' }], ['fr', 78, 82, 6, { calyx: 'star' }], ['fr', 72, 94, 5.6, { calyx: 'star' }], ['fr', 84, 92, 5.6, { calyx: 'star' }]], extra: () => H('M64 84l1 1M77 80l1 1M71 92l1 1M83 90l1 1') }),
  '0906': () => {
    let s = stem([[60, 112], [60, 64]], 2, 1.4)
    for (let i = 0; i < 4; i++) {
      const a = -135 + i * 90
      const p = pol(60, 52, 10, a)
      s += `<path d="${smooth([[60, 60], pol(60, 60, 14, a - 40), pol(60, 60, 14, a + 40)])}" ${PAPER}/>` + P(smooth([[60, 60], pol(60, 60, 14, a - 40), pol(60, 60, 14, a + 40)]))
    }
    const r = C.rng('cotton')
    ;[[48, 40], [72, 40], [60, 28], [52, 54], [68, 54]].forEach(([x, y]) => {
      s += `<circle cx="${x}" cy="${y}" r="11" ${PAPER}/>`
      let d = ''
      for (let k = 0; k < 14; k++) { const a = r() * 6.28; d += `M${C.r1(x + Math.cos(a) * 9)} ${C.r1(y + Math.sin(a) * 9)}q${C.r1(r() * 4 - 2)} ${C.r1(r() * 4 - 2)} ${C.r1(Math.cos(a + 1) * 3)} ${C.r1(Math.sin(a + 1) * 3)}` }
      s += P(smooth(ellipsePts(x, y, 11, 10.4, 0, 14)), 'stroke-width="0.8"') + H(d)
    })
    return s
  },
  '0907': () => flower(58, 48, 26, 5, { k: 'round', center: 'stamens', rot: -54, layers: 2 }) + palmate(78, 92, 18, 5, { deep: 0.3, petiole: 10 }) + stem([[58, 70], [60, 112]], 2, 1.4),
  '0909': herb({ stem: [[60, 112], [60, 70], [60, 50]], sw: 1.4, leaves: [[60, 96, -160, 20, 6, { k: 'lance' }], [60, 94, -20, 20, 6, { k: 'lance' }], [60, 76, -160, 18, 5, { k: 'lance' }], [60, 74, -20, 18, 5, { k: 'lance' }]], top: () => bell(54, 50, 26, 10, -100, { k: 'bell', lobes: 5, shade: 1 }) + bell(70, 54, 22, 9, -70, { k: 'bell', lobes: 5 }) }),
  '0910': () => {
    let s = P(smooth([[60, 112], [56, 80], [50, 54], [40, 40]], false), 'stroke-width="1.2"') + P(smooth([[56, 80], [72, 60], [86, 44]], false), 'stroke-width="1"')
    s += leaf([60, 100], -10, 36, 22, { k: 'heart', vein: 5, serr: 1.2 })
    ;[[40, 38], [86, 42], [50, 52], [78, 56]].forEach(([x, y], i) => { s += flower(x, y, 7, 4, { k: 'round', center: 'stamens', ns: 8, rot: -45 + i * 10, wide: 0.7 }) })
    return s
  },
  '0915': branch({ main: [[18, 112], [40, 86], [62, 62], [90, 36]], bw: 3, twigs: [[[48, 76], [30, 56]], [[70, 54], [98, 62]]], lk: 'oblong', serr: 0.6, items: [['l', 30, 56, -140, 26, 7], ['l', 62, 62, -80, 26, 7], ['l', 90, 36, -40, 26, 7], ['l', 98, 62, 20, 24, 7]], extra: () => {
    let s = ''
    ;[[40, 70], [52, 62], [72, 50], [84, 46], [62, 72], [80, 62]].forEach(([x, y], i) => { s += flower(x, y, 3.4, 4, { k: 'round', center: 'dot', rot: i * 20 }) + flower(x + 4, y + 3, 3, 4, { k: 'round', center: 'dot', rot: i * 30 }) + flower(x - 3, y + 4, 3, 4, { k: 'round', center: 'dot' }) })
    return s
  } }),
  '0921': () => {
    let s = P('M60 112 C60 80 62 50 64 34', 'stroke-width="1.2"') + leaf([60, 96], -150, 40, 3, { k: 'linear', vein: 0 }) + leaf([61, 82], -40, 36, 3, { k: 'linear', vein: 0 })
    for (let i = 0; i < 9; i++) {
      const a = -100 + (i - 4) * 9
      const b = [64, 34], t = pol(64, 34, 34 - Math.abs(i - 4) * 2, a)
      s += P(smooth([b, pol(64, 34, 14, a + 6), t], false), 'stroke-width="0.6"')
      let d = ''
      for (let k = 0.3; k < 1; k += 0.12) { const p = pol(64, 34, (34 - Math.abs(i - 4) * 2) * k, a + 3); d += `M${C.r1(p[0])} ${C.r1(p[1])}l-3 -2M${C.r1(p[0])} ${C.r1(p[1])}l3 -2` }
      s += P(d, 'stroke-width="0.35"')
    }
    return s
  },
  '0923': herb({ stem: [[60, 112], [60, 70], [60, 54]], sw: 1.6, ground: true, top: () => {
    let s = ''
    for (let j = 0; j < 5; j++) {
      const a = -90 + (j - 2) * 44
      const c = pol(60, 54, 8, a)
      for (let i = 0; i < 6; i++) s += Pl.petal(c[0], c[1], 9, a - 70 + i * 28, 20, 'narrow')
      let d = ''
      for (let i = 0; i < 6; i++) { const t = pol(c[0], c[1], 26, a - 25 + i * 10); d += `M${C.r1(c[0])} ${C.r1(c[1])}Q${C.r1(pol(c[0], c[1], 14, a - 25 + i * 10 - 10)[0])} ${C.r1(pol(c[0], c[1], 14, a - 25 + i * 10 - 10)[1])} ${C.r1(t[0])} ${C.r1(t[1])}`; s += dot(t[0], t[1], 0.8) }
      s += P(d, 'stroke-width="0.5"')
    }
    return s
  } }),
  '0924': branch({ main: [[20, 112], [40, 84], [62, 62], [86, 40]], bw: 3, twigs: [[[50, 74], [72, 80]]], lk: 'ovate', items: [['l', 62, 62, -100, 24, 10], ['l', 86, 40, -40, 22, 9], ['l', 40, 84, 200, 20, 8], ['fr', 76, 90, 12], ['fr', 54, 92, 10]], extra: () => H('M74 82l1 0.4M78 86l1 0.4M72 94l1 0.4M80 96l1 0.4M52 86l1 0.4M56 96l1 0.4') }),
  '0929': () => {
    let s = leaf([60, 60], -150, 34, 12, { k: 'ovate' }) + leaf([60, 60], -30, 34, 12, { k: 'ovate' }) + leaf([60, 60], -90, 30, 11, { k: 'ovate' })
    s += `<path d="${smooth(ellipsePts(60, 86, 18, 20, 0, 20))}" ${PAPER}/>` + P(smooth(ellipsePts(60, 86, 18, 20, 0, 20))) + P('M60 66 L60 106', 'stroke-width="1.4"')
    let d = ''
    const r = C.rng('walnut')
    for (let i = 0; i < 26; i++) { const x = 44 + r() * 32, y = 70 + r() * 32; d += `M${C.r1(x)} ${C.r1(y)}q${C.r1(r() * 6 - 3)} ${C.r1(r() * 4)} ${C.r1(r() * 6 - 3)} ${C.r1(r() * 6)}` }
    return s + P(d, 'stroke-width="0.6"')
  },
  // ——— 十月 ———
  '1002': () => palmate(60, 56, 40, 7, { deep: 0.72, spread: 300, serr: 1, petiole: 24, taper: 0.05, shade: 1 }),
  '1003': () => {
    let s = `<path d="${smooth(ellipsePts(60, 78, 46, 14, 0, 24))}" ${PAPER}/>` + P(smooth(ellipsePts(60, 78, 46, 14, 0, 24))) + H(hatch(ellipsePts(60, 78, 44, 12, 0, 24), 10, 3.2))
    let d = ''
    for (let i = 0; i < 40; i++) { const rg = C.rng('eur' + i); d += `M${C.r1(20 + rg() * 80)} ${C.r1(70 + rg() * 16)}l1 -2.4` }
    s += P(d, 'stroke-width="0.6"')
    s += P('M60 74 C60 60 62 48 64 40', 'stroke-width="1.6"')
    s += `<path d="${smooth([[56, 42], [60, 22], [68, 22], [72, 40], [64, 46]])}" ${PAPER}/>` + P(smooth([[56, 42], [60, 22], [68, 22], [72, 40], [64, 46]]))
    let e = ''
    for (let i = 0; i < 26; i++) { const rg = C.rng('eu' + i); const a = rg() * 6.28; e += `M${C.r1(64 + Math.cos(a) * 8)} ${C.r1(34 + Math.sin(a) * 11)}l${C.r1(Math.cos(a) * 3)} ${C.r1(Math.sin(a) * 3)}` }
    return s + P(e, 'stroke-width="0.5"') + P('M60 22 l-2 -6 M64 21 l0 -7 M68 22 l2 -6')
  },
  '1005': () => stem([[60, 112], [60, 70]], 2, 1.6) + pinnate([60, 70], -90, 56, 5, 14, 3.4, { k: 'lance', splay: 60 }) + H(hatch(ellipsePts(48, 40, 8, 3, -40, 12), 50, 1.4)),
  '1006': () => leaf([60, 104], -90, 70, 34, { k: 'round', vein: 6, shade: 1 }) + P('M60 104 L60 114'),
  '1008': branch({ main: [[18, 112], [40, 84], [62, 60]], bw: 2.6, twigs: [[[52, 70], [76, 62]]], items: [], extra: () => pinnate([62, 60], -60, 40, 3, 12, 5, { k: 'ovate', odd: 1, vein: 3 }) + (() => { let s = ''; for (let i = 0; i < 14; i++) { const rg = C.rng('evo' + i); s += fruit(70 + rg() * 26, 66 + rg() * 20, 3, { k: 'berry' }) + P(`M${C.r1(70 + rg() * 26)} ${C.r1(66 + rg() * 20)}l1 1`, 'stroke-width="0.5"') } return s })() }),
  '1010': () => {
    let s = P('M60 112 C58 80 60 50 64 30', 'stroke-width="1.4"') + leaf([59, 94], -150, 38, 3.4, { k: 'linear', vein: 0 }) + leaf([60, 80], -30, 34, 3.4, { k: 'linear', vein: 0 }) + leaf([62, 64], -150, 30, 3, { k: 'linear', vein: 0 })
    const L = sample([[64, 30], [70, 18], [82, 10], [94, 12]], false, 6)
    L.forEach((p, i) => { s += P(`M${C.r1(p[0])} ${C.r1(p[1])}l${C.r1(-6 + i * 0.4)} ${C.r1(6 - i * 0.3)}M${C.r1(p[0])} ${C.r1(p[1])}l${C.r1(4)} ${C.r1(8 - i * 0.3)}M${C.r1(p[0])} ${C.r1(p[1])}l${C.r1(-2)} ${C.r1(9)}`, 'stroke-width="0.4"') })
    return s + P(smooth([[64, 30], [70, 18], [82, 10], [94, 12]], false), 'stroke-width="0.8"')
  },
  '1018': herb({ stem: [[60, 112], [56, 80], [50, 54]], sw: 1.2, top: () => {
    let s = P('M56 80 C64 64 72 54 78 44 M54 66 C46 56 40 48 34 44', 'stroke-width="0.8"')
    ;[[50, 50, 9], [78, 40, 8], [34, 40, 7.4], [66, 58, 6]].forEach(([x, y, r]) => { s += flower(x, y, r, 16, { k: 'long', center: 'disc', cs: 0.34 }) })
    s += palmate(60, 96, 14, 5, { deep: 0.6, spread: 160, petiole: 0, serr: 1 }).replace(/<path d="M60 96L60 118"\/>/, '')
    return s
  } }),
  '1028': () => ATLAS.ginkgo + H('M44 40l4 6M52 34l2 6M70 34l-2 6M78 40l-4 6'),
  // ——— 十一月 ———
  '1101': () => palmate(60, 58, 38, 3, { deep: 0.4, spread: 150, petiole: 26, taper: 0.06, shade: 1 }),
  '1104': () => leaf([60, 108], -90, 66, 34, { k: 'heart', vein: 5, shade: 1 }).replace('k: ', '') + P('M60 108 L60 116') + ring(56, 104, 1.4, 0.6) + ring(64, 104, 1.4, 0.6),
  '1105': () => palmate(54, 52, 38, 5, { deep: 0.35, spread: 230, petiole: 22, serr: 1.4, shade: 1 }) + P('M86 60 L92 84') + `<circle cx="94" cy="92" r="8" ${PAPER}/>` + ring(94, 92, 8) + H(hatch(ellipsePts(94, 92, 7, 7, 0, 14), 45, 1.2)) + P('M94 84 L94 82 M90 85 L88 84 M98 85 L100 84', 'stroke-width="0.6"'),
  '1112': () => {
    let s = stem([[20, 104], [50, 80], [80, 54], [106, 30]], 2.6, 1)
    const L = sample([[20, 104], [50, 80], [80, 54], [106, 30]], false, 8)
    let d = ''
    L.forEach((p, i) => { if (i > 1) { d += `M${C.r1(p[0])} ${C.r1(p[1])}l-6 -9M${C.r1(p[0])} ${C.r1(p[1])}l9 5` } })
    s += P(d, 'stroke-width="1.6"') + P(d, 'stroke="#FBF7EE" stroke-width="0.6"')
    ;[[46, 92], [72, 70], [94, 48]].forEach(([x, y]) => { s += `<circle cx="${x}" cy="${y}" r="5" ${PAPER}/>` + ring(x, y, 5) + ring(x, y, 2, 0.8) + H(hatch(ellipsePts(x, y, 4.4, 4.4, 0, 12), 45, 1.2)) })
    return s
  },
  '1120': branch({ main: [[18, 112], [40, 86], [62, 62], [88, 38]], bw: 2.6, twigs: [[[48, 76], [30, 56]], [[70, 56], [100, 62]]], lk: 'oblong', serr: 0.8, items: [['l', 30, 56, -140, 22, 7, { shade: 1 }], ['l', 62, 62, -80, 22, 7], ['l', 88, 38, -40, 22, 7], ['l', 100, 62, 20, 20, 6], ['fr', 46, 66, 3.6, { k: 'berry' }], ['fr', 52, 70, 3.6, { k: 'berry' }], ['fr', 48, 74, 3.4, { k: 'berry' }], ['fr', 76, 46, 3.6, { k: 'berry' }], ['fr', 82, 50, 3.4, { k: 'berry' }], ['fr', 74, 54, 3.4, { k: 'berry' }]] }),
  '1122': branch({ main: [[20, 112], [44, 84], [66, 56], [94, 30]], bw: 3, twigs: [[[54, 72], [74, 76]]], lk: 'oblong', items: [['l', 94, 30, -40, 22, 10, { shade: 1 }], ['fr', 74, 92, 14, { calyx: 'persimmon' }]], extra: () => P('M74 76 L74 78') }),
  // ——— 十二月 ———
  '1201': () => {
    let s = stem([[60, 112], [60, 60], [62, 10]], 1.4, 0.8)
    for (let i = 0; i < 6; i++) {
      const y = 100 - i * 15, r = 11 - i * 0.8
      s += `<circle cx="${60 - r - 1}" cy="${y}" r="${r}" ${PAPER}/>` + ring(60 - r - 1, y, r) + `<circle cx="${60 + r + 1}" cy="${y - 2}" r="${r}" ${PAPER}/>` + ring(60 + r + 1, y - 2, r)
      s += H(`M60 ${y}L${C.r1(60 - r * 1.6)} ${y}M60 ${y - 2}L${C.r1(60 + r * 1.6)} ${y - 2}`)
    }
    return s
  },
  '1204': () => {
    let s = ''
    const rows = 9
    for (let i = 0; i < rows; i++) {
      const y = 22 + i * 9.4, w = Math.sin(((i + 0.6) / (rows + 0.4)) * Math.PI) * 26 + 6
      const n = Math.max(2, Math.round(w / 6))
      for (let k = 0; k < n; k++) {
        const x = 60 - w + (k + 0.5) * ((2 * w) / n)
        s += `<path d="${smooth([[x - 5, y + 4], [x - 4, y - 2], [x, y - 5], [x + 4, y - 2], [x + 5, y + 4]])}" ${PAPER}/>` + P(smooth([[x - 5, y + 4], [x - 4, y - 2], [x, y - 5], [x + 4, y - 2], [x + 5, y + 4]]), 'stroke-width="0.8"') + H(`M${C.r1(x - 2)} ${C.r1(y + 2)}l2 -4l2 4`)
      }
    }
    return s + P('M60 106 L60 116', 'stroke-width="2"')
  },
  '1217': herb({ stem: [[60, 112], [60, 60], [60, 40]], sw: 1.2, leaves: [[56, 112, -100, 80, 2.6, { k: 'linear', vein: 0 }], [64, 112, -78, 76, 2.6, { k: 'linear', vein: 0 }], [60, 112, -120, 60, 2.4, { k: 'linear', vein: 0 }], [60, 112, -60, 60, 2.4, { k: 'linear', vein: 0 }]], top: () => flower(60, 38, 14, 6, { k: 'narrow', center: 'dot', rot: -90 }) }),
  '1219': () => {
    let s = stem([[20, 30], [60, 40], [104, 36]], 2.6, 1.2)
    let d = ''
    for (let i = 0; i < 30; i++) { const x = 26 + i * 2.6, y = 38 + (x > 60 ? -(x - 60) * 0.1 : (60 - x) * -0.25); d += `M${C.r1(x)} ${C.r1(y)}l${C.r1(-6 + (i % 3) * 3)} -12M${C.r1(x)} ${C.r1(y)}l${C.r1(-4 + (i % 3) * 3)} 11` }
    s += P(d, 'stroke-width="0.5"')
    ;[[46, 72], [76, 68]].forEach(([x, y]) => {
      for (let r = 0; r < 6; r++) for (let k = 0; k < 3; k++) {
        const px = x - 6 + k * 6 + (r % 2) * 3, py = y - 10 + r * 4.4
        s += `<path d="${smooth([[px - 3, py + 2], [px, py - 2], [px + 3, py + 2]])}" ${PAPER}/>` + P(smooth([[px - 3, py + 2], [px, py - 2], [px + 3, py + 2]]), 'stroke-width="0.7"')
      }
      s += P(`M${x} ${y - 14}L${x - 2} 40`, 'stroke-width="0.9"')
    })
    return s
  },
  '1221': herb({ stem: [[60, 112], [60, 80]], sw: 3, leaves: [[60, 104, -160, 26, 8, { k: 'lance', serr: 1.6 }], [60, 100, -20, 26, 8, { k: 'lance', serr: 1.6 }]], top: () => {
    let s = ''
    for (let i = 0; i < 12; i++) { const a = -90 + (i - 5.5) * 24; s += Pl.petal(60, 74, 30, a, 32, 'round', i % 3 === 0) }
    return s + `<circle cx="60" cy="52" r="9" ${PAPER}/>` + ring(60, 52, 9) + H(hatch(ellipsePts(60, 52, 8, 8, 0, 14), 30, 1.4))
  } })
}

module.exports = S
