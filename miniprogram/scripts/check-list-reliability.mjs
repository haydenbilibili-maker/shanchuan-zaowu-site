#!/usr/bin/env node
/**
 * 列表可靠性守卫（2026-12-26）：真跑页面 JS（模拟云端，回包先后由测试控制）。
 *
 *  L1 文章：连点分类，慢回来的旧分类不盖当前分类；翻页失败不跳页、可重试；下拉刷新不清空旧内容；没提交的搜索词不参与翻页
 *  L2 影像：加载途中换分类不留空白页；一页里没有所选类型时接着往后翻，直到凑够或到底
 *  L3 收藏：超过 20 件全部取到；读取失败不说成「还没有收藏」；移除一件就地收走，不整页重读
 *  L4 小程序端直读数据库不写 limit(>20)（客户端单次最多回 20 条，写大也没用）；要更多走 utils/pagedGet；按时间等排序的整列读取不写 limit 也算（隐含 20 条）
 *  L5 伴宠工单 / 定制订单 / 采集日志 / 养护藏品 / 图鉴：首次失败给重试；看过内容后再失败，旧内容留着；返回刷新不闪骨架
 *     预约记录 / 客服选单 / 首页品类 / 定制选品：失败分支排在空状态之前
 *  L6 提示后延时离开走 utils/util 的 leaveLater（到点时顾客已离开就不再退一步）；存量登记只减不增
 *  L7 购物车：刷新保留勾选、旧分类晚到不盖、连点件数只存最后一次、刷新失败留清单；礼簿 / 送礼选品：连点只认最后一次，翻页失败不跳页
 * --selftest：内存注入，不写盘
 */
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const MP = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const rd = (p) => readFileSync(join(MP, p), 'utf8')
const SRC = {
  paged: rd('utils/pagedGet.js'), articles: rd('subpackages/feature/articles/index.js'),
  videos: rd('subpackages/content/videos/index.js'), wish: rd('subpackages/extra/user/wishlist/index.js'), limits: {},
  pets: rd('subpackages/feature/custom/pet/list/index.js'), orders: rd('subpackages/feature/custom/orders/index.js'), log: rd('subpackages/feature/collection/log/index.js'),
  cart: rd('pages/cart/index.js'), gifts: rd('subpackages/feature/gift/my-gifts/index.js'), hub: rd('subpackages/feature/gift/hub/index.js'),
  care: rd('subpackages/feature/care/my/index.js'), careUtil: rd('subpackages/feature/utils/careSpecimens.js'), atlas: rd('subpackages/feature/collection/index.js'), util: rd('utils/util.js'),
  views: Object.fromEntries(['subpackages/business/booking', 'subpackages/extra/user/support', 'pages/index', 'subpackages/feature/custom', 'subpackages/feature/custom/pet/list', 'subpackages/feature/custom/orders', 'subpackages/feature/collection/log', 'subpackages/feature/care'].map((d) => [d, rd(d + '/index.wxml')]))
}
/** 每页 [失败标记, 空状态标记]：失败分支必须写在空状态前面，且能点着重试 */
const FAIL_FIRST = {
  'subpackages/business/booking': [['bookingsError', 'upcomingBookings.length === 0'], ['bookingsError', 'historyBookings.length === 0']],
  'subpackages/extra/user/support': [['orderPickerError', '!orderOptions.length']],
  'pages/index': [['orbError', 'orbProducts.length === 0']],
  'subpackages/feature/custom': [['productsError', 'products.length === 0']],
  'subpackages/feature/custom/pet/list': [['loadError', '暂无伴宠工单']],
  'subpackages/feature/custom/orders': [['loadError', '还没有定制记录']],
  'subpackages/feature/collection/log': [['recordsError', 'recordsEmpty'], ['logsError', 'logsEmpty']],
  'subpackages/feature/care': [['specimensError', '还没有已签收的藏品']]
}
/** 仍直接用 setTimeout 离开的页：都是员工端入口守卫与 app 级跳转（没有当前页可比）。只减不增 */
const LEAVE_BASELINE = {
  'app.js': 1,
  'subpackages/ai/utils/staffGate.js': 1,
  'subpackages/extra/live/studio/index.js': 1,
  'subpackages/extra/shipment-edit/index.js': 1,
  'subpackages/extra/utils/staffAuth.js': 6,
  'utils/managerAuth.js': 2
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
const ANY = { trackBehavior() {}, leaveLater() {} }
function loadCare(S, wx) {
  const m = { exports: {} }
  new Function('module', 'wx', 'require', 'console', S.careUtil)(m, wx, () => ({ ensureOpenId: async () => 'me', getUserOpenId: async () => 'me' }), { warn() {} })
  return m.exports
}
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
    cloud: { database: () => ({ command: { exists: () => 1, neq: () => 1, in: (x) => x }, collection: coll }), callFunction: ({ name, data }) => cloud(name, data) },
    showToast: (o) => log.toast.push(o.title), showLoading() {}, hideLoading() {}, stopPullDownRefresh() {}, getStorageSync: () => ''
  }
  const req = (p) => {
    if (/pagedGet/.test(p)) return loadPaged(S)
    if (/cartHelper|orderScope/.test(p)) return { ensureOpenId: async () => 'me' }
    if (/careSpecimens/.test(p)) return loadCare(S, wx)
    if (/utils\/atlas'?$/.test(p)) return { callAtlas: (action, d) => cloud('manageAtlas', { action, ...d }).then((r) => r.result), formatLogTime: String, methodLabel: String, withMarks: (c) => c, enrichCardSpots: (c) => c, localCatalogPack: () => ({ cards: [{ no: '1' }, { no: '2' }], stats: {} }), formatRecentLogs: () => [], emptyUnlockSheet: () => ({}), parseEnterSpot: () => '', ...ANY }
    if (/petMemorialHelper/.test(p)) return { mapOrderListItem: (x) => x }
    if (/speciesCategory/.test(p)) return { inferCollectionCategory: () => '', ATLAS_TAB_LIST: [] }
    if (/atlasPlates|atlasPager/.test(p)) return { plateOf: () => '', ghostOf: () => '', rememberOrder() {}, rememberAll() {} }
    return { ...ANY, getWindowInfo: () => ({}), cdnPath: (x) => x, navigateToProductDetail() {}, pageShareAppMessage() {}, pageShareTimeline() {} }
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

/** 首次失败 → 给重试；成功一次后再失败 → 旧内容留着、不整页变骨架 */
async function checkKeep(S, need) {
  const many = (o) => Array.from({ length: 3 }, (_, i) => ({ _id: `x${i}`, ...o }))
  const T = [
    ['pets', '伴宠工单', 'loadOrders', (d) => d.orders.length, (d) => d.loadError, () => ({ success: true, list: many({}) })],
    ['orders', '定制订单', 'loadAll', (d) => d.drafts.length, (d) => d.loadError, () => ({ success: true, list: many({}) })],
    ['log', '采集日志', 'loadAll', (d) => d.records.length * d.logs.length, (d) => d.recordsError && d.logsError, (n) => (n === 'manageAtlas' ? { success: true, data: { logs: many({}) } } : { success: true, data: many({}) })],
    ['care', '我的藏品', 'loadList', (d) => d.specimens.length, (d) => d.loadError, () => ({ success: true, data: many({}) })],
    ['atlas', '图鉴', 'loadCatalog', (d) => d.cards.filter((c) => c.unlocked).length, null, () => ({ success: true, data: { cards: many({ unlocked: true, no: '1' }), stats: {} } })]
  ]
  for (const [key, name, fn, count, failed, ok] of T) {
    for (const how of ['net', 'refused']) {
      let down = true
      const { pg } = page(S, key, {
        rows: () => (down ? [] : many({})), fail: () => down,
        cloud: async (n) => { if (!down) return { result: ok(n) }; if (how === 'net') throw new Error('net'); return { result: { success: false, msg: 'x', list: [], data: [] } } }
      })
      await pg[fn](); await settle()
      if (failed) need(failed(pg.data) && !pg.data.loading, `L5 ${name}：没取到却没有给重试（${how}）`)
      down = false; await pg[fn](); await settle()
      need(count(pg.data) >= 3 && !(failed && failed(pg.data)), `L5 ${name}：重试成功后内容没出来`)
      const n = count(pg.data)
      let flashed = false
      const set = pg.setData
      pg.setData = function (o, cb) { if (o.loading === true) flashed = true; return set.call(this, o, cb) }
      down = true; await pg[fn](); await settle()
      need(count(pg.data) === n && !(failed && failed(pg.data)), `L5 ${name}：刷新失败把已有内容弄丢了（${how}）`)
      need(!flashed, `L5 ${name}：已有内容时刷新仍整页闪骨架`)
    }
  }
  for (const [d, pairs] of Object.entries(FAIL_FIRST)) {
    for (const [err, empty] of pairs) {
      const a = S.views[d].search(new RegExp(`wx:(?:el)?if="\\{\\{${err}\\b`))
      const near = S.views[d].indexOf(empty, a < 0 ? 0 : a)
      const tag = S.views[d].slice(a, near)
      need(a >= 0 && near > a && /(?:bind:action|bindtap|catchtap)="/.test(tag), `L5 ${d}：${err} 没有排在空状态之前，或不能点着重试`)
    }
  }
}

const LEAVE_RE = /setTimeout\((?:async )?\(\) => (?:\{\s*)?wx\.(?:navigateBack|redirectTo|navigateTo)\(/g
async function checkLeave(S, need) {
  let went = 0
  let stack = [{ route: 'home' }, { route: 'form' }]
  const m = { exports: {} }
  new Function('module', 'exports', 'require', 'getCurrentPages', 'wx', S.util)(m, m.exports, () => ({}), () => stack, {})
  const me = { route: 'form' }
  const run = async () => { went = 0; m.exports.leaveLater(me, () => { went += 1 }, 0); await nap(); await nap() }
  await run(); need(went === 1, 'L6 还在当前页时没有离开')
  stack = [{ route: 'home' }]; await run(); need(went === 0, 'L6 顾客已经自己返回，仍多退了一页')
  for (const [f, src] of Object.entries(S.limits)) {
    const n = (src.match(LEAVE_RE) || []).length
    const base = LEAVE_BASELINE[f] || 0
    need(n <= base, `L6 ${f} 有 ${n} 处直接用 setTimeout 离开（登记 ${base}），改用 utils/util 的 leaveLater`)
    need(n >= base, `L6 ${f} 已少于登记的 ${base} 处，请把登记改成 ${n}`)
  }
}

/** 后定义的回包先放行，检查旧回包有没有盖上来 */
function gated() { const held = []; const f = () => (f.on ? new Promise((r) => held.push(r)) : Promise.resolve()); f.held = held; f.on = false; return f }
async function checkCommerce(S, need) {
  // 购物车
  const saved = []
  let down = false
  const gate = gated()
  const items = (k) => ['a', 'b'].map((x) => ({ _id: `${k}-${x}`, productId: x, count: 1, stock: 99, price: 10 }))
  const cart = grab(S.cart, {
    callFunction: async ({ name, data }) => {
      if (data.action === 'updateCart') { saved.push([data.id, data.count]); return { result: { success: true } } }
      if (name !== 'getCartList') return { result: {} }
      await gate()
      if (down) throw new Error('net')
      return { result: { success: true, data: items(data.folder) } }
    }
  })
  cart._loadCollectionClient = async () => { throw new Error('net') }
  const pick = (id) => cart.data.cartList.find((i) => i.id === id)
  const home = cart.data.currentFolder
  await cart.loadCollection()
  need(cart.data.cartList.length === 2, 'L7 购物车没读出来')
  cart.data.cartList[1].selected = true
  await cart.loadCollection()
  need(pick(`${home}-b`) && pick(`${home}-b`).selected && !pick(`${home}-a`).selected, 'L7 购物车刷新后勾选丢了')
  for (let i = 0; i < 4; i++) cart.changeCount(tap({ index: 0, type: 'add' }))
  await cart._flushCounts()
  need(saved.length === 1 && saved[0].join() === `${home}-a,5`, 'L7 连点件数没有只存最后一次：' + JSON.stringify(saved))
  down = true; await cart.loadCollection(); down = false
  need(cart.data.cartList.length === 2 && !cart.data.loadError, 'L7 购物车刷新失败把清单弄丢了')
  gate.on = true
  const first = cart.loadCollection(); await settle()
  cart.data.currentFolder = 'fav'
  const second = cart.loadCollection(); await settle()
  gate.held[1](); await second; const now = JSON.stringify(cart.data.cartList.map((i) => i.id)); gate.held[0](); await first
  need(JSON.stringify(cart.data.cartList.map((i) => i.id)) === now, 'L7 购物车旧分类晚到，盖住了新的')

  // 礼簿
  const g = gated()
  const gifts = grab(S.gifts, { callFunction: async ({ data }) => { await g(); if (down) throw new Error('net'); return { result: { success: true, hasMore: true, list: [{ id: `${data.segment}-${data.page}`, productImage: '' }] } } } })
  gifts.data.allowed = true
  gifts.data.activeSegment = 'x'; await gifts.loadList(true); await gifts.loadList(false)
  down = true; await gifts.loadList(true, { soft: true }); await gifts.loadList(false); down = false
  await gifts.loadList(false)
  need(gifts.data.list.map((i) => i.id).join() === 'x-1,x-2,x-3', 'L7 礼簿翻页失败后跳页或重复')
  g.on = true
  const p1 = gifts.loadList(true); gifts.data.activeSegment = 'y'; const p2 = gifts.loadList(true)
  g.held[1](); await p2; g.held[0](); await p1
  need(gifts.data.list[0].id === 'y-1', 'L7 礼簿旧段位晚到，盖住了新段位')

  // 送礼选品
  const h = gated(); h.on = true
  const hub = grab(S.hub, { callFunction: async ({ data }) => { await h(); return { result: { success: true, data: [{ _id: data.scene, price: 1 }] } } } })
  hub.data.activeScene = 's1'; const a = hub.loadSceneProducts(true)
  hub.data.activeScene = 's2'; const b = hub.loadSceneProducts(true)
  h.held[1](); await b; h.held[0](); await a
  need(hub.data.products[0]._id === 's2', 'L7 选品旧场景晚到，盖住了新场景')
}
/** 只为真跑单个方法：依赖一律给空实现，页面数据按原样 */
function grab(src, cloud) {
  const nil = new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => '' : k === 'then' ? undefined : nil), apply: () => undefined })
  const mods = { withAppModal: (d) => d, batchTempFileURLs: async () => ({}), decorateFlowItem: (x) => x, isProtectedProduct: () => false, sensitiveEnabledOf: () => false }
  const lib = new Proxy({}, { get: (t, k) => {
    return k in mods ? mods[k] : nil
  } })
  const wx = new Proxy({ cloud: { ...cloud, database: () => nil }, getStorageSync: () => '' }, { get: (t, k) => (k in t ? t[k] : () => undefined) })
  let def
  new Function('Page', 'wx', 'require', 'getApp', 'console', src)((d) => { def = d }, wx, () => lib, () => ({ globalData: {} }), { error() {}, warn() {}, log() {} })
  const pg = Object.create(def)
  pg.data = JSON.parse(JSON.stringify(def.data))
  pg.setData = function (o, cb) {
    for (const [k, v] of Object.entries(o)) {
      const ks = k.replace(/\[(\d+)\]/g, '.$1').split('.')
      const last = ks.pop()
      ks.reduce((x, y) => x[y], this.data)[last] = v
    }
    if (cb) cb.call(this)
  }
  for (const k of ['calculateTotal', 'updateTabBarBadge', 'remeasureScroll', 'showAppToast', 'updateHeroSummary', 'loadCheckoutAddon']) pg[k] = async () => {}
  return pg
}

function limitsOf(src) {
  const code = src.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '')
  const big = [...code.matchAll(/\.limit\((\d+)\)\s*\.get\(\)/g)].filter((m) => +m[1] > 20).length
  // 首页横幅只有个位数，不算整列
  const bare = [...code.matchAll(/collection\('(\w+)'\)(?:(?!\.get\(|\.limit\(|collection\()[\s\S]){0,300}?\.orderBy\([^)]*\)\s*\.get\(\)/g)].filter((m) => m[1] !== 'banners').length
  return big + bare
}

async function check(S) {
  const e = []
  const need = (ok, m) => { if (!ok) e.push(m) }
  for (const f of [checkArticles, checkVideos, checkWish, checkKeep, checkLeave, checkCommerce]) { try { await f(S, need) } catch (x) { e.push(`${f.name} 中断：${x.message}`) } }
  for (const [f, src] of Object.entries(S.limits)) {
    const n = limitsOf(src)
    need(n === 0, `L4 ${f} 有 ${n} 处整列读取只拿得到 20 条，改用 utils/pagedGet`)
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
    ['整列读取不写 limit', { ...SRC, limits: { ...SRC.limits, 'pages/y.js': "db.collection('orders').where({ a: 1 }).orderBy('t', 'desc').get()" } }],
    ['伴宠失败说成空', rep('pets', 'loadError: !this.data.orders.length', 'orders: []')],
    ['伴宠把拒绝当空列表', rep('pets', 'if (!res.result || !res.result.success) throw', 'if (false) throw')],
    ['定制刷新失败清空', rep('orders', 'loadError: !had })', 'loadError: true, drafts: [] })')],
    ['日志失败说成空', rep('log', 'this.setData({ logsError: !this.data.logs.length })', 'this.setData({ logs: [], logsEmpty: true })')],
    ['日志返回闪骨架', rep('log', 'loading: !this.data.records.length && !this.data.logs.length', 'loading: true')],
    ['藏品吞掉失败', rep('careUtil', 'throw e', 'return []')],
    ['图鉴断网盖成未点亮', rep('atlas', 'if (!had) this.applyPack', 'this.applyPack')],
    ['图鉴返回闪骨架', rep('atlas', 'loading: !this.data.cards.length', 'loading: true')],
    ['预约失败分支没了', { ...SRC, views: { ...SRC.views, 'subpackages/business/booking': SRC.views['subpackages/business/booking'].replaceAll('bookingsError', 'nope') } }],
    ['离开后仍多退一页', rep('util', 'top.route !== page.route) return', 'false) return')],
    ['新写 setTimeout 返回', { ...SRC, limits: { ...SRC.limits, 'subpackages/x.js': 'setTimeout(() => wx.navigateBack(), 9)' } }],
    ['购物车丢勾选', rep('cart', 'selected: picked.has(id) &&', 'selected: false &&')],
    ['购物车旧分类盖住', rep('cart', "      if (seq !== this._cartSeq) return;\n      this._cartFolder", '      this._cartFolder')],
    ['件数逐次存', rep('cart', 'this._countTimer = setTimeout(() => this._flushCounts(), 400)', 'this._flushCounts()')],
    ['购物车失败清空', rep('cart', 'if (samePlace && this.data.cartList.length) {', 'if (false) {')],
    ['礼簿旧段位盖住', { ...SRC, gifts: SRC.gifts.replaceAll('if (seq !== this._listSeq) return', '') }],
    ['礼簿失败回到第 1 页', rep('gifts', "softRefreshing: true, loadingMore: false, errorMsg: ''", "softRefreshing: true, page: 1, errorMsg: ''")],
    ['选品旧场景盖住', rep('hub', 'if (seq !== this._sceneSeq) return', '')],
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
console.log(errs.length ? `列表可靠性：${errs.length} 处不符` : '✓ 列表可靠性：换分类不错乱、购物车勾选与件数不丢、失败可重试、超过 20 条取得全、失败不说成空、离开后不多退')
process.exit(errs.length ? 1 : 0)
