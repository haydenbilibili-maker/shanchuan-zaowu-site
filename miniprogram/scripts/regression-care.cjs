/* 养护跟进离线回放。页面与云函数使用真实源码，微信、身份、时间和数据库均为替身。 */
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { sandbox, care } = require('./regression-roadmap.cjs')
const tickets = 'subpackages/extra/user/care-tickets/index'
const tap = dataset => ({ currentTarget: { dataset } })
const stamp = day => Date.UTC(2026, 11, day, 2, 30)

function fixture() {
  const list = Array.from({ length: 13 }, (_, i) => ({
    _id: 'shcase' + String(10013 - i), _openid: 'first', topic: 'specimen_care',
    productName: ['大蓝闪蝶', '鹦鹉螺', '银杏叶标本'][i % 3],
    message: i % 3 === 0 ? '【修复咨询】展框右下角的封边有些松动，请问需要送回馆里吗？'
      : '这件藏品可以放在朝南的书房吗？需要注意哪些细节？',
    status: ['replied', 'pending', 'resolved', 'archived'][i % 4], createTime: stamp(19 - i),
    contactPhone: 'privatePhone', notes: ['internalOnly'], orderId: 'privateOrder', images: ['privateImage']
  }))
  list[0].replies = [{ content: '已收到照片，正在和装裱师确认。', at: stamp(19) + 3600000, by: 'privateStaff' },
    { content: '建议带展框到店评估。到店前请先联系我们确认时间。', at: stamp(20), by: 'privateStaff' }]
  list[0].replyContent = list[0].replies[1].content
  list[2].replyContent = '请避免阳光直射，尤其要避开午后的西晒。'
  list[2].repliedAt = stamp(18)
  list[2].resolveTime = stamp(19)
  list[3].archivedAt = stamp(18)
  list[5].reopenedAt = stamp(17)
  list.unshift({ ...list[0], _openid: 'other', _id: 'otherOnly' }, { ...list[0], _id: 'outside', topic: 'order' })
  const requests = []
  let env
  const db = {
    collection(name) {
      assert.equal(name, 'support_tickets')
      const q = { order: [], skip: 0 }
      requests.push(q)
      return {
        where(match) { q.where = match; return this },
        field(fields) { q.fields = fields; return this },
        orderBy(k, order) { q.order.push(k + ':' + order); return this },
        skip(offset) { q.skip = offset; return this },
        limit(limit) { q.limit = limit; return this },
        async get() {
          const rows = list.filter(r => Object.entries(q.where).every(([k, v]) => r[k] === v))
          // 返回完整行以验证最后一层响应白名单，不能依赖查询投影遮盖字段。
          return { data: rows.slice(q.skip, q.skip + q.limit) }
        }
      }
    }
  }
  const cloud = { init() {}, database: () => db, getWXContext: () => ({ OPENID: env.app.globalData.openid }) }
  env = sandbox({ 'wx-server-sdk': cloud })
  const main = env.load('cloudfunctions/getCareSpecimens/index.js').main
  const invoke = env.wx.cloud.callFunction
  env.wx.cloud.callFunction = async arg => {
    if (arg.data.action !== 'careTickets') return invoke(arg)
    assert.equal(arg.name, 'getCareSpecimens')
    return { result: await main(arg.data) }
  }
  const page = env.load(tickets + '.js')
  return { ...env, main, list, requests, page }
}

async function run() {
  const { main, app, page, requests, list, wx, load, memory, advance } = fixture()
  const action = 'careTickets'
  const result = await main({ action, openid: 'other', _openid: 'other', topic: 'order' })
  assert.equal(result.data.items.length, 10)
  assert.equal(result.data.next, 10)
  assert.equal(result.data.more, true)
  assert.equal(requests[0].where._openid, 'first')
  assert.equal(requests[0].where.topic, 'specimen_care')
  assert.equal(requests[0].order.join(), 'createTime:desc,_id:desc')
  assert.equal(requests[0].fields.notes, undefined)
  assert.doesNotMatch(JSON.stringify(result), /private|internalOnly|_openid|otherOnly|outside/)
  assert.equal((await main({ action, ticketId: 'otherOnly' })).data.items.length, 0)
  assert.equal((await main({ action, ticketId: 'outside' })).data.items.length, 0)
  for (const ticketId of ['', {}, ['a'], 'x?y']) assert.equal((await main({ action, ticketId })).success, false)
  for (const offset of [-1, 1.2, '1', 999999]) assert.equal((await main({ action, offset })).success, false)
  app.globalData.openid = ''
  assert.equal((await main({ action, openid: 'first' })).success, false)
  app.globalData.openid = 'first'
  for (const file of ['database-rules/support_tickets.json', '../cloudbase/rules/support_tickets.json']) {
    const rules = JSON.parse(fs.readFileSync(path.join(__dirname, '..', file)))
    assert.deepEqual(rules, { read: false, write: false })
  }
  console.log('✓ 本人身份、主题隔离、单号归属、入参校验、响应字段白名单、双份工单权限规则')

  page.onLoad({})
  await page.onShow()
  assert.equal(page.data.rows.length, 10)
  assert.equal(page.data.rows[0].events.length, 3)
  assert.equal(page.data.rows[0].events[1].date, '2026-12-19 11:30')
  assert.equal(page.data.rows[2].events[1].body, list[4].replyContent)
  assert.equal(page.data.rows[2].events[2].label, '标记已处理')
  assert.equal(page.data.rows[3].events[1].label, '归档')
  assert.equal(page.data.rows[5].events[1].label, '重新受理')
  const call = wx.cloud.callFunction
  wx.cloud.callFunction = async () => { throw Error('offline') }
  await page.load()
  assert.ok(page.data.error && page.data.more && page.data.rows.length === 10)
  wx.cloud.callFunction = call
  await Promise.all([page.load(), page.load()])
  assert.equal(page.data.rows.length, 13)
  assert.equal(page.data.more, false)
  await page.select(tap({ mode: 'pending' }))
  assert.equal(page.data.rows.length, 3)
  assert.ok(page.data.rows.every(r => r.status === 'pending'))
  const single = load(tickets + '.js')
  single.onLoad({ ticketId: 'shcase10013' })
  await single.onShow()
  assert.equal(single.data.rows.length, 1)
  assert.equal(single.data.expanded, 'shcase10013')
  await single.select(tap({ mode: 'all' }))
  assert.equal(single.data.rows.length, 10)
  wx.cloud.callFunction = async () => ({ result: { success: true, data: [{ title: 'old payload' }] } })
  await page.reload()
  assert.ok(page.data.error && !page.data.rows.length)
  console.log('✓ 时间线、旧版回复、最新 20 条上限的兼容读取、待回复筛选、分页互斥、离线续读、单条回执与旧云函数降级')

  let finish
  wx.cloud.callFunction = () => new Promise(resolve => { finish = resolve })
  const pending = page.reload()
  app.globalData.openid = ''
  finish({ result })
  await pending
  assert.ok(!page.data.rows.length && page.data.error)
  app.globalData.openid = 'first'
  const abandoned = page.reload()
  page.onHide()
  finish({ result })
  await abandoned
  assert.equal(page.data.rows.length, 0)
  const current = list[2]
  current.replies = Array.from({ length: 30 }, (_, i) => ({ content: '回复 ' + i, at: stamp(i + 1), by: 'secret' }))
  const one = await main({ action, ticketId: current._id })
  assert.equal(one.data.items[0].replies.length, 20)
  assert.equal(one.data.items[0].replies[0].content, '回复 10')
  assert.doesNotMatch(JSON.stringify(one), /secret/)
  const support = load('subpackages/extra/user/support/index.js')
  support.loadConfig = support.enrichConsultContext = () => {}
  wx.showToast = wx.showLoading = wx.hideLoading = () => {}
  wx.cloud.callFunction = async arg => {
    assert.equal(arg.name, 'submitSupportTicket')
    return { result: { success: true, ticketId: current._id } }
  }
  support.onLoad({ topic: 'specimen_care', intent: 'repair', orderId: 'order' })
  support.data.messageText += '展框松动，请问怎么处理？'
  await support.submitTicket()
  assert.equal(support.data.lastCareTicket, current._id)
  console.log('✓ 账号切换、离页丢弃迟到响应、20 条回复上限、模拟提交后的本人回执入口')

  wx.cloud.callFunction = call
  const log = load(care + '.js')
  await log.onShow()
  assert.equal(log.data.canAdd, false)
  const calendar = []
  wx.addPhoneCalendar = opts => calendar.push(opts)
  const plan = (index, value) => log.plan({ ...tap({ index }), detail: { value } })
  plan(0, '2026-12-23')
  plan(1, '2026-12-23')
  assert.equal(calendar.length, 0)
  log.addCalendar(tap({ index: 0 }))
  log.addCalendar(tap({ index: 1 }))
  assert.equal(calendar.length, 1)
  assert.equal(calendar[0].startTime, Date.parse('2026-12-23T02:00:00Z') / 1000)
  assert.doesNotMatch(JSON.stringify(calendar[0]), /大蓝闪蝶|鹦鹉螺|test&order|first/)
  calendar[0].fail({ errMsg: 'cancel' })
  assert.ok(!log.data.warning && !log.data.rows[0].added)
  log.addCalendar(tap({ index: 0 }))
  calendar[1].fail({ errMsg: 'deny' })
  assert.ok(log.data.warning && !log.data.rows[0].added)
  log.addCalendar(tap({ index: 0 }))
  calendar[2].success()
  assert.ok(log.data.rows.every(row => row.added))
  log.addCalendar(tap({ index: 1 }))
  assert.equal(calendar.length, 3)
  plan(1, '2026-12-24')
  assert.match(log.data.warning, /系统日历/)
  advance(); advance()
  await log.onShow()
  log.filterDue()
  assert.equal(log.data.rows.length, 1)
  log.addCalendar(tap({ index: 0 }))
  assert.equal(calendar.length, 3)
  app.globalData.openid = 'other'
  await log.onShow()
  assert.equal(log.data.due, 0)
  assert.ok(!memory.has('care_calendar_days_v1_other'))
  console.log('✓ 手机日历能力降级、主动触发、北京时间、取消和拒绝、同日合并、改期提示、到期筛选、账号隔离')
}
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1 })
module.exports = { fixture, tickets, care, tap }
