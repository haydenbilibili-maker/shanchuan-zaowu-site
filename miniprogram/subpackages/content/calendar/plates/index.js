/**
 * 山海造物 · 博物日历刻版线描（2026-12-07）
 *
 * 365 天一天一幅，笔法与山海图鉴 atlasPlates 同源（博物志铜版画口吻：单色描线 + 少量排线）。
 * 不是 365 张图片文件：按形态分版（蝶 / 蛾 / 甲虫 / 蜻蜓 / 鸟 / 兽 / 贝 / 鱼 / 蛙 / 花 / 叶 / 果 / 穗……），
 * 每个物种在 specs_* 里登记一组参数（翅形、斑纹、喙形、尾形、角形、花瓣数……），运行时生成 SVG。
 * 微信 <image> 不渲染 .svg 文件 → 用 data URI；同一天只生成一次（内存缓存）。
 * 联系表与逐日核对见 docs/博物日历2.0_2026-12-07.md。
 */
const C = require('./core')
const A = require('./specs_animals')
const S = require('./specs_plants')

const ALL = Object.assign({}, A, S)
const cache = {}

/** MMDD → SVG 字符串（自动取景）；ink 可换色（朱砂 / 黄铜） */
function plateSvg(mmdd, ink) {
  const f = ALL[mmdd]
  if (!f) return ''
  return C.svg(C.fit(f()), ink)
}

/** MMDD → data URI（页面 <image> 用） */
function plateUri(mmdd, ink) {
  const key = mmdd + (ink || '')
  if (cache[key] !== undefined) return cache[key]
  let uri = ''
  try {
    const s = plateSvg(mmdd, ink)
    uri = s ? 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(s) : ''
  } catch (e) {
    uri = ''
  }
  cache[key] = uri
  return uri
}

module.exports = { ALL, plateSvg, plateUri, INK: C.INK }
