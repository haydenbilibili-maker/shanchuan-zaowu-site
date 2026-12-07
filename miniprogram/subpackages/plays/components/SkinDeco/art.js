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

module.exports = { garland, holly }
