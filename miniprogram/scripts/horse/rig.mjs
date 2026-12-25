/**
 * 「马上有」骨架画法 —— 静态形象与全部动画帧的**唯一画源**。
 *
 * 形象依据：长春店黑马标本实拍（小程序「马上有」页头图）：
 *   低头 · 鬃毛又长又直、盖住半边脖子 · 额发垂到眼前 · 腿细长 · 肩与臀各有一块油亮高光 · 长直尾。
 *
 * 画布 300×240，朝右。角度单位为度；腿的角度以竖直向下为 0，向前为正。
 */
export const VB = [300, 240]
/** 精灵图单格像素与网格（出图脚本、组件样式、守卫共用这一份） */
export const CELL = [240, 192]
export const SHEETS = { run: { cols: 4, rows: 3 }, idle: { cols: 5, rows: 5 }, nod: { cols: 5, rows: 4 } }
const R = Math.PI / 180
const n1 = (v) => Math.round(v * 10) / 10
const lerp = (a, b, t) => a + (b - a) * t

/** Catmull-Rom 闭合 / 开放曲线 → 三次贝塞尔 */
export function curve(ps, closed = true) {
  const n = ps.length
  const g = (i) => (closed ? ps[(i + n) % n] : ps[Math.max(0, Math.min(n - 1, i))])
  let d = `M${n1(ps[0][0])} ${n1(ps[0][1])}`
  for (let i = 0; i < (closed ? n : n - 1); i += 1) {
    const [a, b, c, e] = [g(i - 1), g(i), g(i + 1), g(i + 2)]
    d += `C${n1(b[0] + (c[0] - a[0]) / 6)} ${n1(b[1] + (c[1] - a[1]) / 6)} ${n1(c[0] - (e[0] - b[0]) / 6)} ${n1(c[1] - (e[1] - b[1]) / 6)} ${n1(c[0])} ${n1(c[1])}`
  }
  return d + (closed ? 'Z' : '')
}

/** 变宽笔触：中线 + 半宽 → 闭合轮廓；tip=false 时末端收尖 */
export function brush(ps, ws, tip = true) {
  const n = ps.length
  const L = []
  const Q = []
  let cap = []
  for (let i = 0; i < n; i += 1) {
    const a = ps[Math.max(0, i - 1)]
    const b = ps[Math.min(n - 1, i + 1)]
    const m = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
    const [dx, dy] = [(b[0] - a[0]) / m, (b[1] - a[1]) / m]
    const [x, y] = ps[i]
    const w = ws[i]
    L.push([x - dy * w, y + dx * w])
    Q.push([x + dy * w, y - dx * w])
    if (i === n - 1 && tip) cap = [[x + (dx - dy) * w * 0.72, y + (dy + dx) * w * 0.72], [x + dx * w, y + dy * w], [x + (dx + dy) * w * 0.72, y + (dy - dx) * w * 0.72]]
  }
  return curve([...L, ...cap, ...Q.reverse()])
}
const down = (p, ang, len) => [p[0] + Math.sin(ang * R) * len, p[1] + Math.cos(ang * R) * len]
const rot = (p, o, ang) => {
  const [s, c] = [Math.sin(ang * R), Math.cos(ang * R)]
  return [o[0] + (p[0] - o[0]) * c - (p[1] - o[1]) * s, o[1] + (p[0] - o[0]) * s + (p[1] - o[1]) * c]
}

/** 站姿：照片里的样子 —— 低着头、四腿直立、鬃毛与尾巴自然垂下 */
export const STAND = {
  y: 0, pitch: 0, neck: 62, head: 58, flow: 0, sway: 0, tail: 0, tailSway: 0, ear: 0, mood: 'calm', cheek: true,
  legs: { hf: [15, 17, -2], hn: [-1, 10, -6], ff: [15, 2, 0], fn: [-8, -2, -4] },
}

/**
 * 一条腿：上段 → 下段 → 蹄。[上段角, 下段回折, 蹄再回折]，回折为正 = 向后收
 */
function leg(root, [a, k, h], hind, near) {
  const s = near ? 1 : 0.94
  const u = (hind ? 42 : 41) * s
  const l = (hind ? 43 : 42) * s
  const p1 = down(root, a, u)
  const p2 = down(p1, a - k, l)
  const p3 = down(p2, a - k - h, 9)
  const w = hind ? [19, 9.5, 5.4, 6.2] : [15, 8.2, 5.2, 6]
  const mid = [lerp(root[0], p1[0], 0.55), lerp(root[1], p1[1], 0.55)]
  const shin = [lerp(p1[0], p2[0], 0.55), lerp(p1[1], p2[1], 0.55)]
  const shank = brush([root, mid, p1, shin, p2, p3], [w[0], lerp(w[0], w[1], 0.62), w[1], w[2], w[3], w[3]], false)
  // 蹄：一块圆角梯形，和腿之间留一道白线
  const f = a - k - h
  const q = down(p2, f, 3.5)
  const tr = (x, y) => rot([q[0] + x, q[1] + y], q, -f)
  const hoof = curve([tr(-6.6, 3), tr(6.6, 3), tr(9.6, 13.5), tr(7.6, 16.5), tr(-6.6, 16.5), tr(-8.6, 13.5)])
  return { shank, hoof, foot: q[1] + 16.5 }
}

/**
 * 画一匹马。
 * @param pose  见 STAND
 * @param c     { ink, line, red }；line = 白线颜色（透空版用 mask 时传 '#000'）
 * @param detail false = 纯剪影
 */
export function horse(pose = {}, c = {}, detail = true) {
  const p = { ...STAND, ...pose, legs: { ...STAND.legs, ...(pose.legs || {}) } }
  const { ink = '#1f1b16', line = '#f4eedf', red = '#9e3b2e' } = c
  const F = (d, x = '') => `<path fill="${ink}" d="${d}"${x}/>`
  const FG = (d, w = 2.2) => (detail ? `<path fill="${ink}" stroke="${line}" stroke-width="${w * 2}" stroke-linejoin="round" paint-order="stroke" d="${d}"/>` : `<path fill="${ink}" stroke="${ink}" stroke-width="1.4" d="${d}"/>`)
  const S = (d, w, col = line) => `<path d="${d}" fill="none" stroke="${col}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`
  const O = (x, y, r, col = line) => `<circle cx="${n1(x)}" cy="${n1(y)}" r="${r}" fill="${col}"/>`
  const C0 = [142, 112]
  const B = (x, y) => { const q = rot([x, y], C0, p.pitch); return [q[0] + (p.x || 0), q[1] + p.y] }

  // —— 躯干：油亮、紧实，背线平，腹线向后收
  const body = curve([B(74, 104), B(84, 86), B(108, 80), B(136, 84), B(162, 80), B(184, 78), B(202, 92), B(206, 114), B(194, 132), B(168, 138), B(138, 136), B(110, 128), B(88, 128), B(76, 118)])
  // —— 颈与头
  const N = B(186, 100)
  const nk = p.neck
  const dir = [Math.sin(nk * R), -Math.cos(nk * R)]
  const nrm = [-dir[1], dir[0]] // 指向颈下侧
  const NL = 62
  const arch = 9
  const along = (t, off = 0) => [N[0] + dir[0] * NL * t - nrm[0] * (Math.sin(Math.PI * t) * arch) + nrm[0] * off, N[1] + dir[1] * NL * t - nrm[1] * (Math.sin(Math.PI * t) * arch) + nrm[1] * off]
  const neck = brush([along(-0.22), along(0.05), along(0.38), along(0.7), along(1)], [26, 27, 21, 16.5, 14])
  const H = along(1)
  const hd = (x, y) => rot([H[0] + x * 1.12, H[1] + y * 1.14], H, p.head)
  const head = curve([hd(-11, -6), hd(-2, -13), hd(12, -14), hd(28, -10), hd(44, -6), hd(54, -1), hd(56, 7), hd(49, 13), hd(38, 11.5), hd(24, 14), hd(10, 16), hd(-4, 14), hd(-12, 5)])
  const ear = (dx, lean) => { const e = (x, y) => { const q = rot([x, y], [0, 0], lean + p.ear - Math.max(0, p.head - 24) * 0.95); return hd(dx + q[0], -10 + q[1]) }; return curve([e(-5.5, 1), e(-5, -11), e(0.5, -21), e(5, -11), e(5, 1)]) }

  // —— 鬃毛：又长又直，一绺一绺从颈脊盖下来；flow 0 = 垂下，1 = 向后飘
  const lock = (t, len, w, i) => {
    const o = along(t, -(lerp(25, 13, t) - 3))
    const hang = 4 + p.sway * (0.6 + 0.12 * i)
    const back = -(98 + i * 3 + p.sway * 1.6)
    const a = lerp(hang, back, p.flow)
    const curl = lerp(-3, 16 + p.sway * 0.8, p.flow)
    const q1 = down(o, a + curl * 0.5, len * 0.36)
    const q2 = down(q1, a, len * 0.36)
    const q3 = down(q2, a - curl * 0.7, len * 0.28)
    return { d: brush([o, q1, q2, q3], [w, w * 1.04, w * lerp(0.9, 0.62, p.flow), w * lerp(0.42, 0.06, p.flow)], false), mid: [o, q1, q2, q3] }
  }
  const locks = p.flow > 0.5 ? [[0.02, 40, 9], [0.22, 50, 10], [0.43, 56, 10], [0.64, 54, 9.5], [0.86, 48, 9]] : [[0.0, 44, 10], [0.2, 52, 10.5], [0.41, 55, 10.5], [0.62, 50, 10], [0.83, 42, 9.5]]
  const crest = brush([along(-0.18, -21), along(0.1, -21), along(0.4, -17), along(0.72, -12.5), along(1.02, -9)], [6, 8, 8, 8, 7])
  const mane = locks.map(([t, l, w], i) => lock(t, l, w, i))
  const fo = hd(3, -12)
  const fa = lerp(6, -62, p.flow * 0.55)
  const fore = brush([hd(-2, -13), fo, down(fo, lerp(34, -40, p.flow) + p.sway * 0.4, 10), down(down(fo, lerp(34, -40, p.flow) + p.sway * 0.4, 10), fa + p.sway * 0.5, 15)], [2.5, 5, 4.2, 0.6], false)

  // —— 尾：长直，站立时垂到飞节，奔跑时拉平
  const T0 = B(80, 96)
  const ta = lerp(-16, -84, p.tail)
  const tp = [T0]
  const tl = p.tail > 0.5 ? [15, 18, 20, 20] : [18, 22, 26, 24]
  ;[ta - 26 * (1 - p.tail), ta + 6, ta + 12 + p.tailSway * 0.7, ta + 10 + p.tailSway * 1.5].forEach((a, i) => tp.push(down(tp[i], a, tl[i])))
  const tail = brush(tp, [7.5, 10, 11.5, 9.5, 2.4], false)

  const L = {
    hf: leg(B(106, 112), p.legs.hf, true, false), hn: leg(B(94, 110), p.legs.hn, true, true),
    ff: leg(B(182, 116), p.legs.ff, false, false), fn: leg(B(192, 114), p.legs.fn, false, true),
  }
  const legOut = (q) => F(q.shank) + (detail ? FG(q.hoof, 1.5) : F(q.hoof))
  let o = F(tail) + legOut(L.hf) + legOut(L.ff)
  o += F(ear(9, 20))
  o += F(body) + F(neck)
  o += FG(head, 0.01) + legOut(L.hn) + legOut(L.fn)
  o += F(crest)
  if (detail) {
    // 高光：肩一弧、臀一弧、肋下一道水波 —— 照片里最亮的三处
    const w = (x, y) => { const q = B(x, y); return `${n1(q[0])} ${n1(q[1])}` }
    if (p.flow > 0.5) o += S(`M${w(188, 98)}C${w(180, 104)} ${w(178, 114)} ${w(183, 123)}`, 4.6)
    else o += S(`M${w(184, 122)}C${w(181, 129)} ${w(182, 137)} ${w(187, 143)}`, 4.2)
    o += S(`M${w(94, 92)}C${w(84, 98)} ${w(82, 108)} ${w(87, 117)}`, 4.6)
    o += S(`M${w(108, 104)}Q${w(115, 97)} ${w(122, 104)}Q${w(129, 111)} ${w(136, 104)}Q${w(143, 97)} ${w(150, 104)}${p.flow > 0.5 ? `Q${w(157, 111)} ${w(164, 104)}` : ''}`, 4.6)
  }
  // 鬃毛是一整片长发：先统一勾一圈白边，再填实，最后只在绺与绺之间留细白线
  if (detail && p.flow <= 0.5) o += mane.map((m) => FG(m.d, 1.5)).join('')
  o += mane.map((m) => F(m.d)).join('') + F(crest)
  if (detail) {
    for (let i = 0; i < mane.length - 1; i += 1) {
      const pt = (k) => [lerp(mane[i].mid[k][0], mane[i + 1].mid[k][0], 0.5), lerp(mane[i].mid[k][1], mane[i + 1].mid[k][1], 0.5)]
      const e = [lerp(pt(2)[0], pt(3)[0], 0.55), lerp(pt(2)[1], pt(3)[1], 0.55)]
      const st = [lerp(pt(0)[0], pt(1)[0], 0.85), lerp(pt(0)[1], pt(1)[1], 0.85)]
      o += S(curve([st, pt(1), pt(2), e], false), 1.9)
    }
  }
  o += F(ear(1, 4)) + (p.flow > 0.5 ? F(fore) : FG(fore, 1.5))
  if (detail) {
    const e = hd(21, -1)
    const r = 7.2
    const dirv = rot([1, 0.1], [0, 0], p.head * 0.35)
    if (p.mood === 'happy') { const [a, m, b] = [hd(15, 1), hd(21, -8), hd(27, 1)]; o += S(`M${n1(a[0])} ${n1(a[1])}Q${n1(m[0])} ${n1(m[1])} ${n1(b[0])} ${n1(b[1])}`, 3) } else if (p.mood === 'sleep') { const [a, m, b] = [hd(15, -2), hd(21, 5), hd(27, -2)]; o += S(`M${n1(a[0])} ${n1(a[1])}Q${n1(m[0])} ${n1(m[1])} ${n1(b[0])} ${n1(b[1])}`, 3) } else if (p.mood === 'wow') { o += O(e[0], e[1], 8.4) + O(e[0], e[1], 3.2, ink) } else {
      o += O(e[0], e[1], r) + O(e[0] + dirv[0] * 1.8, e[1] + dirv[1] * 1.8, 4.4, ink) + O(e[0] + 3, e[1] - 1.6, 1.4)
    }
    const nz = hd(49, 1.5)
    o += O(nz[0], nz[1], 2)
    const [m1, m2, m3] = [hd(40, 7), hd(45, 10), hd(51, 7.5)]
    o += S(`M${n1(m1[0])} ${n1(m1[1])}Q${n1(m2[0])} ${n1(m2[1])} ${n1(m3[0])} ${n1(m3[1])}`, 2.2)
    if (p.cheek && red) { const k = hd(13, 8.5); o += O(k[0], k[1], 4.6, red) }
  }
  return { svg: o, foot: Math.max(...Object.values(L).map((q) => q.foot)) }
}

/** 奔跑：t ∈ [0,1) 一个步态循环。后腿先发力，前后近似反相，一次腾空 */
export function gallop(t) {
  const c = (x) => Math.cos(2 * Math.PI * x)
  const s = (x) => Math.sin(2 * Math.PI * x)
  const fl = (x, pow = 1.25) => Math.pow(Math.max(0, -s(x)), pow)
  const hind = (x) => [6 + 46 * c(x), 8 + 74 * fl(x) + 10 * Math.max(0, s(x)), 16 * fl(x - 0.05) - 4]
  const front = (x) => [2 + 48 * c(x), 2 + 96 * fl(x), 22 * fl(x - 0.08) - 4]
  return {
    x: 8, y: -10 - 7 * c(t - 0.22), pitch: 5 * s(t - 0.02), neck: 47 + 7 * c(t - 0.45), head: 24 + 6 * c(t - 0.4),
    flow: 1, sway: 8 * s(t + 0.1), tail: 1, tailSway: 13 * s(t - 0.1), ear: -24, mood: 'calm',
    legs: { hn: hind(t), hf: hind(t - 0.09), fn: front(t - 0.5), ff: front(t - 0.4) },
  }
}

/** 静立：先甩尾、眨一次眼，再抬前蹄刨两下地（t ∈ [0,1)，首尾相接） */
const PAW = [[0.5, 0], [0.58, 1], [0.66, 0.25], [0.74, 1], [0.84, 0], [1, 0]]
const PAW_AT = [[0.5, 0], [0.58, 0.3], [0.66, -1], [0.74, 0.6], [0.84, -0.7], [0.94, 0], [1, 0]]
const track = (k, t) => {
  for (let i = 0; i < k.length - 1; i += 1) if (t >= k[i][0] && t <= k[i + 1][0]) { const q = (t - k[i][0]) / (k[i + 1][0] - k[i][0]); return lerp(k[i][1], k[i + 1][1], q * q * (3 - 2 * q)) }
  return 0
}
export function idle(t) {
  const s = (x) => Math.sin(2 * Math.PI * x)
  const bump = (at, w) => Math.exp(-(((t - at) / w) ** 2))
  const up = track(PAW, t) // 蹄离地多少
  const fwd = track(PAW_AT, t) // 蹄在身前（正）还是刨到身后（负）
  return {
    neck: 62 + 1.4 * s(t) + 3 * up, head: 58 + 1.6 * s(t - 0.08) + 3 * up, sway: 1.6 * s(t - 0.15) + 2.5 * fwd,
    tailSway: 15 * s(t * 2) * bump(0.24, 0.2), ear: -16 * bump(0.56, 0.05) - 9 * bump(0.72, 0.04),
    mood: t > 0.4 && t < 0.47 ? 'sleep' : 'calm',
    legs: { fn: [-8 + 34 * up + 9 * fwd, -2 + 62 * up, -4 + 14 * up] },
  }
}

/** 点头应一声：抬头 → 深深一低 → 回到原位（t ∈ [0,1)，后段停住） */
export function nod(t) {
  const k = [[0, 0], [0.18, -1], [0.3, -0.92], [0.48, 0.55], [0.6, 0.12], [0.7, 0], [1, 0]]
  let v = 0
  for (let i = 0; i < k.length - 1; i += 1) if (t >= k[i][0] && t <= k[i + 1][0]) { const q = (t - k[i][0]) / (k[i + 1][0] - k[i][0]); const e = q * q * (3 - 2 * q); v = lerp(k[i][1], k[i + 1][1], e) }
  return { neck: 62 + 24 * v, head: 58 + 30 * v, sway: 5 * v, tailSway: -9 * v, ear: v < 0 ? 0 : -8 * v, mood: t > 0.08 && t < 0.72 ? 'happy' : 'calm' }
}
