#!/usr/bin/env node
/**
 * 点按反馈（2026-12-26）：连点不重复提交、失败提示看得见、换日期不串时段
 *
 *   T1 写动作的 showLoading 必须带 mask：不带时遮不住点按，连点会重复提交
 *   T2 同一次操作里不得先 showToast 再 hideLoading：两者共用一个浮层，提示会被一起关掉
 *   T3 点名的写操作有「进行中即返回」（部分撤销积分可做多次，连点会多扣）
 *   T4 真跑预约页取时段：先点的日期晚回来，不得盖住现在选中的日期；取课程失败不说「暂无」
 * 用法：node miniprogram/scripts/check-tap-feedback.mjs [--selftest]
 */
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parse } from 'acorn'

const MP = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const WRITE = /兑换|改期|取消|领取|加入|提交|支付|删除|清理|[上下]架中|恢复|补齐|关联|撤销|导入|清除|同步|处理中|保存|修复|初始化|发送|核验|上传/
const BOOKING = 'subpackages/business/booking/index.js'
const LOCKS = [
  ['subpackages/extra/approvals/index.js', 'confirmRevoke', /\|\| this\._revoking\) return/],
  ['subpackages/feature/custom/pet/index.js', 'submitOrder', /if \(this\.data\.submitting\) return/],
  ['subpackages/feature/custom/inquiry/index.js', 'submitInquiry', /if \(this\.data\.submitting\) return/],
  ['subpackages/feature/identify/result/index.js', 'submitFeedback', /if \(this\.data\.feedbackSubmitting\) return/],
  ['subpackages/feature/articles/detail/index.js', 'toggleCollect', /if \(this\._collecting\) return/],
  ['subpackages/feature/articles/detail/index.js', 'toggleLike', /if \(this\._liking\) return/],
  ['subpackages/feature/components/CommentList/index.js', 'onLikeComment', /if \(this\._liking\) return/],
  ['subpackages/ai/support-desk/index.js', 'addNote', /\|\| this\._noting\) return/],
  ['subpackages/business/order-detail/index.js', 'nudgeGift', /\|\| this\._nudging\) return/]
]

function walk(dir, out = []) {
  for (const n of readdirSync(dir)) {
    if (n === 'node_modules') continue
    const p = join(dir, n)
    if (statSync(p).isDirectory()) walk(p, out)
    else if (n.endsWith('.js')) out.push(p)
  }
  return out
}

function load() {
  const S = {}
  for (const d of ['pages', 'subpackages', 'components', 'utils']) {
    for (const p of walk(join(MP, d))) {
      const src = readFileSync(p, 'utf8')
      const f = relative(MP, p)
      if (/showLoading|hideLoading/.test(src) || f === BOOKING || LOCKS.some((l) => l[0] === f)) S[f] = src
    }
  }
  return S
}

const isFn = (n) => /Function/.test(n.type)
function kids(n) {
  const out = []
  for (const k in n) {
    const v = n[k]
    if (Array.isArray(v)) v.forEach((x) => x && x.type && out.push(x))
    else if (v && typeof v.type === 'string') out.push(v)
  }
  return out
}

const cache = new Map()
function scan(f, src) {
  const key = f + src
  if (cache.has(key)) return cache.get(key)
  const errs = []
  const text = (n) => src.slice(n.start, n.end)
  const callee = (n) => (n.type === 'CallExpression' ? text(n.callee) : '')
  const own = (n, name) => callee(n) === name || kids(n).some((k) => !isFn(k) && own(k, name))
  const visit = (n) => {
    if (callee(n) === 'wx.showLoading' && WRITE.test(text(n)) && !/统计/.test(text(n)) && !/mask:\s*true/.test(text(n))) {
      errs.push(`T1 ${f}:${n.loc.start.line} 写动作的遮罩没有 mask，连点会重复提交`)
    }
    if (n.type === 'TryStatement' && n.finalizer && own(n.finalizer, 'wx.hideLoading') &&
      (own(n.block, 'wx.showToast') || (n.handler && own(n.handler, 'wx.showToast')))) {
      errs.push(`T2 ${f}:${n.finalizer.loc.start.line} finally 里收遮罩，会把刚弹的提示一起关掉`)
    }
    if (n.type === 'BlockStatement') {
      let toast = false
      for (const st of n.body) {
        const c = st.type === 'ExpressionStatement' ? callee(st.expression) : ''
        if (c === 'wx.showToast') toast = true
        else if (c === 'wx.hideLoading' && toast) errs.push(`T2 ${f}:${st.loc.start.line} 先提示后收遮罩，提示会被一起关掉`)
      }
    }
    kids(n).forEach(visit)
  }
  visit(parse(src, { ecmaVersion: 'latest', locations: true }))
  cache.set(key, errs)
  return errs
}

function method(src, name) {
  const ast = parse(src, { ecmaVersion: 'latest' })
  let hit = null
  const visit = (n) => {
    if (n.type === 'Property' && n.key.name === name && isFn(n.value)) hit = src.slice(n.start, n.end)
    if (!hit) kids(n).forEach(visit)
  }
  visit(ast)
  if (!hit) throw new Error(`找不到 ${name}`)
  return hit
}

async function bookingRace(src) {
  const errs = []
  const waits = {}
  const wx = { cloud: { callFunction: ({ data }) => new Promise((ok) => { waits[data.date] = () => ok({ result: { success: true, data: { slots: [{ time: data.date, status: 'available' }] } } }) }) } }
  const db = { command: { gte: () => 0 } }
  const body = `return { ${method(src, 'loadTimeSlotsForDate')}, ${method(src, 'loadActivities')} }`
  const page = new Function('wx', 'db', 'console', 'pagedGet', 'todayKey', 'isActivityExpired', body)(
    wx, db, { warn() {}, error() {} }, async () => { throw new Error('断网') }, () => '', () => false)
  page.data = { storeId: 's', selectedTimeIndex: 2, timeSlots: [], courses: [] }
  page.setData = (o) => Object.assign(page.data, o)
  page.updateTicketTime = () => {}
  page.initTimeSlots = () => {}
  const a = page.loadTimeSlotsForDate('一号')
  if (page.data.selectedTimeIndex !== -1) errs.push('T4 换日期后还留着上一天选的时段')
  const b = page.loadTimeSlotsForDate('二号')
  waits['二号'](); await b
  waits['一号'](); await a
  if (page.data.timeSlots[0].time !== '二号') errs.push('T4 先点的日期晚回来，盖住了现在选中的日期')
  await page.loadActivities()
  if (!page.data.activitiesError) errs.push('T4 课程没取到时会显示「暂无课程排期」')
  return errs
}

async function check(S) {
  const errs = []
  for (const [f, src] of Object.entries(S)) errs.push(...scan(f, src))
  for (const [f, name, re] of LOCKS) if (!re.test(method(S[f], name))) errs.push(`T3 ${f} ${name} 没有「进行中即返回」`)
  errs.push(...await bookingRace(S[BOOKING]))
  return errs
}

async function selftest() {
  const S = load()
  const base = await check(S)
  if (base.length) { console.error('✗ 真源未通过，先修真源：\n  ' + base.join('\n  ')); process.exit(1) }
  const swap = (f, a, b) => {
    if (!S[f].includes(a)) throw new Error(`注入锚点失效：${f} ${a}`)
    return { ...S, [f]: S[f].replace(a, b) }
  }
  const x = (src) => ({ ...S, 'pages/x.js': src })
  const cases = [
    ['改期遮罩丢 mask', swap('subpackages/business/ticket/index.js', "title: '改期中…', mask: true", "title: '改期中…'")],
    ['finally 收遮罩', x("async function a(){try{await b()}catch(e){wx.showToast({title:'x'})}finally{wx.hideLoading()}}")],
    ['先提示后收遮罩', x("function a(){wx.showToast({title:'x'});wx.hideLoading()}")],
    ['撤销积分丢锁', swap('subpackages/extra/approvals/index.js', '|| this._revoking', '')],
    ['点赞丢锁', swap('subpackages/feature/articles/detail/index.js', 'if (this._liking) return', '')],
    ['时段晚到盖住', swap(BOOKING, 'if (seq !== this._slotSeq) return\n      const r', 'const r')],
    ['换日期不清时段', swap(BOOKING, 'if (this.data.selectedTimeIndex !== -1) {', 'if (false) {')],
    ['课程失败说暂无', swap(BOOKING, 'this.setData({ activitiesError: true })', 'void 0')]
  ]
  let bad = 0
  for (const [name, src] of cases) {
    const ok = (await check(src)).length > 0
    if (!ok) bad += 1
    console.log(`  ${ok ? '✓ 检出' : '✗ 漏检'}注入：${name}`)
  }
  const clean = scan('x', "async function a(){wx.showLoading({title:'加载中'});try{await b();wx.hideLoading();wx.showToast({title:'x'})}catch(e){wx.hideLoading();wx.showToast({title:'y'})}}")
  if (clean.length) { bad += 1; console.log('  ✗ 误报：正确写法') } else console.log('  ✓ 不误报：先收遮罩再提示')
  if (bad) { console.error(`✗ 自检失败 ${bad} 条`); process.exit(1) }
  console.log(`✓ 自检通过：${cases.length} 条注入全部检出（只改内存副本）`)
}

if (process.argv.includes('--selftest')) await selftest()
else {
  const errs = await check(load())
  if (errs.length) { console.error('✗ 点按反馈未通过：\n  ' + errs.join('\n  ')); process.exit(1) }
  console.log('✓ 点按反馈通过（写动作有遮罩、提示不被关掉、换日期不串时段）')
}
