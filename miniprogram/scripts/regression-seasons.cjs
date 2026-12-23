/* 只用本机脚本和模拟数据。禁止访问线上用户、扫码、发送消息或保存到相册。 */
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { sandbox, visit, care } = require('./regression-roadmap.cjs')
const { tap } = require('./regression-archive.cjs')
const seasons = 'subpackages/content/seasons/index'
const tick = () => new Promise(resolve => setImmediate(resolve))

function paper(env, page) {
  // 记录真实画笔调用，便于检查传给画布的文字和离线重绘。
  const steps = []
  const ctx = new Proxy({}, {
    set(_, name, value) { steps.push(['set', name, value]); return true },
    get(_, name) { return (...args) => steps.push(['call', name, ...args]) }
  })
  const canvas = { getContext: () => ctx }
  page.createSelectorQuery = () => ({
    select() { return this }, fields() { return this }, exec(cb) { cb([{ node: canvas }]) }
  })
  let exportArgs
  env.wx.canvasToTempFilePath = opts => {
    exportArgs = opts
    opts.success({ tempFilePath: 'mock-year.png' })
  }
  return { steps, canvas, exported: () => exportArgs }
}

async function fixture() {
  const env = sandbox({ calendarCard: null })
  const page = env.load(seasons + '.js')
  const days = env.load('subpackages/content/calendar/data/calendar2027.js').DAYS
  const notes = Object.fromEntries(days.filter(d => d.j && ['立春','雨水','惊蛰','春分','清明','谷雨','立夏','立冬'].includes(d.j))
    .map(d => [d.d, '一条不应外发的记录']))
  env.memory.set('calendar_notes_2027', notes)
  env.memory.set('calendar_bookmarks_2027', { '0204': 3, '0102': 1 })
  page.onLoad()
  await page.onShow()
  page.chooseSeason(tap({ index: 0 }))
  page.chooseTerm(tap({ term: '立春' }))
  const image = paper(env, page)
  await page.draw()
  return { ...env, days, notes, page, image }
}

async function run() {
  const env = await fixture()
  const { memory, page, image, flags, days, notes, routes, load, wx, app } = env
  const model = load('subpackages/content/seasons/model.js')
  assert.equal(page.data.summary.progress, 8)
  assert.equal(page.data.summary.total, 9)
  assert.equal(page.data.summary.badges.join(','), '寻春')
  assert.equal(page.data.active.name, '迎春花')
  assert.equal(new Set(model.fieldBook().tracks.flatMap(t => t.tasks.map(task => task.term))).size, 24)
  assert.equal(page.data.poster, 'mock-year.png')
  assert.equal(image.canvas.width, 1200)
  assert.equal(image.exported().destHeight, 1680)
  assert.equal(image.exported().fileType, 'png')
  assert.ok(image.steps.some(x => x[1] === 'fillText' && x[2] === '我的四季观察'))
  assert.ok(image.steps.some(x => x[1] === 'fillText' && x[2] === '2027 · 预览'))
  assert.doesNotMatch(JSON.stringify([page.data, image.steps]), /不应外发|test&order|first"/)
  assert.ok(image.steps.some(x => x[1] === 'fillText' && x[2] === '收录门类'))
  assert.doesNotMatch(JSON.stringify(image.steps), /观察笔记|一条不应外发的记录/)
  assert.equal(env.calls.length, 0)
  assert.equal(routes.length, 0)
  let shared = ''
  wx.showShareImageMenu = arg => { shared = arg.path }
  page.share()
  assert.equal(shared, 'mock-year.png')
  page.changeCover()
  assert.equal(page.data.poster, '')
  wx.canvasToTempFilePath = opts => opts.fail()
  await page.draw()
  assert.ok(page.data.notice && !page.data.drawing && !page.data.poster)
  page.openDay()
  assert.match(routes.at(-1), /date=2027-02-04$/)
  console.log('✓ 24 节气分组、收藏去重、单季成印、日签跳转、纪念卡画笔与隐私、主动分享、封面切换与失败恢复')

  delete notes['0204']
  await page.onShow()
  assert.equal(page.data.summary.badges.length, 0)
  assert.ok(!page.data.active.done)
  memory.set('calendar_notes_2027', { '0101': '甲', '1222': '乙' })
  await page.onShow()
  assert.equal(page.data.summary.progress, 1)
  assert.equal(page.data.summary.notes, 2)
  memory.set('calendar_notes_2027', Object.fromEntries(days.map(d => [d.d, d.n])))
  await page.onShow()
  assert.equal(page.data.summary.total, 365)
  assert.equal(page.data.summary.progress, 24)
  assert.equal(page.data.summary.badges.length, 4)
  memory.set('calendar_notes_2027', {})
  memory.set('calendar_bookmarks_2027', {})
  await page.onShow()
  assert.equal(page.data.cover, null)
  assert.equal(page.data.summary.total, 0)
  flags.showNatureCalendar = false
  await page.onShow()
  assert.ok(!page.data.ready && page.data.error)
  console.log('✓ 删除笔记后撤印、跨年首尾冬至合并、365 页四季全满、空手记与日历关闭')

  const trail = load(visit + '.js')
  const store = { storeId: 'store_shanhaizaowu' }
  trail.onLoad(store)
  await tick()
  const scan = async result => { trail.scan(); await env.scan().success({ result }) }
  assert.equal(trail.data.next, '01')
  await scan('ATLAS:s1')
  assert.equal(trail.data.found, 1)
  assert.equal(trail.data.next, '02')
  trail.toggleMissing()
  env.repeat()
  await scan('ATLAS:s1')
  await scan('ATLAS:s4')
  assert.equal(trail.data.found, 1)
  const original = wx.setStorageSync
  wx.setStorageSync = () => { throw Error('full') }
  await scan('ATLAS:s2')
  assert.equal(trail.data.found, 2)
  assert.ok(trail.data.warning)
  wx.setStorageSync = original
  await scan('ATLAS:s3')
  await scan('ATLAS:s5')
  assert.equal(trail.data.remaining, 0)
  assert.equal(trail.data.onlyMissing, false)
  const reopened = load(visit + '.js')
  reopened.onLoad(store)
  await tick()
  assert.equal(reopened.data.found, 4)
  const workshop = load(visit + '.js')
  workshop.onLoad({ storeId: 'store_xingchen' })
  await tick()
  assert.equal(workshop.data.found, 0)
  app.globalData.openid = 'second'
  trail.onShow()
  assert.equal(trail.data.found, 0)
  assert.equal(trail.data.result, null)
  const request = wx.cloud.callFunction
  const stale = scan('ATLAS:s1')
  app.globalData.openid = 'third'
  await stale
  assert.equal(trail.data.found, 0)
  wx.cloud.callFunction = async () => ({ result: { success: false } })
  await scan('ATLAS:s1')
  assert.equal(trail.data.found, 0)
  wx.cloud.callFunction = request
  console.log('✓ 重复印记、异店拒绝、存储失败恢复、全收录、本机重开、跨店与跨账号隔离、旧回包和云端未确认')

  const ledger = load(care + '.js')
  await ledger.onShow()
  ledger.open(tap({ index: 1, repair: 'yes' }))
  const uri = new URL(routes.at(-1), 'https://local.invalid')
  assert.equal(uri.searchParams.get('orderId'), 'test&order')
  assert.equal(uri.searchParams.get('productId'), 'p1')
  const support = load('subpackages/extra/user/support/index.js')
  support.loadConfig = support.enrichConsultContext = () => {}
  wx.showToast = () => {}
  const before = env.calls.length
  support.onLoad(Object.fromEntries(uri.searchParams))
  assert.match(support.data.messageText, /修复咨询.*鹦鹉螺/)
  await support.submitTicket()
  assert.equal(env.calls.length, before)
  console.log('✓ 养护记录带入当前藏品、修复咨询草稿、空前缀拦截，无自动提交')

  const cfg = require('../project.config.json')
  assert.equal(cfg.projectname, '山海造物·施工仓-改代码')
  const appConfig = require('../app.json')
  const paths = (appConfig.subPackages || appConfig.subpackages).flatMap(pkg => pkg.pages.map(p => pkg.root + '/' + p))
  const items = cfg.condition.miniprogram.list.filter(c => c.name.startsWith('本地验收'))
  assert.ok(items.length >= 8)
  assert.equal(new Set(items.map(item => item.name)).size, items.length)
  for (const item of items) {
    assert.ok(paths.includes(item.pathName), item.pathName)
    for (const ext of ['.js', '.json', '.wxml', '.wxss']) assert.ok(fs.existsSync(path.join(__dirname, '..', item.pathName + ext)))
  }
  console.log('✓ 施工仓名称、' + items.length + ' 个验收入口、路由注册及页面四件套')
}
if (require.main === module) run().catch(err => { console.error(err); process.exitCode = 1 })
module.exports = { fixture, seasons, visit, care }
