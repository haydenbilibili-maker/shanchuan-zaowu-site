#!/usr/bin/env node
/**
 * C 端浏览与发现动线（A 流）离线预览：首页 / 馆藏 / 标本工坊（开发工具，**不在 check:admin 里**：需要本机 Chrome）
 *
 * 结构与样式**从真源码现读**（wxml-preview 渲染器，自定义组件整棵跳过；`sensitive-blur-gate` 只是包图的壳，按透明容器展开）；
 * `--rev <git 提交>` 改读该提交的同名文件，用来出「改前」图。无头 Chrome 以 750px 视口截图（rpx 1:1 当 px）。
 * 只能证明「结构 / 层级 / 文案对」，证明不了真机 rpx 精度与原生组件行为（错题本 E8 / E26）。
 *
 * 用法：
 *   node miniprogram/scripts/render-a-flow-preview.mjs --out-dir <目录> [--rev HEAD] [--only home,category-all]
 */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { spawn, spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { dirname, join, resolve, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { renderWxml } from './lib/wxml-preview.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(HERE, '..', '..')
const MP = join(ROOT, 'miniprogram')

const argv = process.argv.slice(2)
const argOf = (n, d) => {
  const i = argv.indexOf(n)
  return i >= 0 && argv[i + 1] ? argv[i + 1] : d
}
const outDir = resolve(argOf('--out-dir', join(tmpdir(), 'a-flow-preview')))
const rev = argOf('--rev', '')
const only = argOf('--only', '')
// --measure：不截图，在真实 Chrome 里量出所有「直接带字」元素的计算色与最近不透明祖先底的对比度（同 report:colors --verify 的算法）
const measure = argv.includes('--measure')
const MEASURE_JS = `(() => {
  const parse = (s) => (String(s).match(/[\\d.]+/g) || []).map(Number)
  const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]) }
  const rows = []
  for (const el of document.body.querySelectorAll('*')) {
    const own = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent.trim()).join('')
    if (!own || !el.getClientRects().length) continue
    const cs = getComputedStyle(el)
    const layers = []
    for (let p = el; p; p = p.parentElement) {
      const c = parse(getComputedStyle(p).backgroundColor)
      const al = c.length > 3 ? c[3] : 1
      if (al > 0) layers.push([c[0], c[1], c[2], al])
      if (al >= 1) break
    }
    let b = [26, 24, 20]
    for (const [r, g, bl, al] of layers.reverse()) b = [r * al + b[0] * (1 - al), g * al + b[1] * (1 - al), bl * al + b[2] * (1 - al)]
    const fc = parse(cs.color), fa = fc.length > 3 ? fc[3] : 1
    const a = [0, 1, 2].map((i) => fc[i] * fa + b[i] * (1 - fa))
    const bg = 'rgb(' + b.map(Math.round).join(', ') + ')'
    const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x)
    rows.push({ cls: String(el.className || el.tagName).slice(0, 60), text: own.slice(0, 16), color: cs.color, bg, ratio: Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100, fs: cs.fontSize })
  }
  const pre = document.createElement('pre'); pre.id = '__m'; pre.textContent = JSON.stringify(rows); document.body.appendChild(pre)
})()`
mkdirSync(outDir, { recursive: true })

function read(abs) {
  if (!rev) return readFileSync(abs, 'utf8')
  const r = spawnSync('git', ['show', `${rev}:${relative(ROOT, abs)}`], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 })
  if (r.status !== 0) throw new Error(`git show ${rev}:${relative(ROOT, abs)} 失败`)
  return r.stdout
}

const chrome = [
  process.env.CHROME_PATH,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium'
].filter(Boolean).find((p) => existsSync(p))
if (!chrome) {
  console.error('✗ 未找到 Chrome（可用 CHROME_PATH 指定）——预览工具，不参与守卫')
  process.exit(1)
}

const rpx2px = (t) => t.replace(/(-?\d*\.?\d+)rpx/g, '$1px')

function loadWxss(file, seen = new Set()) {
  if (seen.has(file)) return ''
  seen.add(file)
  return read(file).replace(/@import\s+['"]([^'"]+)['"];?/g, (_, rel) => {
    const p = rel.startsWith('/') ? join(MP, rel) : resolve(dirname(file), rel)
    return existsSync(p) ? loadWxss(p, seen) : ''
  })
}

const IMG = (name) => `file://${join(ROOT, 'public/images/price-list', name)}`
const pics = [
  'blue-morpho-dome-single.jpg', 'blood-ripple-butterfly-dome.jpg', 'blue-morpho-wood-frame.jpg',
  'dandelion-glass-dome.jpg', 'domestic-mixed-butterfly-frame-01.jpg', 'butterfly-plant-combo-frame-01.jpg'
].map(IMG)

const products = [
  { _id: 'p1', title: '光明女神闪蝶 · 玻璃罩', latinName: 'Morpho helena', price: 388, displayImage: pics[0], image: pics[0], themeName: '晨雾', craftTags: [{ key: 'dome', label: '玻璃罩' }] },
  { _id: 'p2', title: '红锯蛱蝶单只穹顶摆件（长标题测试截断是否两行内收住）', latinName: 'Cethosia biblis', price: 168, displayImage: pics[1], image: pics[1], craftTags: [{ key: 'dome', label: '穹顶' }, { key: 'hand', label: '手作' }] },
  { _id: 'p3', title: '大蓝闪蝶 · 原木框', latinName: 'Morpho didius', price: 520, displayImage: pics[2], image: pics[2], soldOut: true },
  { _id: 'p4', title: '蒲公英玻璃球', latinName: '', price: 98, displayImage: pics[3], image: pics[3], craftTags: [] }
]

function homeData(extra = {}) {
  return {
    isSinglePage: false, navTop: 44, isScrolled: false, pageError: false, pageErrorMsg: '',
    // 2026-12-07 头部：问候 + 博物日历日签 + 博物君头像章
    cast: { hello: '晚上好，令狐冲大哥', eyebrow: 'DEC 06 · SUN', opening: '今日已闭馆 · 明天 10:00 见', word: '晚上好', nick: '令狐冲大哥', nickLong: false, guide: true, avatar: pics[1],
      items: [{ key: 'k1', tone: 'success', kind: 'tip', tag: '趣味提示', text: '夜里把柜灯调暗些，强光会让颜色变淡' }] },
    castIndex: 0, guideStatus: { tone: 'online', label: '博物君·在线', aria: '在线' }, showNatureCalendar: true,
    calendarLeaf: { top: 'JAN', big: '7', foot: 'THU', mark: '盖', stamped: false, aria: '打开博物日历' },
    showBanners: true, showLive: false, liveSession: null, loadingBanners: false, heroAutoplay: false,
    currentBannerIndex: 0,
    banners: [
      { id: 'b1', image: pics[0], title: '秋分 · 闪蝶新到馆', subtitle: '', badge: '' },
      { id: 'b2', image: pics[2], title: '原木框系列', subtitle: '一框一景' }
    ],
    showMaShangYou: true, wishWallWishes: [],
    showCategories: true,
    categories: [
      { _id: 'c1', icon: '蝶', displayName: '昆虫', enName: 'INSECTA' },
      { _id: 'c2', icon: '叶', displayName: '植物', enName: 'PLANTAE' },
      { _id: 'c3', icon: '贝', displayName: '海洋', enName: 'MARINE' },
      { _id: 'c4', icon: '石', displayName: '矿物', enName: 'MINERAL' }
    ],
    currentOrbId: '', orbExpanded: false, orbLoading: false, orbProducts: [], orbLoadingMore: false,
    showRecommendations: true, showNewArrivals: true,
    atelierHeroImage: pics[4], workshopStoreName: '星宸标本工作室', showSpecimenCustom: true, showPetMemorial: true,
    showCollections: true, loadingCollections: false,
    collections: [
      { _id: 'e1', cover: pics[5], title: '山野之春', brief: '' },
      { _id: 'e2', cover: pics[3], title: '海的记忆', brief: '贝壳与珊瑚的十二种形状' }
    ],
    showFramers: true, loadingFramers: false,
    framers: [{ _id: 'f1', avatar: pics[1], name: '林一', title: '昆虫标本师' }, { _id: 'f2', avatar: pics[0], name: '周舟', title: '植物压花' }],
    showActivities: true,
    activities: [{ _id: 'a1', day: '03', month: 'OCT', status: 'open', cover: pics[2], title: '海洋标本制作体验课', location: '星宸标本工作室', price: 200 }],
    ...extra
  }
}

function categoryData(extra = {}) {
  return {
    statusBarHeight: 44, headerHeight: 250, listLoading: false, currentSubtitle: '全部品类', keyword: '',
    showAiIdentify: true, showSpecimenCustom: true,
    categories: [
      // 2026-10-19：按线上真实八个馆（含长名），看得出一行横滑与右侧渐隐
      { _id: 'all', shortName: '全部' }, { _id: 'c1', shortName: '蝴蝶昆虫馆' }, { _id: 'c2', shortName: '首饰馆' }, { _id: 'c3', shortName: '植物馆' },
      { _id: 'c4', shortName: '动物馆' }, { _id: 'c5', shortName: '海洋馆' }, { _id: 'c6', shortName: '矿石馆' }, { _id: 'c7', shortName: '衍生品' }
    ],
    currentId: 'all', currentSubId: '', subCategories: [], subRowLabel: '',
    filterActiveCount: 0, filterSummary: '', pageError: false, pageErrorMsg: '',
    scrollTop: 0, scrollIntoView: '', fallbackImg: '',
    showSpecimenArchive: true, showContentSection: true,
    contentItems: [{ _id: 'w1', coverImage: pics[0], typeLabel: '物种档案', title: '光明女神闪蝶', latinName: 'Morpho helena' }],
    contentTotal: 12, archiveIndex: 3, hallIntoView: '',
    orphanProducts: products, orphanTotal: 4,
    loadingMore: false, hasMoreContent: false, hasMoreProducts: false,
    filterPanelVisible: false, filterRootName: '', filterCategoryOptions: [], appliedFilters: {},
    ...extra
  }
}

/** 工坊四格文案从真 FEATURES 现读（key / overline / title / desc / highlight），不手抄 */
function atelierTiles() {
  const src = read(join(MP, 'pages/atelier/index.js'))
  const body = src.slice(src.indexOf('const FEATURES = ['), src.indexOf('\n]', src.indexOf('const FEATURES = [')))
  return body.split(/\n  \{/).slice(1).map((blk) => {
    const pick = (k) => (new RegExp(`${k}: '([^']*)'`).exec(blk) || [])[1] || ''
    return { key: pick('key'), overline: pick('overline'), title: pick('title'), desc: pick('desc'), highlight: /highlight: true/.test(blk) }
  })
}

function atelierData(extra = {}) {
  return {
    heroImage: pics[4],
    introText: '四条路径，都从一件真实的标本开始。',
    tiles: atelierTiles(),
    showPetMemorial: true, showSpecimenCustom: true, workshopStoreName: '星宸标本工作室',
    ...extra
  }
}

const PAGES = {
  home: { wxml: 'pages/index/index.wxml', wxss: 'pages/index/index.wxss' },
  category: { wxml: 'pages/category/index.wxml', wxss: 'pages/category/index.wxss' },
  atelier: { wxml: 'pages/atelier/index.wxml', wxss: 'pages/atelier/index.wxss' },
  identify: { wxml: 'subpackages/feature/identify/index.wxml', wxss: 'subpackages/feature/identify/index.wxss' },
  wiki: { wxml: 'subpackages/content/collection-detail/index.wxml', wxss: 'subpackages/content/collection-detail/index.wxss' },
  detail: { wxml: 'subpackages/feature/detail/index.wxml', wxss: 'subpackages/feature/detail/index.wxss' },
  calendar: { wxml: 'subpackages/content/calendar/index/index.wxml', wxss: 'subpackages/content/calendar/index/index.wxss' },
  stamps: { wxml: 'subpackages/content/calendar/stamps/index.wxml', wxss: 'subpackages/content/calendar/stamps/index.wxss' },
  skinConfig: { wxml: 'subpackages/manager/skin-config/index.wxml', wxss: 'subpackages/manager/skin-config/index.wxss' },
  user: { wxml: 'pages/user/index.wxml', wxss: 'pages/user/index.wxss' },
  guide: { wxml: 'subpackages/feature/museum-guide/index.wxml', wxss: 'subpackages/feature/museum-guide/index.wxss' }
}

// 2026-12-06 博物日历：数据从真源现读（与页面同一个 calendarData）；2026-12-07 2.0：刻版线描 / 日戳 / 节气印 / 纪念邮票同源计算
function calLoad(rel) {
  const mm = { exports: {} }
  const src = read(join(MP, 'subpackages/content/calendar', rel))
  new Function('module', 'exports', 'require', src)(mm, mm.exports, (r) => calLoad(join(dirname(rel), r).replace(/\.js$/, '') + '.js'))
  return mm.exports
}

function calendarScene(date, extra = {}) {
  const cd = calLoad('utils/calendarData.js')
  const st = calLoad('utils/stamps.js')
  const pl = calLoad('plates/index.js')
  const cfg = calLoad('data/almanacConfig.js')
  const day = cd.dayView(date)
  const plate = pl.plateUri(day.mmdd)
  const stamped = !!extra.stamped
  const left = 364 - day.index
  const sky = calLoad('utils/sky.js')
  const sun = sky.sunTimes(2027, day.month, day.day)
  const moon = sky.moonPhase(day.date)
  return { day, plate, sky: { rise: sun.rise, set: sun.set, len: sun.lenText, moon: moon ? moon.name : '', moonImg: moon ? sky.moonSvg(moon, '#FFFCF2', 'rgba(90,68,38,0.42)') : '' }, term: cd.termInfo(date), pad: left > 240 ? 3 : left > 120 ? 2 : left > 0 ? 1 : 0, guideOpen: true,
    asks: [`讲讲${day.nameZh}：它有什么有意思的地方？`, `${day.nameZh}做成标本，怎么保存才不褪色？`], flip: '', view: 'day', grid: cd.monthGrid(day.month), isToday: false, preview: true, gift: false,
    atlasNote: day.atlasId ? `第 ${day.atlasId} 页 · 当天打开可点亮` : '', atlasLit: false,
    stamped, postmark: stamped ? st.postmarkView(day, 200) : null, stampCount: stamped ? 12 : 0,
    fold: '', notesOpen: false, relatedAll: false, specimenFirst: /保护|CITES|违法|不可采集/.test(day.specimen || ''), note: '',
    saving: false, notice: '', termSeal: day.jieqi ? st.termSealView(day.jieqi, true) : null, fest: st.festStampView(day, plate),
    termGift: day.jieqi ? Object.assign({ term: day.jieqi }, cfg.TERM_GIFTS[day.jieqi], { product: { _id: 'g1', image: pics[1] } }) : null,
    monthPick: cfg.MONTH_PICKS[day.month - 1],
    monthPicks: [{ _id: 'm1', title: '大蓝闪蝶玻璃罩（单只）', price: 268, image: pics[0] }, { _id: 'm2', title: '天堂凤蝶实木框', price: 468, image: pics[1] }],
    related: [{ _id: 'p1', title: day.nameZh + ' · 玻璃罩标本', latinName: day.nameLatin, price: 268, image: pics[0], tag: '同种', tagKin: false },
      { _id: 'p2', title: '国内杂蝶（约30种）相框', latinName: '', price: 198, image: pics[1], tag: '同类 · 蝴蝶', tagKin: true }], ...extra }
}

/** 博物君开场：欢迎语 + 今天的日签卡（与页面 loadCalendarCard 同算法）+ 开场问题 */
function guideScene(date, reply) {
  const mm = { exports: {} }
  new Function('module', 'exports', 'require', read(join(MP, 'subpackages/feature/museum-guide/guideChat.js')))(mm, mm.exports, () => ({}))
  const G = mm.exports
  const cd = calLoad('utils/calendarData.js')
  const d = cd.clampDate(date)
  const day = cd.dayView(d)
  const avatar = `data:image/svg+xml;utf8,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><rect width="40" height="40" fill="#C4A76C"/></svg>')}`
  const base = {
    guideAvatar: avatar, messages: [G.makeMessage('guide', G.WELCOME, { isWelcome: true })],
    starterList: G.starterList ? G.starterList() : [], starterCards: G.starterCards(), placeholderQ: G.placeholderFor ? G.placeholderFor() : G.starterCards()[0].q,
    hasAsked: false, draft: '', sending: false, quota: null, quotaText: '', closed: false, questionMax: G.QUESTION_MAX, showJump: false, calReady: true,
    cal: { date: d, preview: d !== date, md: `${day.month} 月 ${day.day} 日`, day: day.day, monthEn: day.monthEn.slice(0, 3).toUpperCase(), name: day.nameZh, latin: day.nameLatin, term: `${day.term} · ${day.hou}`, asks: cd.asksFor(day),
      when: `${d === date ? '今天' : `${day.month} 月 ${day.day} 日`} · ${day.term}`, ask: cd.asksFor(day).slice(-1)[0], plate: calLoad('plates/index.js').plateUri(day.mmdd, '#C4A76C') }
  }
  if (!reply) return base
  const m = G.replyToMessage(Object.assign({ success: true }, reply.res)).message
  if (reply.goods) m.goods = reply.goods
  return Object.assign(base, { hasAsked: true, cal: null, messages: base.messages.concat([G.makeMessage('user', reply.q), m]) })
}
const GUIDE_ASKED = {
  q: '大蓝闪蝶为什么是蓝色的？',
  res: {
    answer: '它的蓝不是颜料，是光。\n\n大蓝闪蝶（Morpho menelaus）的鳞片上排着一层层极细的脊，把蓝光反射回来，其余颜色互相抵消。换个角度看，蓝会变深变浅，这叫结构色。翅膀背面没有这种结构，所以是褐色的。',
    followUps: ['结构色会褪色吗？', '雌蝶也这么蓝吗？'], actions: ['atlas', 'collection'], logId: 'x',
    species: [{ no: '001', zh: '大蓝闪蝶' }], basis: [{ type: 'atlas', id: '001', title: '大蓝闪蝶' }], noSource: false, unverified: [], quota: { left: 24, cap: 30 }
  },
  goods: [{ id: 'p1', title: '大蓝闪蝶 · 玻璃罩', price: '¥268', image: pics[0] }]
}

function stampsScene(month, stamps, preview) {
  let def = null
  const prev = globalThis.Page
  globalThis.Page = (o) => { def = o }
  try { calLoad('stamps/index.js') } finally { globalThis.Page = prev }
  // 真跑页面的 apply：今日条 / 年谱 / 章谱 / 月页都来自页面自己的逻辑
  const ctx = { data: Object.assign({}, def.data, { preview, month }), _today: '2027-06-30', setData(d) { Object.assign(this.data, d) } }
  Object.keys(def).forEach((k) => { if (typeof def[k] === 'function') ctx[k] = def[k].bind(ctx) })
  ctx.apply(stamps)
  return Object.assign({}, ctx.data, { saving: false, notice: '' })
}

function demoStamps() {
  const s = {}
  for (let d = 1; d <= 31; d++) s['01' + String(d).padStart(2, '0')] = 1
  // 三月到六月：断断续续，月底连上（看今日条与连续天数）
  for (let m = 3; m <= 6; m++) for (let d = 1; d <= 30; d++) if ((d * 7 + m) % 3 || d > 18) s[String(m).padStart(2, '0') + String(d).padStart(2, '0')] = 1
  delete s['0630']
  ;['0201', '0202', '0204', '0205', '0206', '0209', '0210', '0214', '0219', '0220', '0222', '0227'].forEach((k) => { s[k] = 1 })
  return s
}

const scenes = [
  { name: 'home', page: 'home', h: 3600, data: homeData() },
  { name: 'home-guide-low', page: 'home', h: 900, data: homeData({ guideStatus: { tone: 'low', label: '还可问 2 次', short: '2次', aria: '' }, calendarLeaf: { top: 'JAN', big: '17', foot: 'SUN', mark: '已盖', stamped: true, aria: '' } }) },
  { name: 'home-leaf-pre', page: 'home', h: 900, data: homeData({ calendarLeaf: { top: 'DEC', big: '7', foot: '倒数 25 天', mark: '', stamped: false, aria: '' } }) },
  { name: 'home-guide-rest', page: 'home', h: 900, data: homeData({ guideStatus: { tone: 'rest', label: '明日再来', short: '明日', aria: '' } }) },
  { name: 'home-christmas', page: 'home', h: 1700, tab: { skin: 'christmas', skinHue: '#C2463A' }, data: homeData(skinDecoData({ id: 'christmas', label: '', term: '', tone: '' })) },
  { name: 'home-newyear', page: 'home', h: 1700, tab: { skin: 'newyear', skinHue: '#E0C48A' }, data: homeData(skinDecoData({ id: 'newyear', label: '2027', term: '', tone: '' })) },
  { name: 'home-chunjie', page: 'home', h: 1700, tab: { skin: 'chunjie', skinHue: '#C8402F' }, data: homeData(skinDecoData({ id: 'chunjie', label: '丁未羊年', term: '', tone: '' })) },
  { name: 'home-season-xia', page: 'home', h: 1700, tab: { skin: 'season' }, data: homeData(skinDecoData({ id: 'season', label: '夏', term: '立夏', tone: 'xia' })) },
  { name: 'home-duanwu', page: 'home', h: 1700, tab: { skin: 'duanwu', skinHue: '#8DB27A' }, data: homeData(skinDecoData({ id: 'duanwu', label: '', term: '', tone: '' })) },
  { name: 'home-qixi', page: 'home', h: 1700, tab: { skin: 'qixi', skinHue: '#9FB2D6' }, data: homeData(skinDecoData({ id: 'qixi', label: '', term: '', tone: '' })) },
  { name: 'home-zhongqiu', page: 'home', h: 1700, tab: { skin: 'zhongqiu', skinHue: '#EFE3C2' }, data: homeData(skinDecoData({ id: 'zhongqiu', label: '', term: '', tone: '' })) },
  { name: 'home-christmas-shake', page: 'home', h: 1100, data: homeData(skinDecoData({ id: 'christmas', label: '', term: '', tone: '' }, { shower: true })) },
  { name: 'home-chunjie-tip', page: 'home', h: 1100, data: homeData(skinDecoData({ id: 'chunjie', label: '丁未羊年', term: '', tone: '' }, { tip: true })) },
  { name: 'home-earthday', page: 'home', h: 1700, tab: { skin: 'earthday', skinHue: '#8DB27A' }, data: homeData(skinDecoData({ id: 'earthday', label: '', term: '', tone: '' })) },
  { name: 'home-museumday', page: 'home', h: 1700, tab: { skin: 'museumday', skinHue: '#E0C48A' }, data: homeData(skinDecoData({ id: 'museumday', label: '', term: '', tone: '' })) },
  { name: 'home-kidsday', page: 'home', h: 1700, tab: { skin: 'kidsday', skinHue: '#C8402F' }, data: homeData(skinDecoData({ id: 'kidsday', label: '', term: '', tone: '' })) },
  { name: 'home-midyear', page: 'home', h: 1700, tab: { skin: 'midyear', skinHue: '#D9C9A4' }, data: homeData(skinDecoData({ id: 'midyear', label: '', term: '', tone: '' })) },
  { name: 'home-double11', page: 'home', h: 1700, tab: { skin: 'double11', skinHue: '#E0C48A' }, data: homeData(skinDecoData({ id: 'double11', label: '', term: '', tone: '' })) },
  { name: 'home-season-chun', page: 'home', h: 1700, tab: { skin: 'season' }, data: homeData(skinDecoData({ id: 'season', label: '春', term: '', tone: 'chun' })) },
  { name: 'home-season-dong', page: 'home', h: 1700, tab: { skin: 'season' }, data: homeData(skinDecoData({ id: 'season', label: '冬', term: '大雪', tone: 'dong' })) },
  { name: 'home-season-qiu', page: 'home', h: 1700, tab: { skin: 'season' }, data: homeData(skinDecoData({ id: 'season', label: '秋', term: '', tone: 'qiu' })) },
  { name: 'skin-config', page: 'skinConfig', h: 3000, data: skinConfigScene() },
  { name: 'calendar-day', page: 'calendar', h: 2900, data: calendarScene('2027-03-21', { stamped: true }) },
  { name: 'calendar-badge', page: 'calendar', h: 2900, data: calendarScene('2027-01-07', { stamped: true, notice: '今天的日戳已盖进集章册（第 7 枚 · 连续 7 天）。 新得一枚章「七连」：连续七天不落。', newBadge: '七连' }) },
  { name: 'calendar-sheet', page: 'calendar', h: 1624, data: calendarScene('2027-01-07', { stamped: true, sheet: { open: true, path: process.env.POSTER_PNG || '', saved: true, busy: false, err: '' } }) },
  { name: 'calendar-plain', page: 'calendar', h: 2700, data: calendarScene('2027-01-07', { stamped: true, stampFresh: false }) },
  { name: 'calendar-stamps', page: 'stamps', h: 3000, data: stampsScene(6, demoStamps(), false) },
  { name: 'calendar-stamps-pre', page: 'stamps', h: 1400, data: stampsScene(1, {}, true) },
  { name: 'calendar-stamps-full', page: 'stamps', h: 1800, data: stampsScene(1, demoStamps(), false) },
  { name: 'calendar-gift', page: 'calendar', h: 2700, data: calendarScene('2027-06-09', { gift: true, preview: false }) },
  { name: 'calendar-month', page: 'calendar', h: 2200, data: calendarScene('2027-02-06', { view: 'month' }) },
  { name: 'calendar-month-notes', page: 'calendar', h: 1400, data: (() => { const cd = calLoad('utils/calendarData.js'); return calendarScene('2027-02-06', { view: 'month', grid: cd.monthGrid(2, { '0203': 'x', '0206': 'x', '0214': 'x' }) }) })() },
  { name: 'calendar-quiz', page: 'calendar', h: 3600, data: (() => { const q = calLoad('utils/dayQuiz.js').quizFor(5); return calendarScene('2027-01-06', { stamped: true, quiz: Object.assign({}, q, { pick: -1, ok: false, right: 0 }), note: '' }) })() },
  { name: 'calendar-quiz-done', page: 'calendar', h: 3600, data: (() => { const q = calLoad('utils/dayQuiz.js').quizFor(5); const w = q.options.findIndex((o) => !o.ok); return calendarScene('2027-01-06', { stamped: true, fold: 'quiz', notesOpen: true, quiz: Object.assign({}, q, { pick: w, ok: false, right: 6 }), note: '早上七点在什刹海边，梅枝上第一朵开了半开，旁边还有两只麻雀抢着啄。' }) })() },
  { name: 'calendar-note-edit', page: 'calendar', h: 3600, data: calendarScene('2027-01-06', { stamped: true, quiz: null, fold: 'note', noteEditing: true, noteDraft: '早上七点在什刹海边，梅', noteMax: 120 }) },
  { name: 'guide-calcard', page: 'guide', h: 1500, data: guideScene('2027-03-21') },
  { name: 'guide-asked', page: 'guide', h: 1500, data: guideScene('2027-03-21', GUIDE_ASKED) },
  { name: 'guide-nosource', page: 'guide', h: 1000, data: guideScene('2027-03-21', { q: '蝴蝶的翅膀为什么那么薄？', res: { answer: '因为它只由两层薄膜和中间的翅脉撑起来。轻，才飞得动。', followUps: [], actions: [], basis: [], noSource: true, unverified: [] } }) },
  { name: 'guide-calcard-pre', page: 'guide', h: 1500, data: guideScene('2026-12-07') },
  { name: 'category-all', page: 'category', h: 1700, data: categoryData() },
  { name: 'category-christmas', page: 'category', h: 1100, data: categoryData(skinDecoData({ id: 'christmas', label: '', term: '', tone: '' })) },
  {
    name: 'category-filter-empty', page: 'category', h: 1100,
    data: categoryData({ currentId: 'c1', currentSubtitle: 'Kingdom Animalia', filterActiveCount: 2, filterSummary: '玻璃罩 · ¥100–200', orphanProducts: [], orphanTotal: 0, contentItems: [], contentTotal: 0, showContentSection: false })
  },
  { name: 'atelier', page: 'atelier', h: 1500, data: atelierData() },
  { name: 'identify-loading', page: 'identify', h: 1334, data: { busy: true, loadingText: '正在归档这件标本…', loadingStep: 2, uploadProgress: 62, recentList: [] } },
  // 2026-10-17 鉴定台重构：空闲态（取景框 / 门类 / 三步 / 最近鉴定 / 建议）
  { name: 'identify-idle', page: 'identify', h: 2200, data: { busy: false, categoryHint: '昆虫', quotaLamp: 'lamp-success', quotaText: '今日还可鉴定 17 次',
    categoryHints: [{ id: '', label: '不限', dot: 'cat-any' }, { id: '昆虫', label: '昆虫', dot: 'cat-insecta' }, { id: '矿石', label: '矿石', dot: 'cat-minerals' }, { id: '植物', label: '植物', dot: 'cat-plantae' }, { id: '海洋', label: '海洋', dot: 'cat-marine' }, { id: '动物', label: '动物', dot: 'cat-wood' }, { id: '衍生品', label: '衍生品', dot: 'cat-brass' }],
    flowSteps: [{ k: '入镜', v: '拍一张或选一张' }, { k: '归档', v: '照片存入你的鉴定记录' }, { k: '解读', v: '约 15–60 秒，给出物种与手记' }],
    photoTips: [{ k: '正对', v: '正对藏品主体，避免倾斜过大' }, { k: '柔光', v: '均匀柔光，减少玻璃罩与强反光' }, { k: '占满', v: '看翅脉或纹理时，让主体占满画面再拍' }, { k: '简洁', v: '背景简洁，主体占画面六成以上' }],
    recentList: [{ _id: 'r1', name: '大蓝闪蝶', latin: 'Morpho menelaus', thumb: '', timeText: '12 分钟前', archiveNo: 'No.7A3F', confLamp: 'lamp-success', confText: '高可信', catDot: 'cat-insecta' },
      { _id: 'r2', name: '紫水晶', latin: 'Amethyst', thumb: '', timeText: '10/14', archiveNo: 'No.19C2', confLamp: 'lamp-warn', confText: '中可信', catDot: 'cat-minerals' },
      { _id: 'r3', name: '褐翼蝙蝠', latin: 'Glauconycteris argentata', thumb: '', timeText: '11/24', archiveNo: 'No.0B5E', confLamp: 'lamp-error', confText: '待复核', catDot: '' }] } },
  {
    name: 'collection-detail', page: 'wiki', h: 1700,
    data: {
      isLoading: false, loadError: false, galleryImages: [pics[0], pics[1], pics[2]],
      wiki: { _id: 'w1', cn_name: '枯叶蛱蝶', latin_name: 'Kallima inachus', main_image: pics[0], tags: ['鳞翅目', '拟态'], stats: { views: 0, likes: 0 } },
      relatedProducts: [{ _id: 'p1', title: '枯叶蛱蝶 · 玻璃罩标本', price: 168, image: pics[1] }, { _id: 'p2', title: '蛱蝶三联框', price: 398, image: pics[2] }]
    }
  },
  {
    name: 'detail-sku', page: 'detail', h: 1334,
    data: {
      productId: 'p1', loadError: false, commerceReady: true, showSkuSheet: true, hasSku: true, displayPrice: '168', displayStock: 6, specSummary: '玻璃罩 · 小号',
      shippingHint: '满 199 包邮', buyCount: 1, skuConfirmText: '加入购物车', selectedSkuId: 's1', imgView: {},
      product: { _id: 'p1', images: [pics[1]], skus: [{ id: 's1', specLabel: '玻璃罩 · 小号', stock: 6 }, { id: 's2', specLabel: '玻璃罩 · 大号', stock: 0 }, { id: 's3', specLabel: '实木框', stock: 2 }] },
      selectedSku: { image: pics[1] }
    }
  }
]

/**
 * 规格画廊三种比例（横 3:2 / 竖 9:16 / 方 1:1）：只渲染详情页「多规格」片段（fragment），image 的 mode 按真机语义映射
 * （aspectFill→cover / aspectFit→contain / widthFix→高随宽）；页面 JS 定义了 SPEC_RATIO_MIN/MAX 时，
 * 注入脚本按同一公式模拟 bindload 定高（取图片原始宽高 × 容器宽，夹在区间内）。
 */
const SPEC = (name) => `file://${join(ROOT, '.tmp/a-flow/spec-imgs', name)}`
const specScene = (name, img) => ({
  name, page: 'detail', h: 1250, fragment: ['<!-- 多规格：', '<!-- 单规格'],
  data: {
    detailGalleryMode: 'sku', imgView: {}, imgThumbView: {},
    detailImageGroups: [{ id: 'g', label: '绿色系' }, { id: 'p', label: '紫色系' }], activeDetailGroupId: 'p', activeDetailGroupLabel: '紫色系',
    activeDetailImages: [img], activeDetailSlide: 0, selectedSkuSizeText: '',
    sharedDetailImages: [SPEC('landscape-3x2.jpg'), SPEC('portrait-9x16.jpg'), SPEC('square-1x1.jpg')]
  }
})
scenes.push(specScene('spec-landscape', SPEC('landscape-3x2.jpg')), specScene('spec-portrait', SPEC('portrait-9x16.jpg')), specScene('spec-square', SPEC('square-1x1.jpg')))

function specEmulation() {
  const js = read(join(MP, 'subpackages/feature/detail/index.js'))
  const lo = (/const SPEC_RATIO_MIN = ([\d.]+)/.exec(js) || [])[1]
  const hi = (/const SPEC_RATIO_MAX = ([\d.]+)/.exec(js) || [])[1]
  if (!lo || !hi) return ''
  return `<script>(() => {
    const sw = document.querySelector('.detail-spec-swiper'); const img = sw && sw.querySelector('img')
    if (!img) return
    const fit = () => { const r = img.naturalHeight / img.naturalWidth; const h = Math.round(sw.getBoundingClientRect().width * Math.min(${hi}, Math.max(${lo}, r)))
      sw.style.height = h + 'px'; sw.classList.remove('is-loading'); if (r > ${hi} || r < ${lo}) img.setAttribute('aria-mode', 'aspectFit') }
    img.complete && img.naturalWidth ? fit() : img.addEventListener('load', fit)
  })()</script>`
}

/** 预览里没有组件实现：只包图的壳按透明容器展开，其余自定义组件仍整棵跳过 */
const unwrapGateOnly = (s) => s.replace(/<sensitive-blur-gate\b[^>]*>/g, '<block>').replace(/<\/sensitive-blur-gate>/g, '</block>')
// <template name> 定义 + <template is> 引用：预览器不认 template，按名字原地展开（数据同作用域，足够出图）
function inlineTemplates(s) {
  const defs = {}
  s = s.replace(/<template\s+name="([^"]+)"\s*>([\s\S]*?)<\/template>/g, (_, name, body) => { defs[name] = body; return '' })
  return s.replace(/<template\s+is="([^"]+)"([^>]*)\/>/g, (_, name, attrs) => {
    const cond = (attrs.match(/wx:if="([^"]*)"/) || [])[1]
    const body = defs[name] || ''
    return cond ? `<block wx:if="${cond}">${body}</block>` : body
  })
}
// 2026-12-07 多皮肤：把 <skin-deco variant="x" /> 换成组件本体（variant 写死），组件样式随场景追加
const SKIN_DECO = 'subpackages/plays/components/SkinDeco/index'
function inlineSkinDeco(s) {
  if (!/<skin-deco\b/.test(s)) return s
  const body = read(join(MP, SKIN_DECO + '.wxml')).replace(/<!--[\s\S]*?-->/g, '')
  return s.replace(/<skin-deco\s+variant="([a-z]+)"((?:\s+[\w:-]+="[^"]*")*)\s*\/>/g, (_, v, attrs = '') => {
    const attr = (k) => ((attrs.match(new RegExp(`\\s${k}="([^"]*)"`)) || [])[1])
    const over = !!attr('overlay')
    let b = body.replace(/\{\{variant === '([a-z]+)'\}\}/g, (m, w) => (w === v ? '{{true}}' : '{{false}}'))
      .replace("{{overlay ? 'is-over' : ''}}", over ? 'is-over' : '').replace(/\{\{overlay && /g, over ? '{{true && ' : '{{false && ')
    let html = `<view class="${attr('class') || ''}">${b}</view>`
    if (v === 'card') html = `<block wx:if="{{card}}">${html}</block>`
    if (attr('wx:if')) html = `<block wx:if="${attr('wx:if')}">${html}</block>`
    return html
  })
}
/** 真跑工作台皮肤页 + 云函数 skinCalendar（假 wx / 假页门禁），取 applyRows 后的数据 */
function skinConfigScene() {
  const fn = { exports: {} }
  const fnReq = (r) => (r === 'wx-server-sdk' ? { init() {}, DYNAMIC_CURRENT_ENV: '', database: () => ({ command: {}, serverDate() {} }), getWXContext: () => ({}) } : {})
  new Function('module', 'exports', 'require', read(join(MP, 'cloudfunctions/getContentDisplayFlags/index.js')))(fn, fn.exports, fnReq)
  const sk = fn.exports._skin
  const cfg = sk.normalizeSkinConfig({ auto: true, seasons: true, fx: 'full', skins: { chunjie: { mode: 'auto' }, newyear: { mode: 'auto' }, christmas: { mode: 'auto' }, duanwu: { mode: 'auto' }, qixi: { mode: 'auto' }, zhongqiu: { mode: 'auto' }, earthday: { mode: 'auto' }, museumday: { mode: 'auto' }, kidsday: { mode: 'auto' }, season: { mode: 'off' } } })
  let def
  new Function('Page', 'require', 'wx', read(join(MP, 'subpackages/manager/skin-config/index.js')))((d) => { def = d }, () => ({}), {})
  const self = { data: JSON.parse(JSON.stringify(def.data)), setData(d) { Object.assign(this.data, d) } }
  Object.keys(def).forEach((k) => { if (typeof def[k] === 'function') self[k] = def[k].bind(self) })
  self._calendar = sk.skinCalendar(cfg, 2026, '12-07')
  self.setData({ ready: true, loading: false, auto: true, seasons: true, preview: 'chunjie' })
  self.applyRows(cfg.skins, { id: 'season', name: '节气四季', label: '冬', term: '大雪' }, false)
  return self.data
}
/** 真跑 SkinDeco 组件（假 Component / 假 utils/skin），三种 variant 各算一遍再合并（键互不重叠：heroImg / cardImg / stripImg） */
function skinDecoData(info, opts = {}) {
  if (!info) return { skin: '' }
  const art = { exports: {} }
  new Function('module', 'exports', 'require', read(join(MP, 'subpackages/plays/components/SkinDeco/art.js')))(art, art.exports, () => ({}))
  let def
  const req = (r) => (/art$/.test(r) ? art.exports : { currentSkinId() {}, currentSkinInfo: () => info, subscribeSkin() {}, ensureSkin() {} })
  new Function('Component', 'require', 'wx', read(join(MP, 'subpackages/plays/components/SkinDeco/index.js')))((d) => { def = d }, req, {})
  const out = {}
  for (const variant of ['strip', 'card', 'hero']) {
    const self = { data: {}, properties: { variant, overlay: variant === 'hero' }, setData(d) { Object.assign(this.data, d) }, triggerEvent() {} }
    Object.keys(def.methods).forEach((k) => { self[k] = def.methods[k].bind(self) })
    self.apply(info)
    if (variant === 'hero' && opts.shower) self.shower()
    if (variant === 'hero' && opts.tip) self.setData({ shakeTip: '摇一摇手机 · 下一场雪' })
    Object.entries(self.data).forEach(([k, v]) => { if (v && (!Array.isArray(v) || v.length) && !(k in out && k === 'skin')) out[k] = v })
  }
  out.skin = info.id
  out.particles = (out.particles || []).map((p) => ({ ...p, style: p.style + `top:${(parseInt(p.key.replace(/\D/g, ""), 10) * 37) % 300}rpx;opacity:.8;` }))
  out.shower = (out.shower || []).map((p, i) => ({ ...p, style: p.style + `top:${40 + ((i * 53) % 420)}rpx;` }))
  return out
}
const unwrapGate = (s) => inlineSkinDeco(inlineTemplates(unwrapGateOnly(s)))

async function shoot(scene) {
  const missing = new Set()
  // ⚠️ 2026-10-17：替换裸 page 选择器不能写 \bpage —— `.page {` 的 page 前也是词边界，会把页面根类 .page 改成 .body（页面内边距整个丢失）；与 render-core-flows-preview 同一修法
  const page = PAGES[scene.page]
  // 下拉刷新的 slot 在微信里不占正文高度，出图时去掉
  let wxml = unwrapGate(read(join(MP, page.wxml)).replace(/<view slot="refresher"[^>]*>(?:\s*<view\b[\s\S]*?<\/view>)*\s*<\/view>/, '').replace(/<wxs[^>]*\/>/g, '').replace(/<wxs\b[^>]*>[\s\S]*?<\/wxs>/g, ''))
  if (scene.fragment) {
    const [from, to] = scene.fragment
    wxml = `<view style="padding: 32rpx;"><view class="detail-content">${wxml.slice(wxml.indexOf(from), wxml.indexOf(to))}</view></view>`.replace(/\bmode="/g, 'aria-mode="')
  }
  const latin = { display: (s) => s || '' }
  const body = renderWxml(wxml, { latin, ...scene.data }, { lenient: true, onMissing: (k) => missing.add(k) })
  // 截图是静帧：弹层的进场动画（fill-mode both）在第 0 帧是透明的，预览里直接给终态
  const css = rpx2px(loadWxss(join(MP, 'app.wxss')) + '\n.ui-pop-mask,.ui-pop-sheet,.ui-pop-dialog{animation:none!important}\n' + loadWxss(join(MP, page.wxss)) + (/<skin-deco\b/.test(read(join(MP, page.wxml))) ? '\n' + loadWxss(join(MP, SKIN_DECO + '.wxss')).replace(/animation[^;]*;/g, '') : ''))
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
html, body { margin: 0; padding: 0; width: 750px; background: #1a1814; color: #fff; font-family: -apple-system, "PingFang SC", sans-serif; }
img { object-fit: cover; }
img:not([src]), img[src=""] { visibility: hidden; }
</style><style>${css.replace(/(^|[\s,}>+~(])page(?=\s*\{)/g, '$1body')}</style><style>
.main-scroll { height: auto !important; position: static !important; overflow: visible !important; }
.page-ency .sticky-header { position: relative !important; }
.floating, .floating-shadow, .slide-up-anim, .blink, .mg-cal-img { animation: none !important; }
${scene.fragment ? `img[aria-mode="aspectFill"] { object-fit: cover; } img[aria-mode="aspectFit"] { object-fit: contain; } img[aria-mode="widthFix"] { height: auto !important; }
.detail-spec-swiper { position: relative; } .detail-spec-swiper > div:not(:first-child) { display: none; } .detail-spec-swiper > div { height: 100%; }` : ''}
</style></head><body>${body.replace(/style="([^"]*)"/g, (m, v) => `style="${rpx2px(v)}"`).replace(/src="\/(?!\/)/g, `src="file://${MP}/`)}${scene.tab ? (() => { const t = tabBarHtml(rpx2px, scene.tab); return `<style>${t.css}</style>${t.html.replace(/style="([^"]*)"/g, (m, v) => `style="${rpx2px(v)}"`)}` })() : ''}${measure ? `<script>${MEASURE_JS}</script>` : ''}${scene.fragment ? specEmulation() : ''}</body></html>`
  const htmlPath = join(tmpdir(), `a-flow-${scene.name}-${process.pid}.html`)
  writeFileSync(htmlPath, html)
  const out = join(outDir, `${scene.name}.png`)
  if (existsSync(out)) rmSync(out)
  const profile = mkdtempSync(join(tmpdir(), 'a-flow-preview-'))
  if (measure) {
    const r = spawnSync(chrome, [
      '--headless=new', '--disable-gpu', '--no-sandbox', '--no-first-run', '--no-default-browser-check', '--allow-file-access-from-files',
      `--user-data-dir=${profile}`, '--virtual-time-budget=3000', `--window-size=750,${scene.h}`, '--dump-dom', `file://${htmlPath}`
    ], { encoding: 'utf8', maxBuffer: 1 << 27, timeout: 120000 })
    try { rmSync(profile, { recursive: true, force: true }) } catch { /* ignore */ }
    try { rmSync(htmlPath, { force: true }) } catch { /* ignore */ }
    const m = /<pre id="__m">([\s\S]*?)<\/pre>/.exec(r.stdout || '')
    const rows = m ? JSON.parse(m[1].replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&')) : []
    writeFileSync(join(outDir, `${scene.name}.measure.json`), JSON.stringify(rows, null, 1))
    console.log(`✓ ${scene.name} 实测 ${rows.length} 个带字元素 → ${join(outDir, `${scene.name}.measure.json`)}`)
    return
  }
  const child = spawn(chrome, [
    '--headless=new', '--disable-gpu', '--no-sandbox', '--no-first-run', '--no-default-browser-check', '--allow-file-access-from-files',
    `--user-data-dir=${profile}`, '--hide-scrollbars', '--force-device-scale-factor=1', '--virtual-time-budget=3000',
    `--window-size=750,${scene.h}`, `--screenshot=${out}`, `file://${htmlPath}`
  ], { stdio: 'ignore' })
  const deadline = Date.now() + 120000
  let lastSize = -1
  while (Date.now() < deadline) {
    const size = existsSync(out) ? statSync(out).size : 0
    if (size > 1000 && size === lastSize) break
    lastSize = size
    await new Promise((r) => setTimeout(r, 400))
  }
  try { child.kill('SIGKILL') } catch { /* ignore */ }
  try { rmSync(profile, { recursive: true, force: true }) } catch { /* ignore */ }
  try { rmSync(htmlPath, { force: true }) } catch { /* ignore */ }
  if (!existsSync(out)) throw new Error(`截图未生成：${scene.name}`)
  console.log(`✓ ${scene.name} → ${out}${missing.size ? `（缺字段按空渲染 ${missing.size} 个：${[...missing].slice(0, 6).join(' / ')}）` : ''}`)
}

/**
 * --devices：首页按真机尺寸逐机型出图 + 量布局（第 5 轮「页面恰好一屏」）
 * 视口 = 机型逻辑分辨率，rpx 按 宽/750 换算，env(safe-area-inset-*) 换成机型值，navTop 取胶囊 top（状态栏 + 4），
 * 叠上真 custom-tab-bar 与微信原生状态栏 / 胶囊示意；main-scroll 保持真实高度（不展开）。
 * 量：文档可滚高度 − 视口（>0 即整页还能被拖动）、滚动区底 vs 底栏顶、头部胶囊 vs 微信胶囊是否相交；
 * 截图为未滚动的首屏（headless --screenshot 按文档坐标截取，整页滚动后 fixed 元素会错位，故不滚）。
 */
const DEVICES = [
  { name: 'iphone-se', label: 'iPhone SE（无刘海）', w: 375, h: 667, top: 20, bottom: 0 },
  { name: 'iphone-8plus', label: 'iPhone 8 Plus（无刘海大屏）', w: 414, h: 736, top: 20, bottom: 0 },
  { name: 'iphone-13-14', label: 'iPhone 13 / 14（刘海）', w: 390, h: 844, top: 47, bottom: 34 },
  { name: 'iphone-pro-max', label: 'iPhone 14 Pro Max（灵动岛）', w: 430, h: 932, top: 59, bottom: 34 }
]
const DEVICE_JS = `(() => {
  const r = (s) => { const e = document.querySelector(s); return e ? e.getBoundingClientRect() : null }
  const de = document.scrollingElement
  const out = { viewport: innerHeight, docHeight: de.scrollHeight, overflow: de.scrollHeight - innerHeight }
  const ms = r('.main-scroll'), tb = r('.tab-bar'), hc = r('.header-capsule'), wc = r('#__wxcap')
  out.scrollTop = ms && Math.round(ms.top); out.scrollBottom = ms && Math.round(ms.bottom); out.tabTop = tb && Math.round(tb.top)
  out.scrollTabGap = ms && tb ? Math.round(tb.top - ms.bottom) : null
  out.capsuleOverlap = hc && wc ? !(hc.right <= wc.left || hc.bottom <= wc.top || hc.top >= wc.bottom) : null
  const sc = document.querySelector('.main-scroll'); out.scrollable = sc ? sc.scrollHeight > sc.clientHeight : null
  const pre = document.createElement('pre'); pre.id = '__m'; pre.style.display = 'none'; pre.textContent = JSON.stringify(out); document.body.appendChild(pre)
})()`

function tabBarHtml(px, extra = {}) {
  const js = read(join(MP, 'custom-tab-bar/index.js'))
  const lit = js.slice(js.indexOf('list: [') + 6, js.indexOf('\n    ]', js.indexOf('list: [')) + 6)
  const list = Function(`return ${lit}`)().map((it) => ({
    ...it, iconPath: `file://${join(MP, it.iconPath)}`, selectedIconPath: `file://${join(MP, it.selectedIconPath)}`
  }))
  const wxml = read(join(MP, 'custom-tab-bar/index.wxml'))
  const html = renderWxml(wxml, { list, selected: 0, hidden: false, color: '#8A857C', selectedColor: '#C4A76C', showCartBadge: false, skin: '', skinHue: '', ...extra }, { lenient: true })
  return { html, css: px(loadWxss(join(MP, 'custom-tab-bar/index.wxss'))) }
}

async function shootDevices() {
  const page = PAGES.home
  const wxml = unwrapGate(read(join(MP, page.wxml)).replace(/<wxs[^>]*\/>/g, '').replace(/<wxs\b[^>]*>[\s\S]*?<\/wxs>/g, ''))
  const summary = []
  for (const d of DEVICES) {
    const k = d.w / 750
    const navTop = d.top + 4
    const px = (t) => t.replace(/(-?\d*\.?\d+)rpx/g, (_, n) => `${+(n * k).toFixed(3)}px`)
      .replace(/(?:env|constant)\(safe-area-inset-bottom\)/g, `${d.bottom}px`).replace(/(?:env|constant)\(safe-area-inset-top\)/g, `${d.top}px`)
    // PREVIEW_SKIN=christmas：真机尺寸下量节日皮肤占掉多少首屏
    const skinId = process.env.PREVIEW_SKIN || ''
    const skinData = skinId ? skinDecoData({ id: skinId, label: '', term: '', tone: '' }) : {}
    const body = renderWxml(wxml, { latin: { display: (s) => s || '' }, ...homeData({ navTop, ...skinData }) }, { lenient: true })
    const tab = tabBarHtml(px)
    const css = px(loadWxss(join(MP, 'app.wxss')) + '\n' + loadWxss(join(MP, page.wxss)) + (skinId ? '\n' + loadWxss(join(MP, SKIN_DECO + '.wxss')).replace(/animation[^;]*;/g, '') : ''))
    const base = (script) => `<!doctype html><html><head><meta charset="utf-8"><style>
html, body { margin: 0; padding: 0; width: ${d.w}px; background: #1a1814; color: #fff; font-family: -apple-system, "PingFang SC", sans-serif; }
img { object-fit: cover; } img:not([src]), img[src=""] { visibility: hidden; }
</style><style>${css.replace(/(^|[\s,}>+~(])page(?=\s*\{)/g, '$1body')}</style><style>${tab.css}</style><style>
.main-scroll { overflow-y: auto; } .main-scroll::-webkit-scrollbar { display: none; }
.floating, .floating-shadow, .slide-up-anim, .blink, .mg-cal-img { animation: none !important; }
#__wxbar { position: fixed; top: 0; left: 0; right: 0; height: ${d.top}px; z-index: 10001; font: 600 14px -apple-system; display: flex; align-items: center; padding-left: 24px; }
#__wxcap { position: fixed; right: 7px; top: ${navTop}px; width: 87px; height: 32px; border-radius: 16px; border: 1px solid rgba(255,255,255,.25); background: rgba(0,0,0,.3); z-index: 10001; box-sizing: border-box; }
#__home { position: fixed; left: 50%; bottom: 8px; width: 134px; height: 5px; margin-left: -67px; border-radius: 3px; background: #fff; z-index: 10002; display: ${d.bottom ? 'block' : 'none'}; }
</style></head><body>${body.replace(/src="\/(?!\/)/g, `src="file://${MP}/`)}${tab.html}<div id="__wxbar">9:41</div><div id="__wxcap"></div><div id="__home"></div><script>${script}</script></body></html>`
    const htmlPath = join(tmpdir(), `a-flow-dev-${d.name}-${process.pid}.html`)
    writeFileSync(htmlPath, base(DEVICE_JS))
    const flags = ['--headless=new', '--disable-gpu', '--no-sandbox', '--no-first-run', '--no-default-browser-check', '--allow-file-access-from-files', '--hide-scrollbars', '--force-device-scale-factor=1', '--virtual-time-budget=3000', `--window-size=${d.w},${d.h}`]
    const p1 = mkdtempSync(join(tmpdir(), 'a-flow-preview-'))
    const r = spawnSync(chrome, [...flags, `--user-data-dir=${p1}`, '--dump-dom', `file://${htmlPath}`], { encoding: 'utf8', maxBuffer: 1 << 27, timeout: 120000 })
    try { rmSync(p1, { recursive: true, force: true }) } catch { /* ignore */ }
    const m = /<pre id="__m"[^>]*>([\s\S]*?)<\/pre>/.exec(r.stdout || '')
    const res = m ? JSON.parse(m[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&')) : { error: 'no measure' }
    summary.push({ device: d.label, size: `${d.w}×${d.h}`, safeTop: d.top, safeBottom: d.bottom, navTop, ...res })
    const out = join(outDir, `home-${d.name}${skinId ? '-' + skinId : ''}.png`)
    if (existsSync(out)) rmSync(out)
    const p2 = mkdtempSync(join(tmpdir(), 'a-flow-preview-'))
    writeFileSync(htmlPath, base(''))
    const child = spawn(chrome, [...flags, `--user-data-dir=${p2}`, `--screenshot=${out}`, `file://${htmlPath}`], { stdio: 'ignore' })
    const deadline = Date.now() + 120000
    let last = -1
    while (Date.now() < deadline) {
      const size = existsSync(out) ? statSync(out).size : 0
      if (size > 1000 && size === last) break
      last = size
      await new Promise((ok) => setTimeout(ok, 400))
    }
    try { child.kill('SIGKILL') } catch { /* ignore */ }
    try { rmSync(p2, { recursive: true, force: true }) } catch { /* ignore */ }
    try { rmSync(htmlPath, { force: true }) } catch { /* ignore */ }
    console.log(`✓ ${d.label} 文档超出视口 ${res.overflow}px · 滚动区底→底栏顶 ${res.scrollTabGap}px · 胶囊相交 ${res.capsuleOverlap} → ${out}`)
  }
  writeFileSync(join(outDir, 'home-devices.json'), JSON.stringify(summary, null, 1))
}

if (argv.includes('--devices')) await shootDevices()
else for (const s of scenes) if (!only || only.split(',').includes(s.name)) await shoot(s)
