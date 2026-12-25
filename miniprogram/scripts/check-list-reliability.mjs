#!/usr/bin/env node
/**
 * 列表可靠性守卫（2026-12-26）：真跑页面 JS（模拟云端，回包先后由测试控制）。
 *
 *  L1 文章：连点分类，慢回来的旧分类不盖当前分类；翻页失败不跳页、可重试；下拉刷新不清空旧内容；没提交的搜索词不参与翻页
 *  L2 影像：加载途中换分类不留空白页；一页里没有所选类型时接着往后翻，直到凑够或到底
 *  L3 收藏：超过 20 件全部取到；读取失败不说成「还没有收藏」；移除一件就地收走，不整页重读
 *  L4 小程序端直读数据库不写 limit(>20)（客户端单次最多回 20 条，写大也没用）；要更多走分包 utils/pagedGet（两份副本逐字一致）。存量登记只减不增
 * --selftest：内存注入，不写盘
 */
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const MP = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const rd = (p) => readFileSync(join(MP, p), 'utf8')
const SRC = {
  paged: rd('subpackages/extra/utils/pagedGet.js'), pagedF: rd('subpackages/feature/utils/pagedGet.js'), articles: rd('subpackages/feature/articles/index.js'),
  videos: rd('subpackages/content/videos/index.js'), wish: rd('subpackages/extra/user/wishlist/index.js'), limits: {}
}
/** 存量：购物车 / 礼券兜底 / 积分商城 / 开票属稳定期，等产品负责人点名再改；其余为员工端。只减不增 */
const LIMIT_BASELINE = {
  'pages/cart/index.js': 2, 'utils/couponService.js': 1, 'utils/cartHelper.js': 1,
  'subpackages/business/components/WalletPanelPoints/index.js': 1, 'subpackages/business/store/index.js': 1,
  'subpackages/extra/user/invoice-request/index.js': 1
}
const STAFF = /^subpackages\/(?:manager|b2bdesk|extra\/staff)\//
;(function walk(d) {
  for (const f of readdirSync(d)) {
    const p = join(d, f)
    if (['node_modules', 'cloudfunctions', 'scripts', 'docs', 'miniprogram_npm'].includes(f)) continue
    if (statSync(p).isDirectory()) walk(p)
    else if (f.endsWith('.js') && !STAFF.test(relative(MP, p))) SRC.limits[relative(MP, p)] = readFileSync(p, 'utf8')
  }
})(MP)

const nap = () => new Promise((r) => setTimeout(r, 0))
const settle = async () => { for (let i = 0; i < 12; i++) await nap() }
function loadPaged(S) { const m = { exports: {} }; new Function('module', S.paged)(m); return m.exports }

/** 起一个页面；cloud(data) 处理云函数，rows(name, where) 给出集合全量，query 走真实的「单次最多 20 条」 */
function page(S, key, { cloud, rows, fail = () => false }) {
  const log = { toast: [], reads: 0 }
  const coll = (name) => {
    const q = { where: {}, skip: 0, limit: 20 }
    const api = {
      where: (w) => { q.where = w; return api }, orderBy: () => api, skip: (n) => { q.skip = n; return api }, limit: (n) => { q.limit = n; return api },
      get: async () => { log.reads += 1; const gate = rows.gate && rows.gate(name, q); if (gate) await gate; if (fail(name, q)) throw new Error('net'); return { data: rows(name, q.where).slice(q.skip, q.skip + Math.min(20, q.limit)) } }
    }
    return api
  }
  const wx = {
    cloud: { database: () => ({ command: { exists: () => 1, in: (x) => x }, collection: coll }), callFunction: ({ name, data }) => cloud(name, data) },
    showToast: (o) => log.toast.push(o.title), showLoading() {}, hideLoading() {}, stopPullDownRefresh() {}, getStorageSync: () => ''
  }
  const req = (p) => {
    if (/pagedGet/.test(p)) return loadPaged(S)
    if (/cartHelper/.test(p)) return { ensureOpenId: async () => 'me' }
    return { getWindowInfo: () => ({}), cdnPath: (x) => x, navigateToProductDetail() {}, pageShareAppMessage() {}, pageShareTimeline() {} }
  }
  let def
  new Function('Page', 'wx', 'require', 'getApp', 'console', S[key])((d) => { def = d }, wx, req, () => ({ globalData: {} }), { error() {}, warn() {}, log() {} })
  const pg = Object.create(def)
  pg.data = JSON.parse(JSON.stringify(def.data))
  pg.setData = function (o) { for (const [k, v] of Object.entries(o)) if (!/[[.]/.test(k)) this.data[k] = v }
  return { pg, log }
}
const tap = (d) => ({ currentTarget: { dataset: d } })

async function checkArticles(S, need) {
  const held = []
  let broken = false
  const asked = []
  const { pg } = page(S, 'articles', {
    rows: () => [],
    cloud: (name, d) => new Promise((ok, no) => {
      if (d.action !== 'get_list') return ok({ result: { success: true, data: [] } })
      asked.push(d)
      const go = () => (broken ? no(new Error('net')) : ok({ result: { success: true, data: Array.from({ length: 10 }, (_, i) => ({ _id: `${d.category || 'all'}-${d.page}-${i}` })), pagination: { total: 25 } } }))
      return held.on ? held.push(go) : go()
    })
  })
  pg.onLoad(); await settle()
  need(pg.data.articles.length === 10, 'L1 首屏没出来')
  held.on = true
  pg.switchCategory(tap({ category: 'art' })); pg.switchCategory(tap({ category: 'craft' }))
  held[1](); await settle(); held[0](); await settle()
  held.on = false
  need(/^craft-1/.test((pg.data.articles[0] || {})._id) && pg.data.articles.length === 10, 'L1 旧分类晚到，盖住了当前分类')
  broken = true; pg.onReachBottom(); await settle(); broken = false
  need(pg.data.loadError && pg.data.articles.length === 10, 'L1 翻页失败没有给出重试')
  pg.retryLoad(); await settle()
  need(pg.data.articles[10] && pg.data.articles[10]._id === 'craft-2-0', 'L1 失败重试跳过了一页')
  pg.onSearchInput({ detail: { value: '半' } }); pg.onReachBottom(); await settle()
  need(asked[asked.length - 1].keyword === '', 'L1 没提交的搜索词混进了翻页')
  held.on = true; held.length = 0
  pg.onPullDownRefresh()
  need(pg.data.articles.length > 0, 'L1 下拉刷新把旧内容清空了')
  held[0](); await settle()
  need(pg.data.articles.length === 10, 'L1 下拉刷新没有换成新的第一页')
}

async function checkVideos(S, need) {
  // 前 25 条都是「展示」，课程排在后面
  const all = Array.from({ length: 33 }, (_, i) => ({ _id: `v${i}`, title: i < 25 ? '展示' : '课程' }))
  let gate = null
  const rows = () => all
  rows.gate = () => gate
  let { pg } = page(S, 'videos', { rows, cloud: async () => ({}) })
  pg.onLoad({}); await settle()
  need(pg.data.videos.length === 10, 'L2 首屏没出来')
  pg.switchCategory(tap({ category: 'course' })); await settle()
  need(pg.data.videos.length >= 6 && pg.data.videos.every((v) => v.videoType === 'course'), 'L2 前几页没有所选类型，就说成暂无影像')
  let open
  gate = new Promise((r) => { open = r })
  ;({ pg } = page(S, 'videos', { rows, cloud: async () => ({}) }))
  pg.onLoad({}); pg.switchCategory(tap({ category: 'course' }))
  open(); gate = null; await settle()
  need(pg.data.videos.length > 0 && pg.data.videos.every((v) => v.videoType === 'course') && !pg.data.loading, 'L2 加载途中换分类，留下空白页或别的类型')
}

async function checkWish(S, need) {
  const fav = Array.from({ length: 47 }, (_, i) => ({ _id: `f${i}`, productId: `p${i}` }))
  const rows = (name, w) => (name === 'collections' && w.type === 'favorite' ? fav : [])
  let r = page(S, 'wish', { rows, cloud: async () => ({ result: { success: true } }) })
  r.pg.onLoad({}); r.pg.onShow(); await settle()
  need(r.pg.data.favoriteCount === 47 && r.pg.data.list.length === 47, `L3 收藏 47 件只显示 ${r.pg.data.favoriteCount} 件`)
  const before = r.log.reads
  await r.pg.removeItem(tap({ id: 'f3', pid: 'p3' })); await settle()
  need(r.pg.data.favoriteCount === 46 && !r.pg.data.list.some((x) => x._id === 'f3') && r.log.reads === before, 'L3 移除后应就地收走，不整页重读')
  r = page(S, 'wish', { rows, cloud: async () => ({}), fail: (n, q) => n === 'collections' && q.skip === 20 })
  r.pg.onLoad({}); r.pg.onShow(); await settle()
  need(r.pg.data.failed === 'error' && !r.pg.data.loading, 'L3 读取失败被说成「还没有收藏」')
}

function limitsOf(src) {
  return [...src.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '').matchAll(/\.limit\((\d+)\)\s*\.get\(\)/g)].filter((m) => +m[1] > 20).length
}

async function check(S) {
  const e = []
  const need = (ok, m) => { if (!ok) e.push(m) }
  for (const f of [checkArticles, checkVideos, checkWish]) { try { await f(S, need) } catch (x) { e.push(`${f.name} 中断：${x.message}`) } }
  need(S.paged === S.pagedF, 'L4 两份 pagedGet 不一致')
  for (const [f, src] of Object.entries(S.limits)) {
    const n = limitsOf(src)
    const base = LIMIT_BASELINE[f] || 0
    need(n <= base, `L4 ${f} 有 ${n} 处 limit(>20)（登记 ${base}）：客户端单次最多回 20 条，改用分包 utils/pagedGet`)
    need(n >= base, `L4 ${f} 已少于登记的 ${base} 处，请把登记改成 ${n}`)
  }
  return e
}

if (process.argv.includes('--selftest')) {
  const rep = (k, a, b) => { if (!SRC[k].includes(a)) throw new Error('注入锚点失效：' + a); return { ...SRC, [k]: SRC[k].replace(a, b) } }
  const cases = [
    ['文章旧回包盖住新分类', rep('articles', 'if (seq !== this._seq) return', '')],
    ['文章失败跳页', rep('articles', 'const page = reset ? 1 : this.data.page + 1', 'const page = reset ? 1 : (this.data.page += 1)')],
    ['文章刷新清空', rep('articles', '    // 旧内容留着，新的到了再换', '    this.setData({ articles: [] })')],
    ['半截搜索词', rep('articles', "this._keyword || ''", 'this.data.keyword')],
    ['影像不往后翻', rep('videos', '!noMore && picked.length < ENOUGH', 'page === (refresh ? 1 : this.data.page)')],
    ['影像加载中换分类被忽略', rep('videos', 'if (!refresh && this.data.loading) return', 'if (this.data.loading) return')],
    ['收藏只取一页', rep('paged', 'if (rows.length < size) break', 'break')],
    ['收藏失败说成空', rep('wish', "failed: 'error'", "failed: ''")],
    ['移除后整页重读', rep('wish', 'this.dropItem(type, id);', 'this.loadLists();')],
    ['副本漂移', { ...SRC, pagedF: SRC.pagedF + ' ' }],
    ['新写 limit(100)', { ...SRC, limits: { ...SRC.limits, 'pages/x.js': "db.collection('a').limit(100).get()" } }]
  ]
  let miss = (await check(SRC)).length ? 1 : 0
  if (miss) console.error('✗ 原样应通过')
  for (const [n, s] of cases) { const g = await check(s); if (g.length) console.log(`✓ ${n} → ${g[0]}`); else { miss += 1; console.error('✗ 没抓到：' + n) } }
  console.log(miss ? `自检失败 ${miss} 项` : `自检通过：${cases.length} 个注入全部抓到`)
  process.exit(miss ? 1 : 0)
}
const errs = await check(SRC)
errs.forEach((x) => console.error('✗ ' + x))
console.log(errs.length ? `列表可靠性：${errs.length} 处不符` : '✓ 列表可靠性：换分类不错乱、失败可重试、超过 20 条取得全')
process.exit(errs.length ? 1 : 0)
