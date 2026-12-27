/**
 * 双品牌 VI 数据源（山海造物 / 方寸自然）
 *
 * 结构两个品牌完全一致，界面（BrandVIS.vue）与画面模板（slates.js）只读这里，不各写一份。
 * 新增品牌 = 在 BRANDS 里加一条同构数据 + logoPaths.js 加路径 + slates.js 加一套版式。
 */
import { SHANHAI_PATHS as S, FANGCUN_PATHS as F } from './logoPaths.js'

const p = (d, fill) => `<path d="${d}" fill="${fill}"/>`
/** 山海造物的标志是一整条镂空轮廓，必须 evenodd，否则空腔会被填实 */
const pe = (d, fill) => `<path d="${d}" fill="${fill}" fill-rule="evenodd"/>`
const pin = (fill) => `<circle cx="120" cy="13" r="13" fill="${fill}"/>`
const at = (x, y, s, body) => `<g transform="translate(${x} ${y}) scale(${s})">${body}</g>`

const butterfly = (c1, c2 = c1, dot = c1) => p(F.wingsUp, c1) + p(F.wingsLow, c2) + (dot ? pin(dot) : '')

const SHANHAI = {
  id: 'shanhai',
  name: '山海造物',
  en: "NATURE'S CREATIONS",
  version: 'VIS 4.3 · 新晶洞',
  slogan: '外素内美',
  role: '线下门店与标本馆。气质是当代自然博物馆：克制、有学识、带一点诗意。',
  // 界面用：深面与其上的强调色
  ui: { ground: '#1A1814', accent: '#C4A76C', text: '#FAFAF5' },
  colors: [
    { key: 'ink', name: '夜墨', hex: '#1A1814', cmyk: '60 60 65 85', share: 35, use: '正文、主底色' },
    { key: 'paper', name: '宣纸', hex: '#FAFAF5', cmyk: '2 1 4 0', share: 45, use: '主底色、反白' },
    { key: 'primary', name: '黄铜', hex: '#C4A76C', cmyk: '22 32 65 5', share: 12, use: '烫金、深底上的标志' },
    { key: 'primaryDeep', name: '黄铜 700', hex: '#6B5A24', cmyk: '45 50 95 40', share: 0, use: '浅底上的强调字' },
    { key: 'warm', name: '暖宣纸', hex: '#F4EEDF', cmyk: '4 5 13 0', share: 5, use: '黑马的底色与白线' },
    { key: 'signal', name: '朱砂', hex: '#9E3B2E', cmyk: '25 88 85 20', share: 3, use: '钤印、封签；一个画面最多一处' }
  ],
  textPairs: [['ink', 'paper'], ['paper', 'ink'], ['primary', 'ink'], ['primaryDeep', 'paper'], ['paper', 'signal']],
  fonts: [
    { role: '标题、品牌语', family: '思源宋体 SemiBold', css: "'Noto Serif SC','Source Han Serif SC','Songti SC',serif", weight: 600, sample: '山海造物，外素内美' },
    { role: '正文、说明', family: '思源黑体 Regular', css: "'Noto Sans SC','Source Han Sans SC','PingFang SC','Microsoft YaHei',sans-serif", weight: 400, sample: '每一件标本，都有它的产地与来历。' },
    { role: '拉丁学名', family: 'EB Garamond Italic', css: "'EB Garamond',Georgia,serif", weight: 400, italic: true, sample: 'Papilio maackii' },
    { role: '编号、尺寸', family: 'JetBrains Mono', css: "'JetBrains Mono','SF Mono',Menlo,monospace", weight: 400, sample: 'No. 0386　150×210×80' }
  ],
  logos: [
    { id: 'horizontal', name: '横版组合', viewBox: '20 20 632 200', use: '首选。最小宽 36 mm，再小就改用 S 版图形', render: (c) => pe(S.horizontal, c.main) },
    { id: 'vertical', name: '竖版组合', viewBox: '-10 18 260 314', use: '门头侧招、手提袋、方形封面', render: (c) => pe(S.vertical, c.main) },
    { id: 'mark-l', name: '图形 L', viewBox: '20 20 200 200', use: '30 mm 以上：门头、铜牌、礼盒盖', render: (c) => pe(S.markL, c.main) },
    { id: 'mark-m', name: '图形 M', viewBox: '20 20 200 200', use: '12–30 mm：名片、网页、盲压', render: (c) => pe(S.markM, c.main) },
    { id: 'mark-s', name: '图形 S', viewBox: '20 20 200 200', use: '12 mm 以下、屏幕上小于 48 px：封签、图标、刺绣', render: (c) => pe(S.markS, c.main) },
    { id: 'word', name: '字标', viewBox: '256 48 396 132', use: '书脊、窄条、页脚', render: (c) => pe(S.word, c.main) }
  ],
  schemes: [
    { id: 'ink', name: '正稿', bg: '#FAFAF5', main: '#1A1814', sub: '#1A1814' },
    { id: 'reverse', name: '反白', bg: '#1A1814', main: '#FAFAF5', sub: '#FAFAF5' },
    { id: 'brass', name: '黄铜', bg: '#1A1814', main: '#C4A76C', sub: '#C4A76C' },
    { id: 'seal', name: '钤印', bg: '#FAFAF5', main: '#9E3B2E', sub: '#9E3B2E' }
  ],
  rules: [
    ['安全区', '四周至少留出标志直径的三分之一，区内不放其他元素。'],
    ['空腔', '空腔永远露出底色，不填色、不叠图。'],
    ['一物一版', '一件物料只用一个颜色版本。深底首选黄铜，浅底用正稿；照片上用正稿或反白，压暗的照片也可用黄铜。'],
    ['平面颜色', '不加金属质感、渐变和投影。图形是正圆，换掉旧标时重新留位置，不拉伸。'],
    ['吉祥物', '统一用黑马「马上有」，展示、交互、包装都只用它。鳌小山保留概念，现有形象暂不启用。吉祥物不替代主标。']
  ],
  forbids: ['旋转', '拉伸压扁', '把空腔填上颜色', '改成描边', '换成规定外的颜色', '底色对比不足'],
  voice: { do: '开馆、换展、闭馆、馆藏编号', dont: '秒杀、清仓、最后一波' }
}

const FANGCUN = {
  id: 'fangcun',
  name: '方寸自然',
  en: 'FANGCUN NATURE',
  version: 'VI 2.0',
  slogan: '方寸之间，自有山野',
  role: '自然内容、直播与线上电商。轻量、好懂、性价比；用一把尺子讲清楚每件标本有多大。',
  ui: { ground: '#F6B800', accent: '#15171A', text: '#15171A' },
  colors: [
    { key: 'primary', name: '尺黄', hex: '#F6B800', cmyk: '3 30 100 0', share: 45, use: '封面、贴片、胶带、标签' },
    { key: 'ink', name: '墨', hex: '#15171A', cmyk: '75 68 65 85', share: 25, use: '文字、桌垫、深底' },
    { key: 'paper', name: '纸', hex: '#F5F3EC', cmyk: '3 3 8 0', share: 20, use: '卡片、详情页' },
    { key: 'trust', name: '鞘绿', hex: '#0E7A4F', cmyk: '87 28 85 15', share: 7, use: '只表示来源、溯源' },
    { key: 'signal', name: '朱砂', hex: '#C9301C', cmyk: '15 92 100 5', share: 3, use: '只表示正在发生：直播中、倒计时' }
  ],
  textPairs: [['ink', 'primary'], ['primary', 'ink'], ['ink', 'paper'], ['paper', 'trust'], ['paper', 'signal']],
  fonts: [
    { role: '喊话、标题', family: '思源黑体 Black', css: "'Noto Sans SC','Source Han Sans SC','PingFang SC','Microsoft YaHei',sans-serif", weight: 900, sample: '下一匣，开什么？' },
    { role: '物种中文名', family: '思源宋体 Black', css: "'Noto Serif SC','Source Han Serif SC','Songti SC',serif", weight: 900, sample: '吉丁虫' },
    { role: '拉丁学名', family: 'Noto Serif Italic', css: "'Noto Serif',Georgia,serif", weight: 400, italic: true, sample: 'Chrysochroa fulgidissima' },
    { role: '尺寸、价格、倒计时', family: 'Barlow Condensed Bold', css: "'Barlow Condensed','DIN Condensed','Arial Narrow',sans-serif", weight: 700, sample: '37 mm' }
  ],
  logos: [
    { id: 'horizontal', name: '横版组合', viewBox: '-4 -4 700 240', use: '顶栏、胶带、包装', render: (c) => butterfly(c.main, c.low || c.main, c.dot || c.main) + at(312, 34, 0.86, p(F.word, c.main)) },
    { id: 'vertical', name: '竖版组合', viewBox: '-4 -4 248 380', use: '封签、吊牌', render: (c) => butterfly(c.main, c.low || c.main, c.dot || c.main) + at(12, 262, 0.5, p(F.word, c.main)) },
    { id: 'mark', name: '图形', viewBox: '-4 -4 248 248', use: '32 px / 8 mm 以上', render: (c) => butterfly(c.main, c.low || c.main, c.dot || c.main) },
    { id: 'mark-s', name: '图形 小号', viewBox: '-4 -4 248 248', use: '32 px / 8 mm 以下，去掉圆点', render: (c) => butterfly(c.main, c.low || c.main, null) },
    { id: 'word', name: '字标', viewBox: '-4 -4 438 208', use: '抽套、窄条、页脚', render: (c) => p(F.word, c.main) },
    { id: 'butterfly', name: '系列 · 蝶', viewBox: '-4 -4 248 248', use: '方寸匣 · 蝴蝶小匣', render: (c) => p(F.symbols.butterfly, c.main) },
    { id: 'beetle', name: '系列 · 甲', viewBox: '-4 -4 248 248', use: '方寸匣 · 甲虫小匣', render: (c) => p(F.symbols.beetle, c.main) },
    { id: 'herb', name: '系列 · 草', viewBox: '-4 -4 248 248', use: '方寸画 · 本草标本画', render: (c) => p(F.symbols.herb, c.main) },
    { id: 'box', name: '系列 · 开匣', viewBox: '-4 -4 248 248', use: '盲盒与直播栏目', render: (c) => p(F.symbols.box, c.main) }
  ],
  schemes: [
    { id: 'yellow', name: '黄底墨标', bg: '#F6B800', main: '#15171A', sub: '#15171A', dot: '#C9301C' },
    { id: 'ink', name: '墨底黄标', bg: '#15171A', main: '#F6B800', sub: '#F6B800', dot: '#F5F3EC' },
    { id: 'paper', name: '浅底绿翅', bg: '#F5F3EC', main: '#15171A', sub: '#15171A', low: '#0E7A4F', dot: '#C9301C' },
    { id: 'mono', name: '单色', bg: '#FFFFFF', main: '#15171A', sub: '#15171A' }
  ],
  rules: [
    ['安全区', '四周留白不小于半格（标志宽的四分之一）。'],
    ['始终是方的', '上翅外角保持直角，不倒圆角、不加外框。'],
    ['寸尺', '一大格是一寸，即 33.3 mm。印在实物上必须按真实比例，屏幕里只作装饰时不标数字。'],
    ['尺寸写毫米', '寸不是法定计量单位，只当图形和口头比喻；商品卡、详情页、物种卡一律写毫米。']
  ],
  forbids: ['旋转', '拉伸变形', '给翅膀加渐变', '加外框或描边', '换成规定外的颜色', '拆掉四格重新拼'],
  voice: { do: '人工繁育、可溯源、实测多少毫米', dont: '野外稀有、绝版、国家保护' }
}

export const BRANDS = [SHANHAI, FANGCUN]
export const getBrand = (id) => BRANDS.find((b) => b.id === id) || BRANDS[0]
export const colorOf = (brand, key) => brand.colors.find((c) => c.key === key)?.hex || '#000000'

/** 两个品牌都要守的规则：改这里 = 两边同时生效 */
export const SHARED_RULES = [
  { title: '来源先行', desc: '每件标本附卡片，写明来源、产地、名录核对日期与凭证编号；缺凭证不上架。' },
  { title: '物种名写法', desc: '中文名用宋体；拉丁学名一律斜体，属名首字母大写、种加词小写。' },
  { title: '朱砂只用一点', desc: '一个画面最多一处红色，方寸标志自带的圆点不算。山海造物用于钤印，方寸自然用于「直播中」和倒计时。' },
  { title: '竖屏安全区', desc: '1080 × 1920 画面里，顶部 230、底部 480、右侧 150 px 不放品牌与商品信息。这是保守值，开播前用手机实看。' },
  { title: '开场与收尾成对', desc: '开播板、中场板、下播板用同一品牌的同一套，不混搭；短视频片头 1–2 秒，片尾 2–3 秒。' },
  { title: '标志不混用', desc: '一件物料只有一个主标。需要同时出现时，方寸自然在主位，山海造物以一行小字标注，两个图形不并排。' }
]

/** 新物料上线前的检查项 */
export const REVIEW_CHECKS = [
  { title: '品牌选对了', desc: '门店与馆藏用山海造物，直播与电商用方寸自然。' },
  { title: '标志版本对', desc: '颜色版本、尺寸档与底色匹配，安全区干净。' },
  { title: '颜色在表内', desc: '没有自创色，红色不超过一处。' },
  { title: '物种信息齐', desc: '中文名、斜体学名、毫米尺寸、来源都在。' },
  { title: '说法合规', desc: '没有「绝版、国家保护、野外稀有」一类说法，也没有绝对化用语。' }
]

/** 画板 / 包装尺寸：两个品牌共用 */
export const SIZE_PRESETS = [
  { scene: '直播贴片、开关板、短视频', size: '1080 × 1920 px', note: 'PNG；贴片需透明底' },
  { scene: '直播封面', size: '1080 × 1440 px', note: '标题放上半部' },
  { scene: '商品主图', size: '1440 × 1440 px', note: '第一张放白底图，不加文字' },
  { scene: '物种卡', size: '85 × 54 mm', note: '出血 3 mm' },
  { scene: '封箱胶带', size: '宽 48 mm', note: '方寸自然的刻度按 33.3 mm 一寸印刷' }
]

const luminance = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
/** WCAG 对比度，界面据此显示文字配色是否达标 */
export const contrast = (a, b) => {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m)
  return (x + 0.05) / (y + 0.05)
}

/** 标志 → 独立 SVG 文件文本。transparent=true 时不带底色 */
export function logoSvg(brand, logo, scheme, { transparent = true } = {}) {
  const [x, y, w, h] = logo.viewBox.split(' ').map(Number)
  const bg = transparent ? '' : `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${scheme.bg}"/>`
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${logo.viewBox}" width="${w}" height="${h}" role="img" aria-label="${brand.name}${logo.name}">${bg}${logo.render(scheme)}</svg>`
}

/** 设计令牌导出：给官网、小程序、外部设计师用 */
export function brandCssTokens(brand) {
  const lines = brand.colors.map((c) => `  --${brand.id}-${c.key.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase())}: ${c.hex.toLowerCase()}; /* ${c.name} */`)
  return `:root {\n${lines.join('\n')}\n}\n`
}
export function brandJson(brand) {
  const { id, name, en, version, slogan, colors } = brand
  return JSON.stringify({ id, name, en, version, slogan, colors, fonts: brand.fonts.map(({ role, family, weight }) => ({ role, family, weight })) }, null, 2) + '\n'
}
