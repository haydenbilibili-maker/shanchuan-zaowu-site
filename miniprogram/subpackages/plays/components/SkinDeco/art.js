/**
 * 圣诞皮肤的图（2026-12-07）：与山海图鉴同一刻版笔法 —— 单色描线为主，只在果实与挂饰上点色。
 * 全部是运行时生成的纯路径 SVG（<image> 可渲染），不占图片资源。
 */
const PINE = '#7FA88A'
const PINE_DK = '#4F7A5E'
const BERRY = '#C2463A'
const GOLD = '#C4A76C'

const r1 = (n) => Math.round(n * 10) / 10
const uri = (svg) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)

/** 松枝花环：一条下垂的绳上排松针簇，间隔挂红果与金色挂饰 / 小星 */
function garland(w = 750, h = 110, sag = 34) {
  const y0 = 12
  const at = (x) => y0 + sag * (1 - Math.pow((x - w / 2) / (w / 2), 2))
  let needles = ''
  let dark = ''
  for (let x = 4; x < w; x += 7) {
    const y = at(x)
    const k = (x * 37) % 11
    for (let j = -2; j <= 2; j++) {
      const a = (j * 22 + (k - 5) * 3) * Math.PI / 180
      const L = 10 + ((x + j * 13) % 5)
      const dx = Math.sin(a) * L, dy = Math.cos(a) * L
      const s = `M${r1(x)} ${r1(y)}l${r1(dx)} ${r1(dy * 0.9)}M${r1(x)} ${r1(y)}l${r1(dx * 0.8)} ${r1(-dy * 0.55)}`
      if ((x + j) % 3) needles += s
      else dark += s
    }
  }
  let berries = ''
  let hangs = ''
  for (let x = 40; x < w; x += 92) {
    const y = at(x)
    berries += `<circle cx="${r1(x - 4)}" cy="${r1(y + 4)}" r="3.6"/><circle cx="${r1(x + 3)}" cy="${r1(y + 6)}" r="3.6"/><circle cx="${r1(x)}" cy="${r1(y - 1)}" r="3.2"/>`
    const hx = x + 46, hy = at(hx)
    const drop = 18 + ((x / 92) % 3) * 8
    if (hx < w - 10) {
      if ((x / 92) % 2 < 1) {
        hangs += `<path d="M${r1(hx)} ${r1(hy)}v${drop}"/><circle cx="${r1(hx)}" cy="${r1(hy + drop + 7)}" r="7"/><path d="M${r1(hx - 3)} ${r1(hy + drop)}h6M${r1(hx - 5)} ${r1(hy + drop + 7)}q5 -3 10 0" stroke-width="1"/>`
      } else {
        hangs += `<path d="M${r1(hx)} ${r1(hy)}v${drop}"/>` + star(hx, hy + drop + 7, 7)
      }
    }
  }
  return uri(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" fill="none" stroke-linecap="round">` +
    `<path d="M0 ${y0} Q${w / 2} ${y0 + sag * 2} ${w} ${y0}" stroke="${PINE_DK}" stroke-width="2"/>` +
    `<path d="${needles}" stroke="${PINE}" stroke-width="1.4"/><path d="${dark}" stroke="${PINE_DK}" stroke-width="1.4"/>` +
    `<g fill="${BERRY}">${berries}</g><g stroke="${GOLD}" stroke-width="1.4">${hangs}</g></svg>`)
}

function star(cx, cy, r) {
  let d = ''
  for (let i = 0; i < 10; i++) {
    const a = (-90 + i * 36) * Math.PI / 180
    const rr = i % 2 ? r * 0.45 : r
    d += `${i ? 'L' : 'M'}${r1(cx + Math.cos(a) * rr)} ${r1(cy + Math.sin(a) * rr)}`
  }
  return `<path d="${d}Z"/>`
}

/** 节日卡上的刻版小图：冬青两叶三果 + 一颗松塔 */
function holly() {
  const leaf = (x, y, a, L) => {
    const pts = []
    for (let i = 0; i <= 8; i++) {
      const u = i / 8, w = Math.sin(u * Math.PI) * L * 0.32 * (i % 2 ? 1.25 : 0.85)
      pts.push([u * L, -w])
    }
    for (let i = 7; i >= 1; i--) {
      const u = i / 8, w = Math.sin(u * Math.PI) * L * 0.32 * (i % 2 ? 1.25 : 0.85)
      pts.push([u * L, w])
    }
    const c = Math.cos(a), s = Math.sin(a)
    const P = pts.map(([u, v]) => `${r1(x + u * c - v * s)} ${r1(y + u * s + v * c)}`)
    const mid = `M${r1(x)} ${r1(y)}L${r1(x + L * 0.9 * c)} ${r1(y + L * 0.9 * s)}`
    let veins = ''
    for (let k = 1; k < 4; k++) {
      const u = (L * k) / 4.4
      veins += `M${r1(x + u * c)} ${r1(y + u * s)}l${r1(L * 0.12 * c - L * 0.16 * s)} ${r1(L * 0.12 * s + L * 0.16 * c)}M${r1(x + u * c)} ${r1(y + u * s)}l${r1(L * 0.12 * c + L * 0.16 * s)} ${r1(L * 0.12 * s - L * 0.16 * c)}`
    }
    return `<path d="M${P.join('L')}Z" fill="#1F2A22" stroke="${PINE}" stroke-width="1.6"/><path d="${mid}" stroke="${PINE}" stroke-width="1.2"/><path d="${veins}" stroke="${PINE_DK}" stroke-width="0.9"/>`
  }
  let cone = ''
  for (let r = 0; r < 6; r++) {
    for (let k = 0; k < 3; k++) {
      const x = 84 + (k - 1) * 9 + (r % 2) * 4.5, y = 62 + r * 7
      cone += `M${r1(x - 5)} ${r1(y + 3)}Q${r1(x)} ${r1(y - 5)} ${r1(x + 5)} ${r1(y + 3)}`
    }
  }
  return uri('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" fill="none" stroke-linecap="round" stroke-linejoin="round">' +
    `<path d="M84 52l-2 -10" stroke="${GOLD}" stroke-width="1.4"/><path d="${cone}" stroke="${GOLD}" stroke-width="1.3"/>` +
    leaf(50, 58, -2.6, 46) + leaf(52, 62, -0.5, 42) +
    `<g fill="${BERRY}"><circle cx="48" cy="60" r="6"/><circle cx="58" cy="66" r="5.4"/><circle cx="44" cy="70" r="5"/></g>` +
    `<g fill="#F2D9C9"><circle cx="46" cy="58" r="1.4"/><circle cx="56.5" cy="64.4" r="1.2"/></g>` +
    `<g stroke="${GOLD}" stroke-width="1.2">${star(24, 24, 6)}${star(98, 22, 4)}</g></svg>`)
}

// ———————————— 新年 ————————————
const CHAMP = '#E0C48A'

/** 烟花：三团放射金线（末端小点），间以小星 */
function fireworks(w = 750, h = 150) {
  const burst = (cx, cy, r, n, rot) => {
    let d = ''
    let dots = ''
    for (let i = 0; i < n; i++) {
      const a = ((360 / n) * i + rot) * Math.PI / 180
      const r0 = r * 0.22, r1x = r * (i % 2 ? 0.78 : 1)
      d += `M${r1(cx + Math.cos(a) * r0)} ${r1(cy + Math.sin(a) * r0)}L${r1(cx + Math.cos(a) * r1x)} ${r1(cy + Math.sin(a) * r1x)}`
      dots += `<circle cx="${r1(cx + Math.cos(a) * (r1x + 5))}" cy="${r1(cy + Math.sin(a) * (r1x + 5))}" r="${i % 2 ? 1.6 : 2.2}"/>`
    }
    return `<path d="${d}" stroke="${GOLD}" stroke-width="1.4"/><g fill="${CHAMP}">${dots}</g><circle cx="${cx}" cy="${cy}" r="3" fill="${CHAMP}"/>`
  }
  return uri(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" fill="none" stroke-linecap="round">` +
    burst(110, 70, 52, 20, 4) + burst(380, 52, 40, 16, 10) + burst(630, 76, 56, 22, 0) +
    `<g stroke="${GOLD}" stroke-width="1.2">${star(250, 30, 6)}${star(505, 110, 5)}${star(40, 132, 4)}${star(720, 22, 4)}</g></svg>`)
}

/** 新年卡：怀表停在十二点，表链上挂一颗小星 */
function clock() {
  let ticks = ''
  for (let i = 0; i < 60; i++) {
    const a = (i * 6 - 90) * Math.PI / 180
    const r0 = i % 5 ? 36 : 32
    ticks += `M${r1(60 + Math.cos(a) * r0)} ${r1(64 + Math.sin(a) * r0)}L${r1(60 + Math.cos(a) * 39)} ${r1(64 + Math.sin(a) * 39)}`
  }
  return uri('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" fill="none" stroke-linecap="round" stroke-linejoin="round">' +
    `<circle cx="60" cy="64" r="44" stroke="${GOLD}" stroke-width="2.4"/><circle cx="60" cy="64" r="40" stroke="${GOLD}" stroke-width="1"/>` +
    `<path d="${ticks}" stroke="${GOLD}" stroke-width="1"/>` +
    `<path d="M60 64L60 34M60 64L60 40" stroke="${CHAMP}" stroke-width="2.4"/><circle cx="60" cy="64" r="2.6" fill="${CHAMP}"/>` +
    `<path d="M54 18h12v6H54zM60 18c0 -6 -2 -10 -6 -12" stroke="${GOLD}" stroke-width="1.6"/>` +
    `<path d="M66 12c10 -6 22 -2 28 8" stroke="${GOLD}" stroke-width="1" stroke-dasharray="2 3"/>` +
    `<g stroke="${CHAMP}" stroke-width="1.2">${star(98, 26, 6)}${star(20, 30, 4)}${star(104, 98, 4)}</g></svg>`)
}

/** 新年细条：一串金色小星与圆点 */
function sparkleStrip(w = 750, h = 44) {
  let g = ''
  for (let x = 20, i = 0; x < w; x += 46, i++) g += i % 3 === 1 ? star(x, 20, 6) : `<circle cx="${x}" cy="${20 + (i % 2 ? 4 : -2)}" r="${i % 2 ? 2 : 2.8}" fill="${CHAMP}"/>`
  return uri(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" fill="none" stroke-linecap="round"><path d="M0 20 Q${w / 2} 30 ${w} 20" stroke="${GOLD}" stroke-width="0.8" stroke-dasharray="3 5"/><g stroke="${GOLD}" stroke-width="1.2">${g}</g></svg>`)
}

// ———————————— 春节 ————————————
const LACQUER = '#B23A2E'

/** 一盏宫灯：朱漆灯身 + 金骨 + 流苏（单独一张，前端逐盏轻摆） */
function lantern() {
  return uri('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 120" fill="none" stroke-linecap="round" stroke-linejoin="round">' +
    `<path d="M30 0v14" stroke="${GOLD}" stroke-width="1.4"/><path d="M20 14h20v6H20z" fill="${GOLD}"/>` +
    `<path d="M30 20C8 22 4 40 4 52s4 30 26 32c22 -2 26 -20 26 -32S52 22 30 20Z" fill="${LACQUER}" stroke="${GOLD}" stroke-width="1.4"/>` +
    `<path d="M30 20c-10 4 -14 18 -14 32s4 28 14 32M30 20c10 4 14 18 14 32s-4 28 -14 32M30 20v64" stroke="${GOLD}" stroke-width="1"/>` +
    `<path d="M20 84h20v6H20z" fill="${GOLD}"/><path d="M30 90v6M24 96h12" stroke="${GOLD}" stroke-width="1.4"/>` +
    `<path d="M25 96l-1 20M28 96l-0.5 22M30 96v22M32 96l0.5 22M35 96l1 20" stroke="${LACQUER}" stroke-width="1.2"/></svg>`)
}

/** 春节花枝：一枝红梅（刻版线描枝干 + 朱红五瓣） */
function plum(w = 300, h = 120) {
  const flower = (x, y, r) => {
    let p = ''
    for (let i = 0; i < 5; i++) {
      const a = (i * 72 - 90) * Math.PI / 180
      p += `<circle cx="${r1(x + Math.cos(a) * r * 0.62)}" cy="${r1(y + Math.sin(a) * r * 0.62)}" r="${r1(r * 0.5)}"/>`
    }
    return `<g fill="${LACQUER}" stroke="#E7A79B" stroke-width="0.6">${p}</g><circle cx="${x}" cy="${y}" r="${r1(r * 0.24)}" fill="${GOLD}"/>`
  }
  return uri(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" fill="none" stroke-linecap="round">` +
    `<path d="M0 14C60 18 110 30 150 54S230 92 296 96" stroke="#8C6A4A" stroke-width="3.2"/>` +
    `<path d="M90 28c8 -12 22 -18 36 -18M160 58c4 12 14 22 28 26M220 78c8 -10 22 -14 34 -12" stroke="#8C6A4A" stroke-width="1.8"/>` +
    flower(126, 12, 10) + flower(188, 84, 11) + flower(254, 66, 9) + flower(150, 54, 8) + flower(60, 18, 7) + flower(286, 94, 7) +
    `<g fill="#E7A79B"><circle cx="104" cy="30" r="3"/><circle cx="210" cy="80" r="3"/><circle cx="236" cy="96" r="2.6"/></g></svg>`)
}

/** 春节卡：一盏灯 + 一枝梅 + 金色「福」斗方的框（字由页面文字写，不画字） */
function chunjieCard() {
  return uri('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" fill="none" stroke-linecap="round" stroke-linejoin="round">' +
    `<path d="M60 10l40 40 -40 40 -40 -40z" fill="${LACQUER}" stroke="${GOLD}" stroke-width="1.6"/><path d="M60 20l30 30 -30 30 -30 -30z" stroke="${GOLD}" stroke-width="0.8"/>` +
    `<path d="M44 46h32M46 54h28M60 36v30M50 62h20" stroke="${CHAMP}" stroke-width="2"/>` +
    `<path d="M8 104C30 100 48 104 66 112" stroke="#8C6A4A" stroke-width="2"/>` +
    `<g fill="${LACQUER}" stroke="#E7A79B" stroke-width="0.6"><circle cx="24" cy="100" r="4"/><circle cx="30" cy="104" r="4"/><circle cx="20" cy="106" r="4"/></g>` +
    `<circle cx="25" cy="103" r="1.4" fill="${GOLD}"/><g stroke="${GOLD}" stroke-width="1.2">${star(100, 104, 5)}</g></svg>`)
}

/** 春节细条：一根红绳挂一排小灯 */
function lanternStrip(w = 750, h = 54) {
  let g = ''
  for (let x = 40; x < w; x += 90) {
    g += `<path d="M${x} 6v8" stroke="${GOLD}" stroke-width="1"/><ellipse cx="${x}" cy="24" rx="9" ry="11" fill="${LACQUER}" stroke="${GOLD}" stroke-width="1"/><path d="M${x} 13v22M${x - 5} 14c-3 4 -3 16 0 20M${x + 5} 14c3 4 3 16 0 20" stroke="${GOLD}" stroke-width="0.7"/><path d="M${x} 35v10" stroke="${LACQUER}" stroke-width="1.2"/>`
  }
  return uri(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" fill="none" stroke-linecap="round"><path d="M0 6H${w}" stroke="${LACQUER}" stroke-width="1.4"/>${g}</svg>`)
}

// ———————————— 节气四季 ————————————
/**
 * 四季各一枝，从右上角探入，左侧留白（2026-12-27 重画：原来是整条等距的小点，像彩灯不像花木）。
 * 每季六个节气，枝上的样子跟着走 —— stage 0–5 对应该季第一到第六个节气：
 *   春 桃 Prunus persica          立春 花芽 → 惊蛰 初开（一候桃始华）→ 春分 盛 → 清明 花叶同在 → 谷雨 满枝新叶
 *   夏 石榴 Punica granatum       立夏 新叶 → 小满 蕾 → 芒种 初开 → 夏至 盛 → 小暑 残花幼果 → 大暑 果
 *   秋 银杏 Ginkgo biloba         立秋 全绿 → 白露 边缘转黄 → 寒露 多黄 → 霜降 金黄、叶渐疏
 *   冬 蜡梅 Chimonanthus praecox  立冬 芽 → 小雪 蕾 → 大雪 初开 → 冬至 半开 → 小寒 盛 → 大寒 盛
 */
const BARK = '#A08763'
const LEAF_GREEN = '#8FA67C'
const LEAF_YOUNG = '#A9BB86'
const GINKGO_GOLD = '#DDB04F'
const PEACH = '#E6B3AE'
const POMEGRANATE = '#C9573F'
const WAX = '#E3C56A'
const INK = 'rgba(38,32,24,.55)'

const tf = (x, y, rot, s) => `transform="translate(${r1(x)} ${r1(y)}) rotate(${r1(rot)}) scale(${r1(s * 10) / 10})"`
/** 披针形叶：叶尖朝 +y，带中脉 */
const lanceLeaf = (x, y, rot, s, fill) => `<g ${tf(x, y, rot, s)}><path d="M0 0C-5 7 -4 17 0 25C4 17 5 7 0 0Z" fill="${fill}" stroke="${INK}" stroke-width=".6"/><path d="M0 2V22" stroke="${INK}" stroke-width=".5"/></g>`
/** 银杏叶：扇形、中裂、二叉脉 */
const fanLeaf = (x, y, rot, s, fill) => `<g ${tf(x, y, rot, s)}><path d="M0 0V9" stroke="${BARK}" stroke-width="1"/><path d="M0 9C-4 13 -10 16 -13 21C-10 26 -5 26 -1.5 25L0 19L1.5 25C5 26 10 26 13 21C10 16 4 13 0 9Z" fill="${fill}" stroke="${INK}" stroke-width=".6"/><path d="M0 10L-9 22M0 10L-4.5 23.5M0 10L9 22M0 10L4.5 23.5" stroke="${INK}" stroke-width=".4"/></g>`
/** 芽 / 蕾：萼托着一粒 */
const bud = (x, y, rot, s, fill) => `<g ${tf(x, y, rot, s)}><path d="M0 0C-4 3 -4 9 0 12C4 9 4 3 0 0Z" fill="${fill}" stroke="${INK}" stroke-width=".6"/><path d="M-2.6 1.6L0 5L2.6 1.6L0 -1Z" fill="${BARK}"/></g>`
/** 桃花：五瓣、瓣尖微凹、一圈雄蕊 */
function peachFlower(x, y, rot, s) {
  let g = ''
  for (let i = 0; i < 5; i++) g += `<path transform="rotate(${i * 72})" d="M0 0C-7 -4 -6.5 -12 -1.4 -12.4L0 -11.2L1.4 -12.4C6.5 -12 7 -4 0 0Z" fill="${PEACH}" stroke="${INK}" stroke-width=".5"/>`
  for (let i = 0; i < 8; i++) g += `<path transform="rotate(${i * 45 + 20})" d="M0 -1V-5" stroke="${POMEGRANATE}" stroke-width=".6"/>`
  return `<g ${tf(x, y, rot, s)}>${g}<circle r="1.5" fill="${POMEGRANATE}"/></g>`
}
/** 蜡梅：外轮长瓣蜡黄、内轮短瓣紫褐，花朝下 */
function waxFlower(x, y, rot, s) {
  let g = ''
  for (let i = 0; i < 9; i++) g += `<path transform="rotate(${i * 40})" d="M0 0C-3.6 -4 -3 -10 0 -12.5C3 -10 3.6 -4 0 0Z" fill="${WAX}" stroke="${INK}" stroke-width=".5"/>`
  for (let i = 0; i < 6; i++) g += `<path transform="rotate(${i * 60 + 15})" d="M0 0C-2 -2 -1.6 -4.6 0 -5.6C1.6 -4.6 2 -2 0 0Z" fill="#8A4A3E"/>`
  return `<g ${tf(x, y, rot, s)}>${g}<circle r="1.3" fill="${WAX}"/></g>`
}
/** 石榴花：厚萼筒 + 皱瓣 */
const pomFlower = (x, y, rot, s) => `<g ${tf(x, y, rot, s)}><path d="M-5 12C-11 13 -11 21 -6 21C-6 25 -1 25 0 22C1 25 6 25 6 21C11 21 11 13 5 12Z" fill="#D9705A" stroke="${INK}" stroke-width=".5"/><path d="M-1.6 0H1.6L4 6C6 9 6 12 6 14L3 11L0 14L-3 11L-6 14C-6 12 -6 9 -4 6Z" fill="${POMEGRANATE}" stroke="${INK}" stroke-width=".6"/></g>`
/** 石榴果：圆果 + 宿存萼 */
const pomFruit = (x, y, rot, s, fill) => `<g ${tf(x, y, rot, s)}><path d="M0 0V3" stroke="${BARK}" stroke-width="1.2"/><circle cy="12" r="9" fill="${fill}" stroke="${INK}" stroke-width=".6"/><path d="M-3.4 20L-4.4 25L-1.4 22.6L0 26L1.4 22.6L4.4 25L3.4 20Z" fill="${fill}" stroke="${INK}" stroke-width=".5"/></g>`

/** 一个节点上长什么：k 为节点序号（0 靠枝基、大靠枝梢），down 为朝下的角度 */
function seasonNode(label, st, k, x, y, rot, s) {
  if (label === '夏') {
    const lf = lanceLeaf(x, y, rot + 26, s, k % 3 ? LEAF_GREEN : LEAF_YOUNG) + lanceLeaf(x, y, rot - 30, s * 0.85, LEAF_GREEN)
    if (k % 3 !== 1) return lf
    if (st === 1) return lf + bud(x, y, rot, s, POMEGRANATE)
    if (st === 2) return lf + (k === 1 ? pomFlower(x, y, rot, s) : bud(x, y, rot, s, POMEGRANATE))
    if (st === 3) return lf + pomFlower(x, y, rot, s)
    if (st === 4) return lf + (k === 1 ? pomFruit(x, y, rot * 0.3, s * 0.7, '#A9A05A') : pomFlower(x, y, rot, s))
    if (st === 5) return lf + pomFruit(x, y, rot * 0.3, s * (k === 1 ? 1 : 0.8), '#C08A55')
    return lf
  }
  if (label === '秋') {
    if (st === 5 && k % 3 === 2) return ''
    const gold = (k * 5) % 6 < [0, 0, 2, 3, 5, 6][st]
    return fanLeaf(x, y, rot, s, gold ? GINKGO_GOLD : st < 2 ? LEAF_GREEN : LEAF_YOUNG) + (k % 2 ? '' : fanLeaf(x, y, rot + 38, s * 0.8, gold ? GINKGO_GOLD : LEAF_GREEN))
  }
  if (label === '冬') {
    const open = (k * 5) % 7 < [0, 0, 2, 3, 5, 6][st]
    return open ? waxFlower(x, y + 5 * s, rot, s * 0.9) : bud(x, y, rot, s * (st ? 0.8 : 0.55), st ? WAX : BARK)
  }
  if (st === 5) return lanceLeaf(x, y, rot + 20, s, LEAF_GREEN) + lanceLeaf(x, y, rot - 26, s * 0.85, LEAF_YOUNG)
  const open = (k * 5) % 7 < [0, 0, 2, 6, 3][st]
  const young = st >= 3 && k % 2 ? lanceLeaf(x, y, rot + 34, s * (st === 4 ? 0.8 : 0.5), LEAF_YOUNG) : ''
  return young + (open ? peachFlower(x, y + 4 * s, rot, s) : st === 4 ? lanceLeaf(x, y, rot, s * 0.7, LEAF_YOUNG) : bud(x, y, rot, s * (st ? 0.85 : 0.55), st ? PEACH : BARK))
}

/** 二次贝塞尔上一点 */
const quad = (p, t) => [0, 1].map((i) => (1 - t) * (1 - t) * p[0][i] + 2 * t * (1 - t) * p[1][i] + t * t * p[2][i])

/** 横枝：w×h 画布，枝从右上角探入到画布约六成处（左侧留给小签与照片）。stage 见上 */
function seasonSprig(label, stage = 3, w = 750, h = 130) {
  const lb = SEASON_NAMES.indexOf(label) >= 0 ? label : '春'
  const k = h / 130
  const main = [[w + 6, 20 * k], [w * 0.83, 60 * k], [w * 0.6, 48 * k]]
  const twig = [quad(main, 0.36), [w * 0.8, 76 * k], [w * 0.71, 92 * k]]
  const d = (p) => `M${r1(p[0][0])} ${r1(p[0][1])}Q${r1(p[1][0])} ${r1(p[1][1])} ${r1(p[2][0])} ${r1(p[2][1])}`
  let nodes = ''
  ;[0.16, 0.32, 0.5, 0.67, 0.83, 0.99].forEach((t, i) => {
    const [x, y] = quad(main, t)
    nodes += seasonNode(lb, stage, i, x, y, (i % 2 ? 24 : -18) + i * 3, k * (1.5 - i * 0.1))
  })
  if (h > 60) {
    [0.62, 0.98].forEach((t, i) => {
      const [x, y] = quad(twig, t)
      nodes += seasonNode(lb, stage, i + 3, x, y, i % 2 ? 26 : -12, k * (1.25 - i * 0.2))
    })
  }
  return uri(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="${d(main)}" stroke="${BARK}" stroke-width="${r1(2.6 * k)}"/>${h > 60 ? `<path d="${d(twig)}" stroke="${BARK}" stroke-width="${r1(1.7 * k)}"/>` : ''}${nodes}</svg>`)
}

/** 节气小签 / 节日卡上的一小枝：只画一朵（或两片叶） */
function seasonBadge(label, stage = 3) {
  const lb = SEASON_NAMES.indexOf(label) >= 0 ? label : '春'
  return uri(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="M60 6Q40 8 22 18" stroke="${BARK}" stroke-width="2.4"/>${seasonNode(lb, stage, lb === '夏' ? 1 : 0, 32, lb === '冬' || lb === '春' ? 18 : 13, 6, 1.7)}</svg>`)
}
const SEASON_NAMES = ['春', '夏', '秋', '冬']

// ———————————— 端午 ————————————
const AI = '#7E9C6A'
const AI_DK = '#4F6B45'
const SILK = ['#3E6E9A', '#B23A2E', '#EDE6D6', '#2B2622', '#D9A24E'] // 五彩绳：青 红 白 黑 黄

/** 一片艾叶（羽状裂叶的简笔） */
function aiLeaf(x, y, len, rot) {
  return `<g transform="translate(${x} ${y}) rotate(${rot})"><path d="M0 0C${len * 0.2} -6 ${len * 0.6} -8 ${len} 0C${len * 0.6} 8 ${len * 0.2} 6 0 0Z" fill="${AI}" stroke="${AI_DK}" stroke-width="0.8"/><path d="M2 0H${len - 4}" stroke="${AI_DK}" stroke-width="0.6"/></g>`
}

/** 端午头图：门楣挂一束艾草 + 五彩绳流苏 + 两只小粽子 */
function duanwu(w = 750, h = 150) {
  let leaves = ''
  for (let i = 0; i < 9; i++) leaves += aiLeaf(560 + (i % 3) * 6, 30 + i * 9, 46 + (i % 3) * 8, 100 + (i - 4) * 9)
  let rope = ''
  SILK.forEach((c, i) => { rope += `<path d="M0 ${12 + i * 1.6}C200 ${22 + i * 1.6} 400 ${22 + i * 1.6} ${w} ${12 + i * 1.6}" stroke="${c}" stroke-width="1.6"/>` })
  const zong = (x, y, s) => `<g transform="translate(${x} ${y}) scale(${s})"><path d="M0 -18L16 12H-16Z" fill="#8FA86E" stroke="${AI_DK}" stroke-width="1.2" stroke-linejoin="round"/><path d="M-10 0H10M-6 -8H6" stroke="${GOLD}" stroke-width="1.4"/><path d="M0 -18V-30" stroke="${GOLD}" stroke-width="1"/></g>`
  return uri(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" fill="none" stroke-linecap="round">${rope}` +
    `<path d="M590 18V36" stroke="${GOLD}" stroke-width="1.4"/>${leaves}<path d="M578 70h28" stroke="${SILK[1]}" stroke-width="4"/>` +
    zong(150, 70, 1.3) + zong(210, 96, 1) + `<path d="M150 40V20M210 66V20" stroke="${GOLD}" stroke-width="0.8" stroke-dasharray="2 3"/></svg>`)
}

/** 端午卡：一只粽子 + 五彩绳结 */
function duanwuCard() {
  let rope = ''
  SILK.forEach((c, i) => { rope += `<path d="M10 ${86 + i * 2.4}C40 ${78 + i * 2.4} 80 ${96 + i * 2.4} 110 ${86 + i * 2.4}" stroke="${c}" stroke-width="2"/>` })
  return uri('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" fill="none" stroke-linecap="round" stroke-linejoin="round">' +
    `<path d="M60 14L98 78H22Z" fill="#8FA86E" stroke="${AI_DK}" stroke-width="2"/><path d="M40 46H80M30 62H90" stroke="${GOLD}" stroke-width="2.4"/>${rope}` +
    aiLeaf(84, 20, 30, -30) + aiLeaf(30, 18, 26, 210) + '</svg>')
}

/** 端午细条：一根五彩绳 */
function silkStrip(w = 750, h = 44) {
  let g = ''
  SILK.forEach((c, i) => { g += `<path d="M0 ${16 + i * 2}Q${w / 4} ${22 + i * 2} ${w / 2} ${16 + i * 2}T${w} ${16 + i * 2}" stroke="${c}" stroke-width="1.6"/>` })
  return uri(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" fill="none">${g}</svg>`)
}

// ———————————— 七夕 ————————————
const DUSK = '#8FA3C8'

/** 七夕头图：一道银河星带 + 两颗亮星（牵牛 / 织女）+ 一行喜鹊成桥 */
function qixi(w = 750, h = 150) {
  let dots = ''
  for (let i = 0; i < 90; i++) {
    const x = (i * 97) % w
    const y = 30 + Math.sin(x / w * Math.PI) * -18 + ((i * 37) % 40) + 20
    dots += `<circle cx="${x}" cy="${r1(y)}" r="${i % 7 ? 0.9 : 1.6}"/>`
  }
  let birds = ''
  for (let i = 0; i < 9; i++) {
    const x = 250 + i * 30
    const y = 64 - Math.sin(i / 8 * Math.PI) * 26
    birds += `<path d="M${x - 8} ${r1(y - 3)}Q${x - 3} ${r1(y - 6)} ${x} ${r1(y)}Q${x + 3} ${r1(y - 6)} ${x + 8} ${r1(y - 3)}"/>`
  }
  return uri(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" fill="none" stroke-linecap="round">` +
    `<g fill="${DUSK}" opacity="0.8">${dots}</g><g stroke="#E8E2D6" stroke-width="1.4">${birds}</g>` +
    `<g stroke="${CHAMP}" stroke-width="1.6">${star(190, 70, 9)}${star(560, 70, 9)}</g><circle cx="190" cy="70" r="2.4" fill="${CHAMP}"/><circle cx="560" cy="70" r="2.4" fill="${CHAMP}"/></svg>`)
}

/** 七夕卡：一对蝴蝶 */
function qixiCard() {
  const fly = (x, y, s, c) => `<g transform="translate(${x} ${y}) scale(${s})"><path d="M0 0C-14 -22 -34 -18 -30 -4C-28 6 -14 6 0 0ZM0 0C14 -22 34 -18 30 -4C28 6 14 6 0 0ZM0 0C-10 8 -22 20 -14 24C-8 26 -2 14 0 0ZM0 0C10 8 22 20 14 24C8 26 2 14 0 0Z" fill="${c}" stroke="${GOLD}" stroke-width="1"/><path d="M0 -6V14M0 -6l-4 -8M0 -6l4 -8" stroke="#2B2622" stroke-width="1.4"/></g>`
  return uri('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" fill="none" stroke-linecap="round" stroke-linejoin="round">' +
    fly(40, 56, 0.9, '#6F8FC0') + fly(82, 70, 0.8, '#C98AA0') + `<path d="M40 60C56 96 70 96 82 74" stroke="${CHAMP}" stroke-width="1" stroke-dasharray="2 4"/><g stroke="${CHAMP}" stroke-width="1.2">${star(98, 22, 5)}${star(18, 100, 4)}</g></svg>`)
}

/** 七夕细条：一串星点 */
function starStrip(w = 750, h = 44) {
  let g = ''
  for (let x = 16, i = 0; x < w; x += 30, i++) g += `<circle cx="${x}" cy="${20 + ((i * 7) % 9) - 4}" r="${i % 5 ? 1.2 : 2.4}"/>`
  return uri(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}"><g fill="${DUSK}">${g}</g></svg>`)
}

// ———————————— 中秋 ————————————
const MOON = '#EFE3C2'
const GUI = '#E0A93E'

/** 一枝桂花（枝 + 叶 + 成簇小花） */
function guiBranch(x0, y0, len) {
  let g = `<path d="M${x0} ${y0}C${x0 + len * 0.3} ${y0 + 10} ${x0 + len * 0.6} ${y0 + 26} ${x0 + len} ${y0 + 30}" stroke="#7C6A52" stroke-width="2"/>`
  for (let i = 1; i < 6; i++) {
    const x = x0 + (len / 6) * i
    const y = y0 + 6 + i * 4.6
    g += `<path d="M${x} ${r1(y)}c6 -10 16 -12 22 -10c-4 8 -14 12 -22 10z" fill="#5F7A55"/>`
    g += `<g fill="${GUI}"><circle cx="${x - 4}" cy="${r1(y + 6)}" r="2"/><circle cx="${x}" cy="${r1(y + 9)}" r="2"/><circle cx="${x + 4}" cy="${r1(y + 6)}" r="2"/><circle cx="${x}" cy="${r1(y + 4)}" r="1.6"/></g>`
  }
  return g
}

/** 中秋头图：一轮满月（淡金，几片月影）+ 桂枝横过 + 两缕云 */
function zhongqiu(w = 750, h = 160) {
  return uri(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" fill="none" stroke-linecap="round">` +
    `<circle cx="590" cy="74" r="58" fill="${MOON}" opacity="0.92"/><circle cx="590" cy="74" r="66" stroke="${GOLD}" stroke-width="0.8" opacity="0.6"/>` +
    `<g fill="#D9C79A" opacity="0.7"><circle cx="570" cy="60" r="9"/><circle cx="608" cy="88" r="12"/><circle cx="600" cy="54" r="5"/></g>` +
    `<path d="M430 104c30 -8 60 -8 86 0M640 116c26 -6 52 -6 74 2M60 40c24 -6 48 -6 68 0" stroke="${GOLD}" stroke-width="1.2"/>` +
    guiBranch(380, 20, 260) + '</svg>')
}

/** 中秋卡：月亮 + 一小枝桂 */
function zhongqiuCard() {
  return uri('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" fill="none" stroke-linecap="round">' +
    `<circle cx="66" cy="54" r="38" fill="${MOON}"/><g fill="#D9C79A" opacity="0.7"><circle cx="54" cy="44" r="6"/><circle cx="78" cy="64" r="8"/></g>` +
    guiBranch(6, 78, 90) + '</svg>')
}

/** 中秋细条：一串桂花 */
function guiStrip(w = 750, h = 44) {
  let g = ''
  for (let x = 12, i = 0; x < w; x += 26, i++) g += `<circle cx="${x}" cy="${18 + (i % 3) * 3}" r="${i % 4 ? 1.8 : 2.6}"/>`
  return uri(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}"><path d="M0 14Q${w / 2} 26 ${w} 14" stroke="#7C6A52" stroke-width="1" fill="none"/><g fill="${GUI}">${g}</g></svg>`)
}

// ———————————— 自然纪念日 · 地球日 ————————————
const LEAF = '#8DB27A'
const SEA = '#6FA0B8'

/** 一朵蒲公英（花葶 + 绒球的放射细线） */
function dandelion(x, y, r, stem) {
  let d = ''
  for (let i = 0; i < 18; i++) {
    const a = (i * 20) * Math.PI / 180
    d += `M${x} ${y}L${r1(x + Math.cos(a) * r)} ${r1(y + Math.sin(a) * r)}`
  }
  return `<path d="M${x} ${y}C${x + 4} ${y + stem / 2} ${x - 4} ${y + stem * 0.8} ${x} ${y + stem}" stroke="${LEAF}" stroke-width="1.4"/><path d="${d}" stroke="#E8E2D6" stroke-width="0.7" opacity="0.85"/><circle cx="${x}" cy="${y}" r="2.4" fill="#C9C2B4"/>`
}

/** 地球日头图：一只线描地球（经纬线 + 陆块）+ 两朵蒲公英 */
function earthday(w = 750, h = 150) {
  const cx = 375, cy = 74, r = 56
  let lines = ''
  for (let i = -2; i <= 2; i++) lines += `<ellipse cx="${cx}" cy="${cy}" rx="${r1(Math.abs(i) * r / 3 || 1)}" ry="${r}"/>`
  for (let i = -2; i <= 2; i++) { const yy = cy + i * r / 3; const rr = Math.sqrt(r * r - (i * r / 3) ** 2); lines += `<path d="M${r1(cx - rr)} ${r1(yy)}H${r1(cx + rr)}"/>` }
  return uri(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" fill="none" stroke-linecap="round">` +
    `<circle cx="${cx}" cy="${cy}" r="${r}" fill="rgba(111,160,184,.18)" stroke="${SEA}" stroke-width="1.6"/><g stroke="${SEA}" stroke-width="0.6" opacity="0.7">${lines}</g>` +
    `<path d="M350 40c12 -6 26 -2 30 8c-6 8 -2 18 -14 20c-10 0 -20 -14 -16 -28zM388 84c10 -4 22 0 24 10c-6 10 -18 14 -26 6zM342 92c6 -2 12 4 10 10c-6 2 -12 -2 -10 -10z" fill="${LEAF}" opacity="0.85"/>` +
    dandelion(120, 60, 26, 80) + dandelion(640, 48, 20, 90) + dandelion(560, 92, 12, 50) + '</svg>')
}
function earthCard() {
  return uri('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" fill="none" stroke-linecap="round">' + dandelion(60, 46, 34, 64) + '</svg>')
}
/** 地球日细条：一根细线上垂下几粒蒲公英种子（冠毛 + 细柄 + 瘦果），挂在头图 / 页头顶缘 */
function seedStrip(w = 750, h = 56) {
  let g = ''
  for (let x = 34, i = 0; x < w; x += 86, i++) {
    const len = 14 + (i % 3) * 8
    const cy = 6 + len
    let fluff = ''
    for (let k = 0; k < 9; k++) {
      const a = (200 + k * 17.5) * Math.PI / 180
      fluff += `M${x} ${cy}L${r1(x + Math.cos(a) * 9)} ${r1(cy + Math.sin(a) * 9)}`
    }
    g += `<path d="M${x} 6V${cy}" stroke="#C9C2B4" stroke-width="0.6" stroke-dasharray="1.5 2"/><path d="${fluff}" stroke="#F4EFE6" stroke-width="0.7"/><path d="M${x} ${cy}V${cy + 9}" stroke="#C9C2B4" stroke-width="0.8"/><ellipse cx="${x}" cy="${cy + 11}" rx="1.4" ry="2.4" fill="#8C6A4A"/>`
  }
  return uri(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" fill="none" stroke-linecap="round"><path d="M0 6H${w}" stroke="#8DB27A" stroke-width="0.8" opacity="0.8"/>${g}</svg>`)
}
function grassStrip(w = 750, h = 44) {
  let g = ''
  for (let x = 6, i = 0; x < w; x += 14, i++) g += `M${x} 40Q${x + (i % 2 ? 4 : -4)} ${30 - (i % 3) * 6} ${x + (i % 2 ? 6 : -2)} ${20 - (i % 4) * 4}`
  return uri(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" fill="none" stroke-linecap="round"><path d="${g}" stroke="${LEAF}" stroke-width="1.2" opacity="0.8"/></svg>`)
}

// ———————————— 自然纪念日 · 博物馆日 ————————————
/** 一只玻璃罩（钟罩 + 底座 + 罩内一只小甲虫） */
function belljar(x, y, s) {
  return `<g transform="translate(${x} ${y}) scale(${s})"><path d="M-22 40V0C-22 -22 22 -22 22 0V40" stroke="${GOLD}" stroke-width="1.4"/><path d="M0 -22V-28" stroke="${GOLD}" stroke-width="2"/><circle cx="0" cy="-30" r="3" stroke="${GOLD}" stroke-width="1.4"/><path d="M-28 40H28M-24 46H24" stroke="${GOLD}" stroke-width="2"/><ellipse cx="0" cy="22" rx="7" ry="9" fill="#3E6E9A" stroke="${CHAMP}" stroke-width="0.8"/><path d="M0 13V31M-7 18l-6 -4M7 18l6 -4M-7 26l-7 2M7 26l7 2" stroke="${CHAMP}" stroke-width="0.8"/><path d="M-14 -4C-12 -12 -6 -16 0 -16" stroke="#F4EFE6" stroke-width="1" opacity="0.5"/></g>`
}
/** 博物馆日头图：一排陈列柜拱券 + 三只玻璃罩 + 展签 */
function museumday(w = 750, h = 150) {
  let arches = ''
  for (let x = 30; x < w; x += 120) arches += `M${x} 140V60C${x} 30 ${x + 90} 30 ${x + 90} 60V140`
  return uri(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" fill="none" stroke-linecap="round">` +
    `<path d="${arches}" stroke="${GOLD}" stroke-width="0.8" opacity="0.35"/>` + belljar(195, 82, 1) + belljar(435, 76, 1.15) + belljar(675, 86, 0.9) +
    `<g stroke="${GOLD}" stroke-width="1"><path d="M250 120h40v16h-40zM490 124h40v16h-40z"/></g><path d="M256 128h28M496 132h28" stroke="${CHAMP}" stroke-width="1" stroke-dasharray="3 2"/></svg>`)
}
function museumCard() {
  return uri('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" fill="none" stroke-linecap="round">' + belljar(60, 60, 1.5) + '</svg>')
}
function labelStrip(w = 750, h = 44) {
  let g = ''
  for (let x = 20; x < w; x += 92) g += `<path d="M${x} 6V14" stroke="${GOLD}" stroke-width="0.8"/><rect x="${x - 16}" y="14" width="32" height="18" rx="2" fill="#D9C9A4" stroke="${GOLD}" stroke-width="0.8"/><path d="M${x - 10} 21h20M${x - 10} 26h12" stroke="#8C6A4A" stroke-width="1"/>`
  return uri(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" fill="none"><path d="M0 6H${w}" stroke="${GOLD}" stroke-width="0.8" opacity="0.7"/>${g}</svg>`)
}

// ———————————— 自然纪念日 · 儿童节 ————————————
function ladybug(x, y, s, rot) {
  return `<g transform="translate(${x} ${y}) rotate(${rot}) scale(${s})"><ellipse cx="0" cy="2" rx="12" ry="14" fill="#C8402F" stroke="#2B2622" stroke-width="1.2"/><path d="M0 -12V16" stroke="#2B2622" stroke-width="1.2"/><circle cx="0" cy="-13" r="6" fill="#2B2622"/><g fill="#2B2622"><circle cx="-6" cy="-2" r="2.4"/><circle cx="6" cy="-2" r="2.4"/><circle cx="-6" cy="8" r="2"/><circle cx="6" cy="8" r="2"/></g><path d="M-3 -18l-4 -6M3 -18l4 -6" stroke="#2B2622" stroke-width="1"/></g>`
}
/** 儿童节头图：一只放大镜看瓢虫 + 一行小脚印般的瓢虫 */
function kidsday(w = 750, h = 150) {
  let trail = ''
  for (let i = 0; i < 6; i++) trail += `<circle cx="${80 + i * 46}" cy="${110 - Math.sin(i / 5 * Math.PI) * 30}" r="1.8" fill="${CHAMP}" opacity="0.7"/>`
  return uri(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" fill="none" stroke-linecap="round">${trail}` +
    ladybug(380, 96, 1, 70) + ladybug(130, 60, 0.7, -30) + ladybug(680, 110, 0.6, 20) +
    `<circle cx="530" cy="66" r="40" fill="rgba(244,239,230,.08)" stroke="${GOLD}" stroke-width="3"/><path d="M558 96L594 132" stroke="#8C6A4A" stroke-width="9"/>` + ladybug(530, 66, 1.5, 40) + '</svg>')
}
function kidsCard() {
  return uri('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" fill="none" stroke-linecap="round">' +
    `<circle cx="52" cy="50" r="34" fill="rgba(244,239,230,.08)" stroke="${GOLD}" stroke-width="3"/><path d="M76 74L106 104" stroke="#8C6A4A" stroke-width="8"/>` + ladybug(52, 50, 1.4, 30) + '</svg>')
}
function bugStrip(w = 750, h = 44) {
  let g = ''
  for (let x = 30, i = 0; x < w; x += 110, i++) g += ladybug(x, 22, 0.5, i % 2 ? 80 : 100)
  return uri(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" fill="none"><path d="M0 22H${w}" stroke="${CHAMP}" stroke-width="0.8" stroke-dasharray="2 8" opacity="0.6"/>${g}</svg>`)
}

// ———————————— 商业节点 · 年中藏品节 / 双十一 ————————————
const KRAFT = '#D9C9A4'
/** 一张牛皮纸标本签（打孔 + 棉线 + 两行字线 + 编号位） */
function tag(x, y, s, rot, text) {
  return `<g transform="translate(${x} ${y}) rotate(${rot}) scale(${s})"><path d="M0 -40V-14" stroke="#C9C2B4" stroke-width="0.8"/><path d="M-16 -14H16L22 -6V40H-22V-6Z" fill="${KRAFT}" stroke="#8C6A4A" stroke-width="1"/><circle cx="0" cy="-6" r="3" fill="#1A1814" stroke="#8C6A4A" stroke-width="0.8"/><path d="M-14 8H14M-14 16H8" stroke="#8C6A4A" stroke-width="1.2"/>${text ? `<text x="0" y="32" text-anchor="middle" font-family="Georgia,serif" font-style="italic" font-size="10" fill="#8C6A4A">${text}</text>` : ''}</g>`
}
/** 年中藏品节头图：一根棉线上挂一排标本签 */
function midyear(w = 750, h = 160) {
  let tags = ''
  ;['No.06', '', 'No.18', '', 'No.06', ''].forEach((t, i) => { tags += tag(80 + i * 120, 70 + (i % 2) * 14, i % 2 ? 0.8 : 1, (i % 3 - 1) * 6, t) })
  return uri(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" fill="none"><path d="M0 26Q${w / 2} 44 ${w} 26" stroke="#C9C2B4" stroke-width="1"/>${tags}</svg>`)
}
function midyearCard() {
  return uri('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" fill="none">' + tag(52, 64, 1.5, -8, '06·18') + `<g stroke="${GOLD}" stroke-width="1.2">${star(96, 30, 6)}</g></svg>`)
}
function tagStrip(w = 750, h = 44) {
  let g = ''
  for (let x = 40, i = 0; x < w; x += 100, i++) g += tag(x, 36, 0.42, (i % 3 - 1) * 8, '')
  return uri(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" fill="none"><path d="M0 18H${w}" stroke="#C9C2B4" stroke-width="0.8"/>${g}</svg>`)
}
/** 双十一头图：两枚标本针并立成「11」，针上各停一只蝴蝶 */
function double11(w = 750, h = 160) {
  const pin = (x) => `<path d="M${x} 20V150" stroke="${GOLD}" stroke-width="2.4"/><circle cx="${x}" cy="18" r="6" fill="${CHAMP}"/><path d="M${x - 1} 150l1 6l1 -6" stroke="${GOLD}" stroke-width="1"/>`
  const fly = (x, y, c) => `<g transform="translate(${x} ${y})"><path d="M0 0C-14 -22 -34 -18 -30 -4C-28 6 -14 6 0 0ZM0 0C14 -22 34 -18 30 -4C28 6 14 6 0 0ZM0 0C-10 8 -22 20 -14 24C-8 26 -2 14 0 0ZM0 0C10 8 22 20 14 24C8 26 2 14 0 0Z" fill="${c}" stroke="${GOLD}" stroke-width="0.8"/></g>`
  return uri(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" fill="none" stroke-linecap="round">` +
    pin(345) + pin(405) + fly(345, 70, '#3E6E9A') + fly(405, 96, '#C9773A') + tag(560, 80, 0.9, 8, '11·11') + tag(190, 72, 0.8, -6, '') + '</svg>')
}
function double11Card() {
  return uri('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" fill="none" stroke-linecap="round">' +
    `<path d="M48 14V108M72 14V108" stroke="${GOLD}" stroke-width="3"/><circle cx="48" cy="12" r="5" fill="${CHAMP}"/><circle cx="72" cy="12" r="5" fill="${CHAMP}"/>` +
    `<g transform="translate(48 52) scale(.7)"><path d="M0 0C-14 -22 -34 -18 -30 -4C-28 6 -14 6 0 0ZM0 0C14 -22 34 -18 30 -4C28 6 14 6 0 0Z" fill="#3E6E9A" stroke="${GOLD}"/></g></svg>`)
}
function pinStrip(w = 750, h = 44) {
  let g = ''
  for (let x = 24; x < w; x += 48) g += `<path d="M${x} 8V36" stroke="${GOLD}" stroke-width="1.2"/><circle cx="${x}" cy="7" r="2.6" fill="${CHAMP}"/>`
  return uri(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" fill="none" stroke-linecap="round">${g}</svg>`)
}

module.exports = {
  garland, holly, fireworks, clock, sparkleStrip, lantern, plum, chunjieCard, lanternStrip, seasonSprig, seasonBadge,
  duanwu, duanwuCard, silkStrip, qixi, qixiCard, starStrip, zhongqiu, zhongqiuCard, guiStrip,
  earthday, earthCard, grassStrip, seedStrip, museumday, museumCard, labelStrip, kidsday, kidsCard, bugStrip,
  midyear, midyearCard, tagStrip, double11, double11Card, pinStrip
}
