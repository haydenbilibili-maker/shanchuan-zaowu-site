/* 仅离线。用真实日历、图鉴数据和页面方法，代替微信存储、导航和云调用。 */
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const root = path.resolve(__dirname, '..')
const read = file => fs.readFileSync(path.join(root, file), 'utf8')
const calendar = 'subpackages/content/calendar/'
const journal = calendar + 'journal/index'
const care = 'subpackages/extra/user/care-log/index'
const visit = 'subpackages/content/visit/index'
const tick = () => new Promise(resolve => setImmediate(resolve))
const tap = dataset => ({ currentTarget: { dataset } })

function sandbox(overrides = {}) {
  const memory = new Map()
  const app = { globalData: { openid: 'first' } }
  const flags = { showNatureCalendar: true, showAtlas: true, showStore: true }
  const events = []
  const pages = []
  const calls = []
  const routes = []
  let now = Date.parse('2026-12-21T00:00:00Z')
  let scan
  class Clock extends Date {
    constructor(...args) { super(...(args.length ? args : [now])) }
    static now() { return now }
  }
  const wx = {
    hideShareMenu() {}, setNavigationBarTitle() {}, pageScrollTo() {},
    navigateTo: o => routes.push(o.url), redirectTo: o => routes.push(o.url),
    navigateBack: o => { if (o && o.success) o.success() },
    scanCode: o => { scan = o },
    getStorageSync: k => structuredClone(memory.get(k)),
    setStorageSync: (k, v) => memory.set(k, structuredClone(v)),
    cloud: { callFunction: async arg => { calls.push(arg); return { result: await respond(arg) } } }
  }
  const mocks = {
    contentDisplayFlags: { fetchContentDisplayFlags: async () => ({ flags }) },
    singlePageMode: { blockIfSinglePage: () => false },
    trackBehavior: { trackBehavior: (...args) => events.push(args) },
    brandShareCard: {}, calendarCard: {}, ...overrides,
    storeHelper: { findStore: id => stores.find(s => s.storeId === id) || stores[0] }
  }
  function load(file) {
    const mod = { exports: {} }
    let page
    const context = { module: mod, exports: mod.exports, wx, console, Date: Clock,
      getApp: () => app, getCurrentPages: () => pages, Page: p => { page = p },
      setTimeout() {}, clearTimeout() {},
      require: id => mocks[path.basename(id)] || load(path.join(path.dirname(file), id + '.js')) }
    vm.runInNewContext(read(file), context, { filename: file })
    if (!page) return mod.exports
    return Object.assign(page, { setData: patch => Object.assign(page.data, patch) })
  }
  const stores = load('utils/storeDefaults.js').DEFAULT_STORES
  const atlas = load('cloudfunctions/manageAtlas/catalog.js')
  const guide = load('cloudfunctions/getCareSpecimens/defaults.js')
  const items = ['INSECTA', 'MARINE'].map((category, i) => ({
    category, categoryLabel: guide.getCategoryMeta(category).label, title: ['大蓝闪蝶', '鹦鹉螺'][i],
    orderId: 'test&order', productId: 'p' + i, key: 'test&order_' + i,
    careSummary: guide.getCareSummary(guide.getGuideByCategory(category), '')
  }))
  let first = true
  function respond({ name, data }) {
    if (name === 'getCareSpecimens') return { success: true, data: items }
    if (name !== 'manageAtlas') throw Error('unknown call')
    if (data.action === 'spotsMeta') return { success: true, data: { spots: atlas.ATLAS_SPOTS } }
    const spot = atlas.getSpotById(atlas.parseSpotCode(data.code))
    return { success: true, first, already: !first,
      species: atlas.publicSpecies(atlas.getSpeciesById(spot.speciesId), true) }
  }
  return { memory, app, flags, pages, events, calls, routes, load, wx, items,
    advance: () => { now += 86400000 }, scan: () => scan, repeat: () => { first = false } }
}

async function run() {
  const { memory, app, flags, pages, events, calls, routes, load, wx, advance, scan, repeat } = sandbox()
  const privacy = '私人观察不传输'
  const cal = load(calendar + 'index/index.js')
  cal.loadRelated = cal.prepareShareImage = cal.loadTermGift = () => {}
  cal.onLoad({})
  await tick()
  assert.equal(cal.data.preview, true)
  cal.showDate('2027-01-07')
  cal.toggleBookmark()
  assert.ok(cal.data.bookmarked)
  cal.onToday()
  assert.equal(cal.data.resume, '2027-01-07')
  cal.resumeReading()
  assert.equal(cal.data.day.date, '2027-01-07')
  memory.set('calendar_notes_2027', { '0107': privacy, '0109': '旧笔记' })
  const book = load(journal + '.js')
  book.onLoad()
  await book.onShow()
  assert.equal(book.data.total, 2)
  assert.equal(book.data.notes, 2)
  assert.equal(book.data.saved, 1)
  assert.equal(book.data.pick.category, cal.data.day.category)
  assert.ok(!book.data.rows.some(r => r.date === book.data.pick.date))
  assert.ok(book.data.pick.plate.startsWith('data:image/svg+xml'))
  book.search({ detail: { value: '私人' } })
  assert.equal(book.data.count, 1)
  book.reset()
  book.selectMode(tap({ mode: 'saved' }))
  assert.equal(book.data.count, 1)
  book.ask()
  assert.equal(routes.length, 0)
  flags.museumGuideOpen = true
  await book.onShow()
  book.ask()
  assert.match(decodeURIComponent(routes[0]), /from=notes&q=.*区别/)
  assert.doesNotMatch(routes[0], /auto=/)
  assert.equal(calls.length, 0)
  pages.push(book)
  book.openDate(tap({ date: '2027-01-09' }))
  assert.match(routes.at(-1), /calendar\/index\/index\?date=2027-01-09$/)
  pages.pop()
  pages.push(cal, book)
  book.openDate(tap({ date: '2027-01-09' }))
  assert.equal(cal.data.day.date, '2027-01-09')
  assert.ok(events.some(e => e[0] === 'calendar_action' && e[3].preview))
  assert.ok(!decodeURIComponent(JSON.stringify([routes, events])).includes(privacy))
  cal.showDate('2027-01-07')
  const write = wx.setStorageSync
  wx.setStorageSync = () => { throw Error('full') }
  cal.toggleBookmark()
  assert.ok(cal.data.bookmarked && cal.data.journalError)
  wx.setStorageSync = write
  cal.toggleBookmark()
  assert.equal(cal.data.bookmarked, false)
  assert.equal(memory.get('calendar_notes_2027')['0107'], privacy)
  const days = load(calendar + 'data/calendar2027.js').DAYS
  memory.set('calendar_notes_2027', Object.fromEntries(days.map(d => [d.d, d.n])))
  book.reset()
  await book.onShow()
  assert.equal(book.data.pick, null)
  assert.equal(book.data.rows.length, 12)
  book.more()
  assert.equal(book.data.rows.length, 24)
  flags.showNatureCalendar = false
  await book.onShow()
  assert.equal(book.data.ready, false)
  flags.showNatureCalendar = true
  console.log('✓ 预览、续读、收藏与旧笔记合并、搜索筛选、满年分页、存储失败、开关、预填隐私与返回日签')

  const log = load(care + '.js')
  log.onLoad()
  await log.onShow()
  assert.equal(log.data.total, 2)
  const item = tap({ index: 0 })
  log.check(item)
  const yesterday = log.data.rows[0].last
  assert.equal(log.data.checked, 1)
  log.filter()
  assert.equal(log.data.rows[0].index, 1)
  log.filter()
  advance()
  log.check(item)
  assert.ok(log.data.warning)
  log.check(item)
  log.check(item)
  assert.equal(log.data.rows[0].last, yesterday)
  log.open(item)
  assert.match(routes.at(-1), /orderId=test%26order&category=INSECTA&productId=p0$/)
  log.open(tap({ index: 1, support: true }))
  assert.match(routes.at(-1), /support\/index\?topic=specimen_care&orderId=test%26order$/)
  app.globalData.openid = 'other'
  await log.onShow()
  assert.equal(log.data.rows[0].last, '')
  wx.setStorageSync = () => { throw Error('full') }
  log.check(item)
  assert.ok(log.data.warning && !log.data.checked)
  wx.setStorageSync = write
  app.globalData.openid = ''
  const before = calls.length
  await log.onShow()
  assert.ok(log.data.error && !log.data.rows.length)
  assert.equal(calls.length, before)
  app.globalData.openid = 'first'
  const invoke = wx.cloud.callFunction
  const pending = log.onShow()
  log.onHide()
  await pending
  assert.equal(log.data.rows.length, 0)
  console.log('✓ 签收列表、跨日确认、撤销、筛选、按账号隔离、写入失败、过期响应、指南与售后参数')

  pages.splice(0, pages.length, { route: 'subpackages/business/store/index',
    data: { store: { storeId: 'store_shanhaizaowu', name: '模拟门店' } } }, {})
  const trail = load(visit + '.js')
  trail.onLoad({ storeId: 'store_shanhaizaowu' })
  await tick()
  assert.equal(trail.data.storeName, '模拟门店')
  assert.equal(trail.data.clues.length, 4)
  assert.ok(!JSON.stringify(trail.data).includes('speciesId'))
  const n = calls.length
  trail.scan()
  assert.equal(scan().onlyFromCamera, true)
  scan().fail({ errMsg: 'cancel' })
  assert.equal(trail.data.busy, false)
  for (const result of ['ATLAS:s4', 'ATLAS:s10', 'https://example.org/?spot=s1', '垃圾']) {
    trail.scan()
    await scan().success({ result })
    assert.ok(trail.data.message)
  }
  assert.equal(calls.length, n)
  trail.scan()
  await scan().success({ result: 'ATLAS:s1' })
  assert.equal(trail.data.result.id, '001')
  assert.ok(trail.data.result.first && trail.data.result.date)
  repeat()
  trail.scan()
  await scan().success({ path: 'subpackages/feature/collection/index?scene=spot%3Ds1' })
  assert.equal(trail.data.result.first, false)
  assert.equal(calls.length, n + 2)
  assert.equal(calls.at(-1).data.method, 'discover')
  wx.cloud.callFunction = async () => { throw Error('offline') }
  trail.scan()
  await scan().success({ result: 'ATLAS:s2' })
  assert.ok(trail.data.message && !trail.data.busy)
  wx.cloud.callFunction = invoke
  const closed = load(visit + '.js')
  flags.showAtlas = false
  closed.onLoad({ storeId: 'store_xingchen' })
  await tick()
  assert.ok(closed.data.error)
  assert.equal(calls.length, n + 2)
  console.log('✓ 当前门店线索、相机取消、异店与外链拒绝、真实图鉴对照、首次与重复、断网、入口关闭')
}

if (require.main === module) run().catch(err => { console.error(err); process.exitCode = 1 })
module.exports = { sandbox, journal, care, visit }
