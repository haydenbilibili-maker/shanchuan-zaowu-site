/* 档案与养护计划离线回放。调用真实的页面、年鉴和日历代码，不触达生产。 */
const assert = require('node:assert/strict')
const { sandbox, care, journal } = require('./regression-roadmap.cjs')
const archive = 'subpackages/content/archive/index'
const tap = dataset => ({ currentTarget: { dataset } })
const ready = () => new Promise(resolve => setImmediate(resolve))

function fixture() {
  const env = sandbox()
  const { flags, wx, memory, items, load } = env
  const requests = []
  const logs = [
    { speciesId: '001', speciesName: '大蓝闪蝶', createdAt: Date.parse('2027-01-01T16:01:00Z'), source: 'spot', method: 'discover' },
    { wild: true, speciesName: '未入册', createdAt: 300 },
    { speciesId: '041', speciesName: '石英', createdAt: Date.parse('2026-12-21T05:30:00Z'), source: 'spot', method: 'discover' }
  ]
  const records = [{ _id: 'sample&record', species_info: { species_name_zh: '蜡梅' },
    image_url: 'cloud://example', created_at: Date.parse('2026-12-28T05:00:00Z') }]
  const stamps = { '0101': 1, '0102': 2, '1208': 3, '0231': 4 }
  Object.assign(flags, { showAiIdentify: true, museumGuideOpen: true })
  wx.cloud.callFunction = async ({ name, data }) => {
    requests.push({ name, data })
    let payload
    if (data.action === 'logs' && name === 'manageAtlas') payload = { logs, stats: { unlocked: 9, total: 165 } }
    else if (data.action === 'calendarStamps' && name === 'manageAtlas') payload = { days: stamps }
    else if (data.action === 'list_recent' && name === 'identifySpecimen') payload = records
    else if (data.action === 'list' && name === 'getCareSpecimens') payload = items
    else throw Error('unexpected call')
    return { result: { success: true, data: payload } }
  }
  memory.set('calendar_notes_2027', { '0101': '不要外发的观察', '0107': '夜观', '0202': '二月见闻' })
  memory.set('calendar_bookmarks_2027', { '0101': 1, '1201': 2 })
  memory.set('calendar_stamps_2027', { '0103': 1000 })
  return { ...env, requests, stamps, logs, records, page: load(archive + '.js') }
}

async function run() {
  const { page, memory, routes, requests, advance, logs, flags, app, items, wx, load, pages } = fixture()
  page.onLoad({})
  await page.onShow()
  assert.equal(page.data.year.pages, 4)
  assert.equal(page.data.year.saved, 2)
  assert.equal(page.data.year.notes, 3)
  assert.equal(page.data.year.stamps, 0)
  assert.equal(page.data.issue.month, 1)
  assert.equal(page.data.issue.rows.length, 2)
  assert.ok(page.data.cover.startsWith('data:image/svg+xml'))
  assert.equal(page.data.atlasStats.unlocked, 9)
  assert.equal(page.data.care.total, 2)
  assert.equal(page.data.recent.length, 3)
  assert.equal(page.data.recent[0].date, '2027-01-02')
  assert.equal(requests.length, 3)
  assert.ok(!requests.some(x => x.data.action === 'calendarStamps'))
  assert.doesNotMatch(JSON.stringify(page.data), /不要外发|sample&record|cloud:\/\/example|test&order/)
  page.filter(tap({ filter: 'shop' }))
  assert.equal(page.data.count, 2)
  page.filter(tap({ filter: 'identify' }))
  assert.equal(page.data.count, 1)
  page.openRecent(tap({ key: page.data.recent[0].key }))
  assert.match(routes.at(-1), /record_id=sample%26record$/)
  for (let i = 0; i < 20; i++) logs.push({ ...logs[0] })
  await page.onShow()
  assert.equal(page.data.recent.length, 10)
  page.more()
  assert.equal(page.data.recent.length, 20)
  console.log('✓ 月份归档去重、未启用的预览日戳、足迹北京时间排序和分页、展柜筛选、鉴定详情、私密字段裁剪')

  page.selectYear()
  page.toggleChoice(tap({ date: '2027-01-01' }))
  page.pickMonth(tap({ month: 2 }))
  page.toggleChoice(tap({ date: '2027-02-02' }))
  page.ask()
  const url = decodeURIComponent(routes.at(-1))
  assert.match(url, /from=notes&q=请比较蜡梅和/)
  assert.doesNotMatch(url, /auto=|不要外发|二月见闻/)
  page.issue(1)
  assert.equal(page.data.issue.rows[0].chosen, true)
  page.toggleChoice(tap({ date: '2027-01-07' }))
  assert.equal(page.data.compare.length, 2)
  page.resetChoice()
  assert.equal(page.data.compare.length, 0)
  const oldLength = routes.length
  page.ask()
  assert.equal(routes.length, oldLength)
  page.pickMonth(tap({ month: 4 }))
  assert.equal(page.data.issue.rows.length, 0)
  page.open(tap({ target: 'stamps' }))
  assert.match(routes.at(-1), /month=4$/)
  const book = load(journal + '.js')
  pages.push({ route: archive, selectYear: () => page.selectYear() }, book)
  page.selectHome()
  book.openYear()
  assert.equal(page.data.tab, 'year')
  console.log('✓ 跨月对照、两种上限、确认前不发送、清空、空月、集章月份、手记返回年鉴')

  const log = load(care + '.js')
  await log.onShow()
  const plan = (value, index = 0) => log.plan({ ...tap({ index }), detail: { value } })
  const item = tap({ index: 0 })
  plan('2026-12-21')
  assert.ok(log.data.warning)
  plan('2026-12-22')
  assert.equal(log.data.rows[0].next, '2026-12-22')
  await page.onShow()
  assert.equal(page.data.care.next, '2026-12-22')
  advance()
  await page.onShow()
  assert.equal(page.data.care.due, 1)
  await log.onShow()
  log.check(item)
  assert.equal(log.data.due, 0)
  log.check(item)
  assert.equal(log.data.due, 1)
  log.plan(tap({ index: 0, clear: 'yes' }))
  assert.equal(log.data.due, 0)
  plan('2026-12-23')
  items.shift()
  advance()
  await page.onShow()
  assert.equal(page.data.care.due, 0)
  assert.equal(page.data.care.total, 1)
  plan('2027-02-30')
  assert.ok(log.data.warning)
  console.log('✓ 设定计划、非法日期拒绝、跨日到期、检查与撤销、取消计划、当前持有人清单过滤')

  for (let i = 0; i < 10; i++) advance()
  await page.onShow()
  assert.equal(page.data.preview, false)
  assert.equal(page.data.year.stamps, 2)
  assert.ok(page.data.issue.rows.length === 0)
  page.issue(1)
  assert.equal(page.data.issue.stamps, 2)
  assert.equal(page.data.issue.rows[0].stamped, true)
  const invoke = wx.cloud.callFunction
  wx.cloud.callFunction = async arg => {
    if (arg.data.action === 'calendarStamps') return { result: { success: true, data: { days: {}, skipped: true } } }
    if (arg.data.action === 'logs') throw Error('offline')
    return invoke(arg)
  }
  await page.onShow()
  assert.equal(page.data.state.stamps, 'error')
  assert.equal(page.data.state.atlas, 'error')
  assert.equal(page.data.state.care, 'ok')
  assert.equal(page.data.count, 1)
  assert.ok(page.data.failed)
  wx.cloud.callFunction = invoke
  await page.onShow()
  assert.ok(!page.data.failed)
  memory.set('calendar_notes_2027', 'invalid')
  await page.onShow()
  assert.equal(page.data.localError, true)
  assert.ok(page.data.atlasStats)
  assert.equal(memory.get('calendar_notes_2027'), 'invalid')
  console.log('✓ 跨年、跳过未来戳与错日戳、拒用本机旧戳、缺集合与部分失败、重试、损坏手记保护')

  memory.delete('calendar_notes_2027')
  memory.delete('calendar_bookmarks_2027')
  const before = requests.length
  memory.set('sc_local_logged_out', true)
  await page.onShow()
  assert.equal(page.data.signed, false)
  assert.equal(page.data.year.pages, 0)
  assert.equal(requests.length, before)
  assert.equal(page.data.care, null)
  memory.delete('sc_local_logged_out')
  Object.assign(flags, { showAtlas: false, showNatureCalendar: false, showAiIdentify: false, museumGuideOpen: false })
  await page.onShow()
  assert.equal(requests.length, before + 1)
  assert.equal(page.data.tab, 'home')
  assert.equal(page.data.year, null)
  assert.equal(page.data.guide, false)
  let finish
  wx.cloud.callFunction = () => new Promise(resolve => { finish = resolve })
  const pending = page.onShow()
  await ready()
  app.globalData.openid = ''
  finish({ result: { success: true, data: items } })
  await pending
  assert.equal(page.data.care, null)
  assert.equal(page.data.signed, false)
  app.globalData.openid = 'next'
  const abandoned = page.onShow()
  await ready()
  page.onHide()
  finish({ result: { success: true, data: items } })
  await abandoned
  assert.equal(page.data.care, null)
  console.log('✓ 主动退出不读账号、入口开关关闭、账号切换与离页后拦截旧回包')
}

if (require.main === module) run().catch(err => { console.error(err); process.exitCode = 1 })
module.exports = { fixture, archive, care, tap }
