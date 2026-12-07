/**
 * 海洋 / 鱼 / 两栖爬行 / 其他：贝壳按形态分版（芋螺、宝螺、蜘蛛螺、骨螺、冠螺、蝾螺、鲍、扇贝、双壳、塔螺、鹦鹉螺、船蛸、角贝），
 * 棘皮（海星、海胆、沙钱），鱼（侧视），蛙 / 蟾 / 鲵 / 龟 / 蜥 / 蛇，蚯蚓与蜗牛。
 */
const C = require('./core')
const { smooth, sample, clipHalf, hatch, P, T, H, dot, ring, mirror, ellipsePts, polyD } = C
const rad = (d) => (d * Math.PI) / 180
const PAPER = 'fill="#FBF7EE"'

// ———— 腹足 ————
function cone(o = {}) {
  const out = sample([[60, 16], [48, 26], [36, 32], [38, 42], [48, 74], [57, 104], [60, 106], [63, 104], [72, 74], [82, 42], [84, 32], [72, 26]], true, 6)
  let s = `<path d="${polyD(out)}" ${PAPER}/>` + T('M38 34 Q60 38 82 34 M42 28 Q60 31 78 28 M50 22 Q60 24 70 22')
  const r = C.rng('cone' + (o.p || ''))
  if (o.p === 'tent') {
    let d = ''
    for (let i = 0; i < 46; i++) {
      const y = 40 + r() * 58, half = (1 - (y - 36) / 72) * 20
      const x = 60 + (r() * 2 - 1) * half * 0.9
      d += `M${C.r1(x - 1.6)} ${C.r1(y + 1.4)}L${C.r1(x)} ${C.r1(y - 1.4)}L${C.r1(x + 1.6)} ${C.r1(y + 1.4)}Z`
    }
    s += P(d, 'stroke-width="0.5"')
    s += H(hatch(clipHalf(clipHalf(out, 0, -1, -52), 0, 1, 58), 0, 1.2) + hatch(clipHalf(clipHalf(out, 0, -1, -78), 0, 1, 84), 0, 1.2))
  } else if (o.p === 'geo') {
    let d = ''
    for (let i = 0; i < 34; i++) {
      const y = 40 + r() * 56, half = (1 - (y - 36) / 72) * 20
      const x = 60 + (r() * 2 - 1) * half * 0.85
      d += `M${C.r1(x)} ${C.r1(y)}l${C.r1(2 + r() * 3)} ${C.r1(r() * 2 - 1)}`
    }
    s += P(d, 'stroke-width="0.6"') + H(hatch(clipHalf(clipHalf(out, 0, -1, -46), 0, 1, 56), 50, 1.4) + hatch(clipHalf(clipHalf(out, 0, -1, -68), 0, 1, 80), 50, 1.4))
  } else {
    let d = ''
    for (let y = 44; y < 100; y += 5) {
      const half = (1 - (y - 36) / 72) * 20
      for (let x = 60 - half + 1.4; x < 60 + half - 1.4; x += 3.4) d += `M${C.r1(x)} ${y}h1.6`
    }
    s += P(d, 'stroke-width="0.8"')
  }
  return s + P(polyD(out))
}

function cowrie(o = {}) {
  const out = sample(ellipsePts(60, 60, 30, 40, 0, 20), true, 3)
  let s = `<path d="${polyD(out)}" ${PAPER}/>` + P(polyD(out))
  const r = C.rng('cow' + o.p)
  if (o.p === 'spots') {
    for (let i = 0; i < 30; i++) {
      const a = r() * Math.PI * 2, k = Math.sqrt(r()) * 0.86
      s += dot(60 + Math.cos(a) * 30 * k, 60 + Math.sin(a) * 40 * k, 1.2 + r() * 1.6)
    }
    s += H(hatch(ellipsePts(60, 60, 26, 36, 0, 24), 70, 3))
  } else if (o.p === 'net') {
    s += H(hatch(ellipsePts(60, 60, 26, 36, 0, 24), 40, 2.4) + hatch(ellipsePts(60, 60, 26, 36, 0, 24), -40, 2.4))
    for (let i = 0; i < 10; i++) s += P(`M${C.r1(48 + r() * 24)} ${C.r1(30 + r() * 60)}l${C.r1(2 + r() * 3)} 0`, 'stroke-width="1.6"')
    s += T('M60 24 L60 96')
  } else if (o.p === 'ring') {
    s += ring(60, 56, 15, 1.4)
    s += T(smooth([[42, 40], [46, 32], [56, 28]], false))
  } else if (o.p === 'snake') {
    s += H(hatch(ellipsePts(60, 60, 25, 35, 0, 24), 60, 1.4))
    for (let i = 0; i < 22; i++) {
      const a = r() * Math.PI * 2, k = Math.sqrt(r()) * 0.78
      s += `<circle cx="${C.r1(60 + Math.cos(a) * 30 * k)}" cy="${C.r1(60 + Math.sin(a) * 40 * k)}" r="${C.r1(1 + r())}" fill="#FBF7EE" stroke="none"/>`
    }
  }
  s += T('M33 70 Q38 92 60 100 M87 70 Q82 92 60 100')
  return s
}

function lambis(o = {}) {
  const n = o.n || 6
  let s = ''
  const body = sample([[52, 26], [40, 40], [36, 60], [44, 80], [60, 92], [72, 82], [78, 60], [72, 40], [62, 28]], true, 6)
  const spines = o.curl
    ? [[40, 46, -24, -10, -10], [38, 60, -26, 4, -6], [42, 74, -20, 18, 8], [52, 86, -10, 24, 10], [66, 88, 6, 24, 10], [76, 74, 20, 16, 8], [78, 52, 22, -6, -8]]
    : [[42, 46, -24, -6, 0], [40, 62, -26, 8, 0], [46, 78, -18, 20, 0], [60, 90, 0, 26, 0], [74, 80, 18, 20, 0], [76, 58, 24, 2, 0]]
  spines.slice(0, n).forEach(([x, y, dx, dy, c]) => {
    const t = [x + dx, y + dy]
    const nx = -dy, ny = dx, l = Math.hypot(nx, ny)
    const w = 2.6
    const pts = [[x + (nx / l) * w, y + (ny / l) * w], [x + dx * 0.6 + (nx / l) * 1.6 + c * 0.3, y + dy * 0.6 + (ny / l) * 1.6], t, [x + dx * 0.6 - (nx / l) * 1.6 + c * 0.3, y + dy * 0.6 - (ny / l) * 1.6], [x - (nx / l) * w, y - (ny / l) * w]]
    s += `<path d="${smooth(pts, false)}" ${PAPER}/>`
  })
  s += P('M56 26 L60 10 L64 26') + T('M57 20 h6 M58 15 h4')
  s += `<path d="${polyD(body)}" ${PAPER}/>` + P(polyD(body))
  let d = ''
  for (let i = 0; i < 5; i++) d += `M${40 + i} ${40 + i * 10}Q60 ${44 + i * 10} ${76 - i} ${40 + i * 10}`
  s += T(d) + H(hatch(clipHalf(body, -1, 0, -62), 70, 2.2))
  for (let i = 0; i < 4; i++) s += dot(48 + i * 7, 38 + (i % 2) * 2, 1.4)
  return s
}

function murex(o = {}) {
  let s = ''
  const body = sample([[60, 18], [48, 32], [42, 48], [48, 62], [58, 66], [62, 66], [72, 62], [78, 48], [72, 32]], true, 6)
  // 长管
  s += P('M58 64 L57 108 M62 64 L61 108')
  if (o.p === 'comb') {
    let d = ''
    for (let i = 0; i < 14; i++) {
      const y = 30 + i * 5.6
      const L = 18 - Math.abs(i - 5) * 1.2
      d += `M${C.r1(y < 64 ? 44 - (i % 2) : 57)} ${C.r1(y)}l${C.r1(-L)} ${C.r1(-2 - i * 0.1)}`
      if (i < 8) d += `M${C.r1(76 + (i % 2))} ${C.r1(y)}l${C.r1(L)} ${C.r1(-2)}`
    }
    s += P(d, 'stroke-width="0.9"')
  } else {
    const fr = [[44, 40, -16, -6], [42, 54, -18, 2], [76, 40, 16, -6], [78, 54, 18, 2], [58, 76, -10, 4], [62, 86, 10, 4], [58, 96, -8, 4]]
    fr.forEach(([x, y, dx, dy]) => {
      s += P(`M${x} ${y}l${dx} ${dy}`) + T(`M${C.r1(x + dx * 0.4)} ${C.r1(y + dy * 0.4)}l${C.r1(-dy * 0.3 - 3)} -4M${C.r1(x + dx * 0.7)} ${C.r1(y + dy * 0.7)}l${C.r1(dy * 0.2 + 3)} -4M${C.r1(x + dx)} ${C.r1(y + dy)}l-2 -3M${C.r1(x + dx)} ${C.r1(y + dy)}l2 -3`)
    })
  }
  s += `<path d="${polyD(body)}" ${PAPER}/>` + P(polyD(body)) + T('M46 36 Q60 40 74 36 M44 48 Q60 52 76 48 M48 58 Q60 62 72 58') + H(hatch(clipHalf(body, -1, 0, -64), 60, 1.8))
  return s
}

function helmet(o = {}) {
  const out = sample([[60, 20], [40, 30], [26, 50], [28, 74], [44, 96], [66, 102], [86, 90], [94, 68], [88, 44], [76, 28]], true, 6)
  let s = `<path d="${polyD(out)}" ${PAPER}/>` + P(polyD(out))
  // 外唇
  s += P(smooth([[70, 40], [86, 50], [88, 74], [76, 94], [62, 98]], false)) + T(smooth([[66, 44], [80, 54], [82, 74], [72, 90]], false))
  let d = ''
  for (let i = 0; i < 6; i++) d += `M${76 + (i % 2)} ${54 + i * 6}l4 0`
  s += P(d)
  ;[[48, 40], [40, 52], [56, 36], [36, 66], [46, 60]].forEach(([x, y]) => { s += P(smooth(ellipsePts(x, y, 3.6, 2.4, -30, 8))) })
  s += T('M34 46 Q50 40 64 34 M30 62 Q48 56 66 50 M32 78 Q50 72 66 66')
  s += H(hatch(clipHalf(clipHalf(out, 1, 0, 66), 0, -1, -70), 40, 2))
  return s
}

function turban(o = {}) {
  let s = ''
  const out = sample(ellipsePts(60, 64, 36, 32, 0, 24), true, 3)
  s += `<path d="${polyD(out)}" ${PAPER}/>` + P(polyD(out))
  s += P(smooth([[36, 44], [48, 34], [62, 30], [74, 34], [80, 44]], false)) + P(smooth([[48, 34], [56, 24], [64, 24], [70, 30]], false))
  let d = ''
  for (let i = 0; i < 6; i++) d += `M${30 + i * 2} ${52 + i * 6}Q60 ${46 + i * 8} ${92 - i * 2} ${52 + i * 6}`
  s += T(d)
  // 壳口 + 厣
  s += P(smooth(ellipsePts(46, 76, 14, 12, 0, 12))) + (o.oper ? ring(46, 76, 9, 0.9) + H(hatch(ellipsePts(46, 76, 8, 8, 0, 16), 30, 1.4)) : '')
  s += H(hatch(clipHalf(out, -1, 0, -72), 60, 2.2))
  return s
}

function abalone() {
  let s = ''
  const out = sample([[22, 64], [28, 40], [50, 26], [80, 28], [100, 44], [102, 66], [88, 86], [60, 94], [34, 86]], true, 6)
  s += `<path d="${polyD(out)}" ${PAPER}/>` + P(polyD(out))
  for (let i = 0; i < 7; i++) {
    const a = rad(200 + i * 14)
    const x = 80 + Math.cos(a) * 44, y = 72 + Math.sin(a) * 36
    s += ring(x, y, 2 - i * 0.12, 0.9)
  }
  let d = ''
  for (let k = 0.3; k < 1; k += 0.14) d += smooth(ellipsePts(84, 70, 18 * k + 6, 16 * k + 4, 0, 12).slice(6, 12).concat(ellipsePts(84, 70, 18 * k + 6, 16 * k + 4, 0, 12).slice(0, 2)), false)
  s += T(d) + H(hatch(clipHalf(out, 0, -1, -70), -40, 2.2))
  s += P(smooth(ellipsePts(88, 72, 6, 5, 0, 10)))
  return s
}

function scallop(o = {}) {
  let s = ''
  const pts = []
  const N = o.ribs || 16
  for (let i = 0; i <= N * 2; i++) {
    const a = rad(200 + (140 * i) / (N * 2))
    const r = i % 2 ? 40 : 38
    pts.push([60 + Math.cos(a) * r * 1.02, 80 + Math.sin(a) * r])
  }
  const out = [[46, 84], [30, 82], [32, 92], [52, 92], ...pts.slice().reverse().map(([x, y]) => [120 - x, y]).reverse(), [68, 92], [88, 92], [90, 82], [74, 84]]
  const fan = sample([[60, 88]].concat(pts.map(([x, y]) => [x, y]).reverse()), true, 2)
  s += `<path d="${polyD(fan)}" ${PAPER}/>`
  s += P(smooth(pts, false, 0.2)) + P('M60 88 L' + C.r1(pts[0][0]) + ' ' + C.r1(pts[0][1]) + ' M60 88 L' + C.r1(pts[pts.length - 1][0]) + ' ' + C.r1(pts[pts.length - 1][1]))
  s += P('M48 86 L30 82 L30 92 L52 94 M72 86 L90 82 L90 92 L68 94')
  let d = ''
  for (let i = 0; i <= N; i++) {
    const a = rad(200 + (140 * i) / N)
    d += `M60 88L${C.r1(60 + Math.cos(a) * 38)} ${C.r1(80 + Math.sin(a) * 37)}`
  }
  s += o.smooth ? H(d) : T(d)
  if (o.scales) {
    let e = ''
    for (let i = 0; i < N; i++) for (let k = 0.45; k < 0.95; k += 0.12) {
      const a = rad(200 + (140 * (i + 0.5)) / N)
      e += `M${C.r1(60 + Math.cos(a) * 38 * k - 1)} ${C.r1(80 + Math.sin(a) * 37 * k)}q1 -1.6 2 0`
    }
    s += H(e)
  }
  let g = ''
  for (let k = 0.35; k < 1; k += 0.16) g += smooth(pts.filter((_, i) => i % 4 === 0).map(([x, y]) => [60 + (x - 60) * k, 88 + (y - 88) * k]), false)
  s += H(g)
  if (o.dark) s += H(hatch(fan, 30, 2.6))
  return s
}

/** 双壳：clam 文蛤 / heart 心鸟蛤 / giant 砗磲 / pearl 珍珠贝 / pen 江珧 */
function bivalve(o = {}) {
  let s = ''
  const k = o.k
  if (k === 'heart') {
    const out = sample([[60, 22], [40, 40], [26, 64], [36, 86], [60, 100], [84, 86], [94, 64], [80, 40]], true, 6)
    s += `<path d="${polyD(out)}" ${PAPER}/>` + P(polyD(out)) + P('M60 22 L60 100', 'stroke-width="1.4"')
    let d = ''
    for (let i = 1; i < 6; i++) d += `M${60 - i * 6} ${30 + i * 4}Q${60 - i * 5} ${70} ${60 - i * 2} ${96}M${60 + i * 6} ${30 + i * 4}Q${60 + i * 5} ${70} ${60 + i * 2} ${96}`
    s += T(d)
    ;[[44, 60, 5, 7], [76, 60, 5, 7], [50, 80, 4, 5], [70, 80, 4, 5]].forEach(([x, y, a, b]) => { s += T(smooth(ellipsePts(x, y, a, b, 0, 8))) })
    return s
  }
  if (k === 'giant') {
    const pts = []
    for (let i = 0; i <= 10; i++) pts.push([16 + i * 8.8, 46 + (i % 2 ? -8 : 2) + Math.abs(i - 5) * 2])
    const out = sample([[60, 98], [26, 88], [14, 64]].concat(pts).concat([[106, 64], [94, 88]]), true, 4)
    s += `<path d="${polyD(out)}" ${PAPER}/>` + P(polyD(out))
    let d = ''
    for (let i = 0; i <= 10; i += 2) d += `M60 98L${C.r1(pts[i][0])} ${C.r1(pts[i][1] + 2)}`
    s += P(d)
    let f = ''
    for (let i = 1; i < 10; i += 2) for (let r2 = 0.4; r2 < 0.95; r2 += 0.14) f += `M${C.r1(60 + (pts[i][0] - 60) * r2 - 2)} ${C.r1(98 + (pts[i][1] - 98) * r2)}q2 -2.4 4 0`
    s += T(f)
    return s
  }
  if (k === 'pearl') {
    const out = sample([[30, 30], [92, 30], [100, 56], [92, 86], [60, 100], [30, 88], [20, 60]], true, 6)
    s += `<path d="${polyD(out)}" ${PAPER}/>` + P(polyD(out)) + P('M28 30 L94 30', 'stroke-width="1.6"')
    let d = ''
    for (let r2 = 0.2; r2 < 1; r2 += 0.12) d += smooth(out.filter((_, i) => i % 6 === 0).map(([x, y]) => [60 + (x - 60) * r2, 36 + (y - 36) * r2]), true)
    s += T(d)
    if (o.dark) s += H(hatch([out, out.map(([x, y]) => [60 + (x - 60) * 0.7, 40 + (y - 40) * 0.7])], 40, 1.6))
    return s
  }
  if (k === 'pen') {
    const out = sample([[60, 10], [44, 50], [36, 100], [60, 112], [84, 100], [76, 50]], true, 6)
    s += `<path d="${polyD(out)}" ${PAPER}/>` + P(polyD(out))
    let d = ''
    for (let i = -4; i <= 4; i++) d += `M60 14L${60 + i * 5.4} ${108 - Math.abs(i)}`
    s += T(d)
    let e = ''
    for (let i = -4; i <= 4; i++) for (let y = 40; y < 104; y += 9) e += `M${C.r1(60 + (i * 5.4 * (y - 14)) / 94)} ${y}l1.2 2`
    s += H(e)
    return s
  }
  // clam 文蛤
  const out = sample([[60, 22], [40, 34], [22, 60], [30, 86], [60, 96], [90, 86], [98, 60], [80, 34]], true, 6)
  s += `<path d="${polyD(out)}" ${PAPER}/>` + P(polyD(out)) + P(smooth([[48, 28], [60, 18], [72, 28]], false))
  let d = ''
  for (let r2 = 0.3; r2 < 1; r2 += 0.14) d += smooth(out.filter((_, i) => i % 6 === 0).map(([x, y]) => [60 + (x - 60) * r2, 26 + (y - 26) * r2]), false)
  s += H(d)
  let z = ''
  for (let i = 0; i < 9; i++) z += `M${32 + i * 6.6} ${50 + (i % 3) * 3}l2 6l2 -6l2 6`
  s += P(z, 'stroke-width="0.7"')
  return s
}

/** 塔螺：mitre 笔螺 / turret 笋螺 / wentle 梯螺 / olive 榧螺 / strombus 凤螺 */
function spire(o = {}) {
  let s = ''
  const k = o.k
  if (k === 'olive') {
    const out = sample([[60, 18], [50, 26], [44, 40], [42, 70], [48, 96], [60, 104], [72, 96], [78, 70], [76, 40], [70, 26]], true, 6)
    s += `<path d="${polyD(out)}" ${PAPER}/>` + P(polyD(out)) + P(smooth([[66, 30], [72, 56], [70, 84], [64, 100]], false)) + T('M46 34 Q60 30 76 34 M50 26 Q60 24 70 26')
    s += H(hatch(clipHalf(out, 1, 0, 64), 60, 2.4))
    let d = ''
    const r = C.rng('olive')
    for (let i = 0; i < 18; i++) d += `M${C.r1(46 + r() * 16)} ${C.r1(40 + r() * 52)}l2 -2l2 2`
    return s + P(d, 'stroke-width="0.6"')
  }
  if (k === 'strombus') {
    const out = sample([[56, 14], [46, 30], [38, 50], [40, 80], [52, 100], [62, 102], [80, 92], [92, 70], [88, 46], [72, 40], [64, 26]], true, 6)
    s += `<path d="${polyD(out)}" ${PAPER}/>` + P(polyD(out)) + P(smooth([[66, 44], [80, 54], [82, 78], [66, 96]], false))
    s += T('M48 26 Q56 28 62 24 M44 38 Q56 42 66 36 M40 56 Q52 60 64 52')
    s += H(hatch(clipHalf(clipHalf(out, 1, 0, 70), 0, -1, -54), 50, 1.4))
    return s
  }
  const whorls = o.n || 8
  const len = 92
  let d = ''
  const pts = []
  for (let i = 0; i <= whorls; i++) {
    const y = 12 + (len * i) / whorls
    const w = 3 + (i / whorls) * (k === 'turret' ? 13 : k === 'wentle' ? 14 : 16)
    pts.push([y, w])
  }
  const left = pts.map(([y, w]) => [60 - w, y]), right = pts.map(([y, w]) => [60 + w, y]).reverse()
  const out = sample([[60, 8]].concat(left, [[60 - pts[whorls][1] * 0.6, 112], [60 + pts[whorls][1] * 0.6, 112]], right), true, 3)
  s += `<path d="${polyD(out)}" ${PAPER}/>` + P(polyD(out))
  pts.forEach(([y, w]) => { d += `M${C.r1(60 - w)} ${C.r1(y)}Q60 ${C.r1(y + 3)} ${C.r1(60 + w)} ${C.r1(y)}` })
  s += T(d)
  if (k === 'wentle') {
    let e = ''
    for (let i = 0; i < whorls; i++) for (let j = -3; j <= 3; j++) {
      const y0 = pts[i][0], y1 = pts[i + 1][0], w = (pts[i][1] + pts[i + 1][1]) / 2
      e += `M${C.r1(60 + (j / 3.5) * w)} ${C.r1(y0 + 1)}L${C.r1(60 + (j / 3.5) * w + 1)} ${C.r1(y1 - 0.4)}`
    }
    s += P(e, 'stroke-width="0.9"')
  }
  if (k === 'mitre') {
    const r = C.rng('mitre')
    for (let i = 0; i < 26; i++) {
      const wi = Math.floor(r() * whorls)
      const y = pts[wi][0] + 2 + r() * (pts[wi + 1][0] - pts[wi][0] - 4)
      const w = pts[wi][1] * 0.8
      s += P(`M${C.r1(60 - w + r() * w * 2)} ${C.r1(y)}h2.2v1.4h-2.2z`, `fill="${C.INK}" stroke="none"`)
    }
  }
  if (k === 'turret') s += H(hatch(clipHalf(out, -1, 0, -62), 60, 2.4))
  return s
}

/** 鹦鹉螺：与山海图鉴同一张（对数螺线 + 隔壁），再加壳面火焰纹 */
const NAUTILUS = "<path d=\"M68.6 61.9 L68.4 62.4 L68.3 62.9 L68.0 63.4 L67.7 63.8 L67.4 64.3 L67.0 64.7 L66.6 65.1 L66.1 65.4 L65.6 65.7 L65.0 65.9 L64.4 66.1 L63.8 66.2 L63.2 66.3 L62.5 66.3 L61.9 66.2 L61.2 66.1 L60.5 65.9 L59.9 65.6 L59.3 65.3 L58.6 64.9 L58.1 64.4 L57.5 63.9 L57.1 63.3 L56.6 62.6 L56.3 61.9 L55.9 61.1 L55.7 60.3 L55.6 59.5 L55.5 58.6 L55.5 57.8 L55.6 56.9 L55.8 56.0 L56.1 55.1 L56.5 54.2 L57.0 53.4 L57.6 52.6 L58.2 51.8 L59.0 51.1 L59.8 50.5 L60.7 49.9 L61.7 49.4 L62.8 49.0 L63.9 48.8 L65.0 48.6 L66.2 48.5 L67.4 48.6 L68.6 48.8 L69.8 49.1 L71.0 49.5 L72.1 50.1 L73.3 50.8 L74.3 51.6 L75.3 52.5 L76.3 53.6 L77.1 54.7 L77.8 56.0 L78.4 57.3 L78.9 58.8 L79.2 60.3 L79.4 61.8 L79.4 63.4 L79.3 65.0 L79.0 66.7 L78.6 68.3 L77.9 69.9 L77.1 71.4 L76.1 72.9 L75.0 74.3 L73.7 75.7 L72.2 76.9 L70.6 77.9 L68.9 78.9 L67.0 79.6 L65.1 80.2 L63.1 80.6 L60.9 80.8 L58.8 80.8 L56.6 80.6 L54.4 80.1 L52.2 79.4 L50.1 78.5 L48.0 77.3 L46.0 75.9 L44.1 74.3 L42.4 72.5 L40.8 70.5 L39.4 68.3 L38.2 65.9 L37.3 63.4 L36.6 60.7 L36.1 57.9 L35.9 55.0 L36.0 52.1 L36.5 49.1 L37.2 46.2 L38.2 43.3 L39.5 40.4 L41.2 37.6 L43.1 35.0 L45.4 32.5 L47.9 30.2 L50.7 28.2 L53.8 26.4 L57.0 24.9 L60.5 23.7 L64.2 22.8 L68.0 22.3 L71.8 22.2 L75.8 22.4 L79.8 23.1 L83.8 24.2 L87.7 25.7 L91.5 27.6 L95.2 30.0 L98.7 32.7 L102.0 35.9 L104.9 39.4 L107.6 43.3 L109.9 47.5 L111.9 52.0 L113.3 56.7 L114.4 61.7 L114.9 66.8\"/><path d=\"M115.0 68.1 Q100.0 28.6 79.4 62.4\"/><path d=\"M111.4 50.7 Q90.2 54.9 78.4 57.2 M96.0 30.6 Q81.7 43.7 73.7 51.1 M74.7 22.3 Q70.0 39.1 67.3 48.6 M54.5 26.0 Q58.7 41.2 61.1 49.7 M40.7 38.4 Q51.1 48.0 56.9 53.4 M35.9 54.3 Q48.5 56.9 55.5 58.3 M39.8 68.9 Q50.6 64.9 56.7 62.7 M49.6 78.2 Q56.0 70.1 59.6 65.5\" stroke-width=\"0.8\"/>"
function nautilus() {
  return NAUTILUS + H('M88 30q-4 10 -10 16M98 38q-6 10 -14 16M106 50q-8 8 -16 12M44 34q2 8 8 14M38 46q4 6 10 10')
}

function argonaut() {
  let s = ''
  const out = sample([[30, 40], [50, 24], [80, 26], [98, 46], [96, 74], [78, 94], [52, 98], [34, 86], [44, 74], [56, 66], [52, 52]], true, 6)
  s += `<path d="${polyD(out)}" ${PAPER}/>` + P(polyD(out))
  let d = ''
  for (let i = 0; i < 12; i++) {
    const a = rad(-150 + i * 22)
    d += `M${C.r1(66 + Math.cos(a) * 10)} ${C.r1(62 + Math.sin(a) * 10)}L${C.r1(66 + Math.cos(a) * 32)} ${C.r1(62 + Math.sin(a) * 32)}`
    s += dot(66 + Math.cos(a) * 33, 62 + Math.sin(a) * 33, 1.2)
  }
  s += T(d) + P(smooth([[34, 86], [40, 70], [54, 60], [62, 64]], false))
  return s
}

function tusk() {
  let s = ''
  const out = sample([[22, 96], [40, 70], [62, 44], [90, 20], [96, 24], [72, 52], [52, 80], [30, 104]], true, 6)
  s += `<path d="${polyD(out)}" ${PAPER}/>` + P(polyD(out))
  s += T('M26 100 Q50 66 93 22 M28 102 Q54 70 95 23') + H('M36 86l4 4M46 72l4 4M56 60l4 3M66 48l3 3M76 38l3 3')
  s += P(smooth(ellipsePts(26, 100, 4.4, 3, 45, 8)))
  return s
}

// ———— 棘皮 ————
function starfish(o = {}) {
  const n = 5
  const R = o.k === 'cushion' ? 40 : o.k === 'slender' ? 50 : 46
  const r0 = o.k === 'cushion' ? 34 : o.k === 'slender' ? 8 : 14
  const pts = []
  for (let i = 0; i < n * 2; i++) {
    const a = rad(-90 + i * 36)
    const r = i % 2 ? r0 : R
    pts.push([60 + Math.cos(a) * r, 62 + Math.sin(a) * r])
  }
  const out = sample(pts, true, 6, o.k === 'cushion' ? 0.8 : 0.35)
  let s = `<path d="${polyD(out)}" ${PAPER}/>` + P(polyD(out))
  let d = ''
  for (let i = 0; i < n; i++) {
    const a = rad(-90 + i * 72)
    for (let k = 0.12; k < 0.92; k += 0.09) {
      const x = 60 + Math.cos(a) * R * k, y = 62 + Math.sin(a) * R * k
      s += dot(x + Math.cos(a + 1.57) * 2, y + Math.sin(a + 1.57) * 2, 0.7) + dot(x - Math.cos(a + 1.57) * 2, y - Math.sin(a + 1.57) * 2, 0.7)
    }
    d += `M60 62L${C.r1(60 + Math.cos(a) * R * 0.9)} ${C.r1(62 + Math.sin(a) * R * 0.9)}`
  }
  s += H(d)
  if (o.dark) s += H(hatch(out, 30, 2.2))
  return s
}

function urchin() {
  let s = ''
  s += `<circle cx="60" cy="62" r="38" ${PAPER}/>` + ring(60, 62, 38)
  for (let i = 0; i < 5; i++) {
    const a = rad(-90 + i * 72)
    for (let k = 0.15; k < 1; k += 0.085) {
      const x = 60 + Math.cos(a) * 36 * k, y = 62 + Math.sin(a) * 36 * k
      s += ring(x + Math.cos(a + 1.57) * 3.4 * k, y + Math.sin(a + 1.57) * 3.4 * k, 0.9, 0.5) + ring(x - Math.cos(a + 1.57) * 3.4 * k, y - Math.sin(a + 1.57) * 3.4 * k, 0.9, 0.5)
    }
    const b = a + rad(36)
    for (let k = 0.25; k < 0.95; k += 0.14) s += dot(60 + Math.cos(b) * 34 * k, 62 + Math.sin(b) * 34 * k, 1.8 * k + 0.6)
  }
  s += ring(60, 62, 5) + ring(60, 62, 8, 0.6)
  return s
}

function sanddollar() {
  let s = `<circle cx="60" cy="62" r="40" ${PAPER}/>` + ring(60, 62, 40)
  for (let i = 0; i < 5; i++) {
    const a = rad(-90 + i * 72)
    const p = (k, off) => [60 + Math.cos(a) * 28 * k + Math.cos(a + 1.57) * off, 62 + Math.sin(a) * 28 * k + Math.sin(a + 1.57) * off]
    s += P(smooth([p(0.12, 0), p(0.5, 4), p(0.95, 0.6), p(0.95, -0.6), p(0.5, -4)], true))
    let d = ''
    for (let k = 0.2; k < 0.9; k += 0.1) d += `M${C.r1(p(k, 3 * Math.sin(k * 3.2))[0])} ${C.r1(p(k, 3 * Math.sin(k * 3.2))[1])}L${C.r1(p(k, -3 * Math.sin(k * 3.2))[0])} ${C.r1(p(k, -3 * Math.sin(k * 3.2))[1])}`
    s += H(d)
  }
  s += H(hatch(ellipsePts(60, 62, 38, 38, 0, 30), 20, 3.4))
  return s
}

// ———— 鱼（侧视）————
function fish(o = {}) {
  const k = o.k || 'carp'
  const L = k === 'medaka' ? 70 : 96
  const x0 = 60 - L / 2
  const h = k === 'sturgeon' ? 16 : k === 'paradise' ? 22 : k === 'medaka' ? 16 : 28
  let s = ''
  const out = sample([[x0, 58], [x0 + 6, 58 - h * 0.5], [x0 + L * 0.35, 58 - h * 0.62], [x0 + L * 0.7, 58 - h * 0.32], [x0 + L * 0.82, 58 - h * 0.14], [x0 + L * 0.82, 58 + h * 0.14], [x0 + L * 0.6, 58 + h * 0.4], [x0 + L * 0.3, 58 + h * 0.52], [x0 + 6, 58 + h * 0.4]], true, 6)
  if (k === 'sturgeon') out.unshift()
  // 尾鳍
  const tx = x0 + L * 0.82
  if (k === 'sturgeon') s += P(smooth([[tx, 56], [tx + 14, 40], [tx + 18, 42], [tx + 10, 58], [tx + 12, 66], [tx, 60]], true))
  else s += P(smooth([[tx, 57], [tx + 10, 44], [tx + 15, 46], [tx + 10, 58], [tx + 15, 70], [tx + 10, 72], [tx, 59]], true))
  s += `<path d="${polyD(out)}" ${PAPER}/>` + P(polyD(out))
  // 背鳍 / 臀鳍
  const fin = k === 'paradise' ? 1.8 : 1
  s += P(smooth([[x0 + L * 0.32, 58 - h * 0.6], [x0 + L * 0.42, 58 - h * 0.6 - 10 * fin], [x0 + L * 0.62, 58 - h * 0.4 - 6 * fin], [x0 + L * 0.62, 58 - h * 0.38]], false))
  s += P(smooth([[x0 + L * 0.5, 58 + h * 0.46], [x0 + L * 0.58, 58 + h * 0.5 + 8 * fin], [x0 + L * 0.72, 58 + h * 0.3 + 4 * fin], [x0 + L * 0.7, 58 + h * 0.26]], false))
  s += P(smooth([[x0 + L * 0.2, 58 + h * 0.3], [x0 + L * 0.28, 58 + h * 0.3 + 8], [x0 + L * 0.3, 58 + h * 0.36]], false))
  // 鳃盖 + 眼
  s += P(smooth([[x0 + L * 0.2, 58 - h * 0.48], [x0 + L * 0.23, 58], [x0 + L * 0.2, 58 + h * 0.44]], false))
  s += ring(x0 + L * 0.09, 58 - h * 0.14, k === 'medaka' ? 3.4 : 2.6) + dot(x0 + L * 0.09, 58 - h * 0.14, 1.2)
  if (k === 'carp') {
    s += P(`M${x0 + 2} ${58 + 3}q-2 4 -1 8M${x0 + 5} ${58 + 4}q-1 4 1 7`)
    let d = ''
    for (let x = x0 + L * 0.26; x < x0 + L * 0.78; x += 4) for (let y = 58 - h * 0.45; y < 58 + h * 0.4; y += 4) d += `M${C.r1(x)} ${C.r1(y + ((x * 0.5) % 2))}q2 2 0 4`
    s += H(d)
  }
  if (k === 'sturgeon') {
    let d = ''
    for (let i = 0; i < 11; i++) {
      const x = x0 + L * 0.24 + i * 5.4
      d += `M${C.r1(x)} ${C.r1(58 - h * 0.58 + i * 0.4)}l2 -1.6l2 1.6` + `M${C.r1(x)} ${C.r1(58)}l2 -1.6l2 1.6`
    }
    s += P(d, 'stroke-width="0.8"') + P(`M${x0 + 4} ${61}l-1 5M${x0 + 7} ${62}l-1 5`)
  }
  if (k === 'paradise') {
    let d = ''
    for (let i = 0; i < 8; i++) d += `M${C.r1(x0 + L * 0.28 + i * 5.4)} ${C.r1(58 - h * 0.5)}l-2 ${C.r1(h * 0.9)}`
    s += P(d, 'stroke-width="1.4"') + P(`M${tx + 12} 44 l10 -6 M${tx + 12} 72 l10 6`)
  }
  if (k === 'medaka') s += H(hatch(clipHalf(out, 0, 1, 56), 30, 1.8))
  return s
}

// ———— 两栖爬行 ————
function frog(o = {}) {
  let s = ''
  // 后肢
  s += mirror(`<path d="${smooth([[50, 82], [32, 90], [24, 76], [30, 70], [40, 86], [48, 76]])}" ${PAPER}/>` + P('M26 78 L14 82 M26 78 L16 76 M26 78 L18 70'))
  // 前肢
  s += mirror(P('M48 54 L38 60 L36 68 M36 68 l-4 2 M36 68 l-1 4 M36 68 l2 4'))
  const body = sample([[60, 26], [48, 30], [42, 44], [42, 66], [48, 84], [60, 90], [72, 84], [78, 66], [78, 44], [72, 30]], true, 6)
  s += `<path d="${polyD(body)}" ${PAPER}/>` + P(polyD(body))
  s += mirror(ring(50, 34, 4) + dot(50, 34, 2))
  if (o.k === 'toad') {
    const r = C.rng('toad')
    for (let i = 0; i < 26; i++) s += ring(46 + r() * 28, 44 + r() * 40, 0.8 + r() * 1.4, 0.6)
    s += mirror(P(smooth(ellipsePts(48, 44, 3, 6, -20, 8))))
  } else {
    s += mirror(P('M51 40 C49 56 50 70 53 84', 'stroke-width="1.4"'))
    if (o.spots) {
      const r = C.rng('frog')
      for (let i = 0; i < 12; i++) s += dot(52 + r() * 16, 46 + r() * 34, 1 + r() * 1.4)
    }
    if (o.stripe) s += P('M60 32 L60 86', 'stroke-width="0.8"')
  }
  return s
}

function treefrog() {
  let s = ''
  s += P('M14 96 C40 90 80 92 108 98', 'stroke-width="1.4"') + P('M14 100 C40 94 80 96 108 102')
  const body = sample([[30, 66], [38, 52], [56, 46], [78, 50], [94, 66], [90, 84], [60, 90], [38, 84]], true, 6)
  s += `<path d="${smooth([[74, 82], [96, 70], [104, 86], [86, 92]])}" ${PAPER}/>`
  s += `<path d="${polyD(body)}" ${PAPER}/>` + P(polyD(body))
  s += ring(44, 54, 5) + dot(44, 54, 2.6) + T('M32 64 Q40 66 50 64')
  s += P('M34 70 Q30 64 36 60', 'stroke-width="0.6"') + P(smooth([[38, 62], [60, 58], [92, 68]], false), 'stroke-width="1.6"')
  s += P('M44 84 L40 94 M40 94 l-3 1 M40 94 l0 3 M40 94 l3 1') + ring(37, 95, 1.2, 0.6) + ring(43, 95, 1.2, 0.6)
  s += P('M92 88 L102 94') + ring(103, 94, 1.4, 0.6)
  return s
}

function salamander() {
  let s = ''
  const body = sample([[18, 58], [26, 46], [40, 44], [60, 48], [80, 50], [98, 52], [112, 58], [98, 64], [80, 66], [60, 68], [40, 70], [26, 70]], true, 6)
  s += `<path d="${polyD(body)}" ${PAPER}/>` + P(polyD(body))
  s += P('M48 48 L42 36 L36 34 M48 66 L44 80 L38 82 M82 50 L86 38 L92 36 M82 66 L88 78 L94 80')
  s += dot(28, 52, 1) + dot(28, 64, 1) + T('M18 58 Q30 60 40 58')
  let d = ''
  for (let x = 42; x < 96; x += 4) d += `M${x} 50q1 3 0 6M${x + 2} 62q1 3 0 6`
  s += H(d) + H(hatch(body, 50, 3.6))
  return s
}

function turtle(o = {}) {
  let s = ''
  if (o.sea) {
    s += mirror(`<path d="${smooth([[48, 46], [30, 34], [10, 34], [20, 44], [44, 58]])}" ${PAPER}/>` + `<path d="${smooth([[50, 80], [38, 92], [30, 96], [44, 96], [54, 86]])}" ${PAPER}/>`)
  } else {
    s += mirror(`<path d="${smooth([[46, 46], [38, 40], [34, 44], [40, 52]])}" ${PAPER}/>` + `<path d="${smooth([[46, 82], [38, 90], [42, 94], [50, 86]])}" ${PAPER}/>`)
    s += P('M60 92 L60 102')
  }
  s += `<path d="${smooth([[54, 34], [56, 22], [60, 18], [64, 22], [66, 34]])}" ${PAPER}/>` + mirror(dot(57.6, 24, 1))
  const shell = sample(ellipsePts(60, 62, o.sea ? 24 : 22, o.sea ? 32 : 30, 0, 20), true, 3)
  s += `<path d="${polyD(shell)}" ${PAPER}/>` + P(polyD(shell))
  s += P('M60 36 L60 88') + P(smooth([[52, 42], [52, 54], [52, 70], [53, 82]], false)) + P(smooth([[68, 42], [68, 54], [68, 70], [67, 82]], false))
  s += P('M52 54 L68 54 M52 70 L68 70') + T('M52 46 L40 44 M52 62 L38 62 M53 78 L41 82 M68 46 L80 44 M68 62 L82 62 M67 78 L79 82')
  if (!o.sea) s += H(hatch(shell, 30, 2.2))
  return s
}

function lizard() {
  let s = ''
  const pts = [[60, 12], [56, 16], [56, 24], [55, 30], [54, 44], [55, 56], [57, 64], [58, 80], [62, 96], [70, 108], [80, 114]]
  const L = sample(pts, false, 4)
  let left = [], right = []
  L.forEach((p, i) => {
    const q = L[Math.min(L.length - 1, i + 1)], pp = L[Math.max(0, i - 1)]
    const dx = q[0] - pp[0], dy = q[1] - pp[1], l = Math.hypot(dx, dy) || 1
    const w = i < 6 ? 4 : i < 12 ? 3.4 : i < 28 ? 5 : Math.max(0.6, 5 - (i - 28) * 0.16)
    left.push([p[0] - (dy / l) * w, p[1] + (dx / l) * w])
    right.push([p[0] + (dy / l) * w, p[1] - (dx / l) * w])
  })
  const body = left.concat(right.reverse())
  s += P('M52 32 L42 28 L38 22 M62 32 L72 30 L78 24 M54 60 L44 64 L40 72 M62 62 L72 66 L76 74')
  s += `<path d="${polyD(body)}" ${PAPER}/>` + P(polyD(body))
  s += dot(56, 20, 0.9) + dot(62, 20, 0.9)
  s += T('M58 30 L58 66') + H(hatch(body, 70, 2.4))
  return s
}

function snake() {
  let s = ''
  const pts = []
  for (let i = 0; i <= 64; i++) {
    const t = rad(i * 11)
    const r = 34 - i * 0.42
    pts.push([60 + Math.cos(t) * r, 66 + Math.sin(t) * r * 0.62])
  }
  const W = (i) => 5 - Math.max(0, (i - 44) * 0.2)
  let left = [], right = []
  pts.forEach((p, i) => {
    const q = pts[Math.min(pts.length - 1, i + 1)], pp = pts[Math.max(0, i - 1)]
    const dx = q[0] - pp[0], dy = q[1] - pp[1], l = Math.hypot(dx, dy) || 1
    left.push([p[0] - (dy / l) * W(i), p[1] + (dx / l) * W(i)])
    right.push([p[0] + (dy / l) * W(i), p[1] - (dx / l) * W(i)])
  })
  const body = left.concat(right.reverse())
  s += `<path d="${smooth(body, true)}" ${PAPER}/>` + P(smooth(body, true))
  let d = ''
  for (let i = 2; i < 60; i += 3) d += `M${C.r1(left[i][0])} ${C.r1(left[i][1])}L${C.r1(right[i][0])} ${C.r1(right[i][1])}`
  s += P(d, 'stroke-width="0.7"')
  // 头
  const h = [94, 66]
  s += `<path d="${smooth([[90, 60], [102, 54], [112, 58], [110, 66], [98, 70], [90, 70]])}" ${PAPER}/>` + dot(104, 59, 1.1) + T('M98 60 L104 64 M100 58 L106 56') + P('M112 62 l5 -1 m-5 1 l5 2')
  return s
}

// ———— 其他 ————
function earthworm() {
  let s = ''
  const pts = sample([[14, 80], [26, 60], [44, 56], [60, 70], [76, 82], [94, 72], [106, 50]], false, 8)
  let left = [], right = []
  pts.forEach((p, i) => {
    const q = pts[Math.min(pts.length - 1, i + 1)], pp = pts[Math.max(0, i - 1)]
    const dx = q[0] - pp[0], dy = q[1] - pp[1], l = Math.hypot(dx, dy) || 1
    const w = 3.4 * Math.min(1, i / 6, (pts.length - 1 - i) / 4) + 0.6
    left.push([p[0] - (dy / l) * w, p[1] + (dx / l) * w])
    right.push([p[0] + (dy / l) * w, p[1] - (dx / l) * w])
  })
  const body = left.concat(right.reverse())
  s += `<path d="${polyD(body)}" ${PAPER}/>` + P(polyD(body))
  let d = ''
  for (let i = 2; i < pts.length - 2; i += 2) d += `M${C.r1(left[i][0])} ${C.r1(left[i][1])}L${C.r1(right[right.length - 1 - i][0])} ${C.r1(right[right.length - 1 - i][1])}`
  s += H(d)
  const a = 9, b = 13
  s += P(`M${C.r1(left[a][0])} ${C.r1(left[a][1])}L${C.r1(right[right.length - 1 - a][0])} ${C.r1(right[right.length - 1 - a][1])}M${C.r1(left[b][0])} ${C.r1(left[b][1])}L${C.r1(right[right.length - 1 - b][0])} ${C.r1(right[right.length - 1 - b][1])}`, 'stroke-width="1.6"')
  s += T('M10 94 Q40 90 60 96 T110 92') + H('M20 100h14M50 101h20M84 99h16')
  return s
}

function snail() {
  let s = ''
  s += `<path d="${smooth([[16, 92], [26, 82], [50, 80], [86, 82], [104, 90], [96, 96], [30, 96]])}" ${PAPER}/>` + P(smooth([[16, 92], [26, 82], [50, 80], [86, 82], [104, 90], [96, 96], [30, 96]]))
  s += P('M26 84 L18 66 M30 82 L26 64') + dot(18, 66, 1.4) + dot(26, 64, 1.4)
  const pts = []
  for (let i = 0; i <= 90; i++) {
    const t = rad(i * 10)
    const r = 30 * Math.exp(-0.0035 * i * 10)
    pts.push([66 + Math.cos(t) * r * Math.max(0.08, 1 - i / 90), 56 + Math.sin(t) * r * Math.max(0.08, 1 - i / 90)])
  }
  s += `<circle cx="66" cy="56" r="30" ${PAPER}/>` + P(smooth(pts.filter((_, i) => i % 2 === 0), false))
  s += H(hatch(ellipsePts(66, 56, 28, 28, 0, 24), 60, 3))
  s += T('M40 80 Q36 64 44 46')
  return s
}

module.exports = { cone, cowrie, lambis, murex, helmet, turban, abalone, scallop, bivalve, spire, nautilus, argonaut, tusk, starfish, urchin, sanddollar, fish, frog, treefrog, salamander, turtle, lizard, snake, earthworm, snail }
