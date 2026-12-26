#!/usr/bin/env node
/**
 * 付款防重复 + 报错说人话（2026-12-26 云函数崩溃事故之后）
 *
 * 真跑 payPending.js、utils/plainError.js 与两份 utils/payment.js（假 wx，不联网）：
 *   P1 微信报付款成功、订单没确认 → 再点支付不得再唤起微信支付，也不得再下单
 *   P2 之后确认到账 → 返回成功并清掉记号；取消支付 → 不留记号，可以再付
 *   P3 换一次启动（只剩本地存储）记号仍在；一天后失效
 *   E1 平台英文原文不给顾客看；自己写的中文原样保留；店员能看到错误编号
 *   E2 云函数返回的 msg 是平台原文时在入口换掉，成功结果与中文 msg 不动
 *   E3 页面里不得再把 e.message / e.errMsg 直接当提示文字；三个入口接住 PAY_CONFIRMING；充值确认出错不说失败
 *   W1 已付款等到账的订单：超时也不得由手机端取消，也不得从列表里消失；不显示待付款、不给取消按钮；订单被关闭时提示联系门店
 * 用法：node miniprogram/scripts/check-pay-pending.mjs [--selftest]
 */
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const MP = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const FILES = {
  plain: 'utils/plainError.js',
  pending: 'subpackages/business/utils/payPending.js',
  pendingB: 'subpackages/feature/utils/payPending.js',
  payA: 'subpackages/business/utils/payment.js',
  payB: 'subpackages/feature/utils/payment.js',
  app: 'app.js',
  detail: 'subpackages/business/order-detail/index.js',
  detailWxml: 'subpackages/business/order-detail/index.wxml',
  orders: 'subpackages/business/orders/index.js',
  product: 'subpackages/feature/detail/index.js',
  wallet: 'subpackages/business/components/WalletPanelWallet/index.js'
}

function walk(dir, out = []) {
  for (const n of readdirSync(dir)) {
    if (n === 'node_modules') continue
    const p = join(dir, n)
    if (statSync(p).isDirectory()) walk(p, out)
    else if (n.endsWith('.js')) out.push(p)
  }
  return out
}

function loadSources() {
  const S = {}
  for (const [k, f] of Object.entries(FILES)) S[k] = readFileSync(join(MP, f), 'utf8')
  S.pages = {}
  for (const d of ['pages', 'subpackages', 'components']) {
    for (const p of walk(join(MP, d))) S.pages[relative(MP, p)] = readFileSync(p, 'utf8')
  }
  return S
}

const QUIET = { log() {}, warn() {}, error() {} }

function runModule(src, wx, deps = {}, clock = Date) {
  const m = { exports: {} }
  const req = (r) => {
    const hit = Object.keys(deps).find((k) => r.endsWith(k))
    if (!hit) throw new Error(`未预期的依赖 ${r}`)
    return deps[hit]
  }
  new Function('module', 'exports', 'require', 'wx', 'console', 'Date', 'setTimeout', src)(m, m.exports, req, wx, QUIET, clock, (fn) => { fn(); return 0 })
  return m.exports
}

/** 一台假手机：store 跨启动保留 */
function phone(S, paySrc, store, opt) {
  const calls = { payOrder: 0, requestPayment: 0 }
  const clock = { now: () => opt.now }
  const wx = {
    getStorageSync: (k) => store[k],
    setStorageSync: (k, v) => { store[k] = JSON.parse(JSON.stringify(v)) },
    showLoading() {}, hideLoading() {},
    requestPayment: (o) => { calls.requestPayment += 1; opt.cancel ? o.fail({ errMsg: 'requestPayment:fail cancel' }) : o.success({}) },
    cloud: {
      callFunction: async ({ name }) => {
        if (name === 'payOrder') {
          calls.payOrder += 1
          return { result: { success: true, payment: { package: 'prepay_id=wx123', timeStamp: '1', nonceStr: 'a', paySign: 'b' } } }
        }
        if (opt.confirm === 'crash') throw Object.assign(new Error('x'), { errMsg: 'cloud.callFunction:fail Error: errCode: -504002' })
        return { result: opt.confirm === 'paid' ? { success: true } : { success: false, code: 'AWAITING_CALLBACK', pendingConfirm: true } }
      }
    }
  }
  const plain = runModule(S.plain, wx)
  const pending = runModule(S.pending, wx, {}, clock)
  const pay = runModule(paySrc, wx, { 'utils/plainError': plain, './payPending': pending })
  return { calls, pay: () => pay.payForOrder('o1').then((r) => ({ r }), (e) => ({ e })) }
}

async function check(S) {
  const errs = []
  for (const [label, src] of [['business', S.payA], ['feature', S.payB]]) {
    try {
      for (const confirm of ['crash', 'wait']) {
        const store = {}
        const opt = { now: 1e12, confirm }
        const p = phone(S, src, store, opt)
        const first = await p.pay()
        if (!first.r || !first.r.pendingConfirm) errs.push(`P1 ${label}：付款成功、确认${confirm}，应返回「等待确认」`)
        const again = await p.pay()
        if (p.calls.requestPayment !== 1 || p.calls.payOrder !== 1) errs.push(`P1 ${label}：确认${confirm}时再点一次，又唤起了支付（重复扣款）`)
        if (!again.e || again.e.code !== 'PAY_CONFIRMING') errs.push(`P1 ${label}：应提示已付款、等待确认`)
        const reboot = phone(S, src, store, opt)
        await reboot.pay()
        if (reboot.calls.payOrder !== 0) errs.push(`P3 ${label}：重开小程序后又能重复支付`)
        const late = phone(S, src, store, { ...opt, now: 1e12 + 25 * 3600 * 1000 })
        await late.pay()
        if (late.calls.payOrder !== 1) errs.push(`P3 ${label}：一天后记号没有失效`)
        const store2 = {}
        const opt2 = { now: 1e12, confirm }
        const q = phone(S, src, store2, opt2)
        await q.pay()
        opt2.confirm = 'paid'
        const done = await q.pay()
        if (!done.r || !done.r.success || q.calls.requestPayment !== 1) errs.push(`P2 ${label}：到账后应直接成功，不再付一次`)
        if (Object.keys(store2.pay_pending_v1 || {}).length) errs.push(`P2 ${label}：到账后记号没清`)
      }
      const c = phone(S, src, {}, { now: 1e12, confirm: 'wait', cancel: true })
      await c.pay()
      await c.pay()
      if (c.calls.requestPayment !== 2) errs.push(`P2 ${label}：取消支付后应能再付`)
    } catch (e) { errs.push(`P0 ${label} payment.js 跑不起来：${e.message}`) }
  }

  if (S.pending !== S.pendingB) errs.push('P3 两个分包的 payPending.js 不一致')

  // W1
  const w = runModule(S.pending, { getStorageSync: () => ({ o1: Date.now() }), setStorageSync(k, v) { w.saved = v } })
  const states = ['pending_pay', 'fulfilling', 'void'].map((status) => w.payPendingState({ _id: 'o1', status })).join()
  if (states !== 'waiting,waiting,closed') errs.push(`W1 订单状态判断不对：${states}`)
  if (w.payPendingState({ _id: 'o2', status: 'pending_pay' }) !== '') errs.push('W1 没付过的订单也当成等到账')
  if (w.payPendingState({ _id: 'o1', status: 'paid' }) !== '' || !w.saved || w.saved.o1) errs.push('W1 到账后记号没清')
  if (!/if \(expired && payPendingState\(item\) !== 'waiting'\)/.test(S.orders)) errs.push('W1 列表会自动取消已付款等到账的订单')
  if (!/if \(isExpired && payWait !== 'waiting'\)/.test(S.detail)) errs.push('W1 详情会自动取消已付款等到账的订单')
  if (!/if \(!this\.data\.payWait && this\.data\.order\.payExpireTime/.test(S.detail)) errs.push('W1 超时后查不了到账')
  for (const k of ['orders', 'detail']) if (!/resolvePostmark\(\w+, \{\s*payWaiting: /.test(S[k])) errs.push(`W1 ${FILES[k]} 的邮戳仍盖「待付款」`)
  if (!/catchtap="handleCancelOrder" wx:if="\{\{!payWait\}\}"/.test(S.detailWxml)) errs.push('W1 已付款等到账时仍能点取消订单')
  if (!/payWait === 'closed'/.test(S.detailWxml)) errs.push('W1 已付款但订单被关闭时没有提示')

  // E1 / E2
  const RAW = 'callFunction:fail -504002 functions execute fail. requestID 1798, 145 code exit unexpected 更多错误信息请访问：https://docs.cloudbase.net'
  let last = null
  const origin = async () => ({ result: last })
  const wx = { cloud: { callFunction: origin } }
  const P = runModule(S.plain, wx)
  if (P.plainError({ errMsg: RAW }, '加载失败') !== '加载失败' || P.plainError(RAW, '加载失败') !== '加载失败') errs.push('E1 平台原文露给了顾客')
  if (P.plainError(new Error('库存不足'), '加载失败') !== '库存不足') errs.push('E1 自己写的中文提示被盖掉')
  if (P.staffError({ errMsg: RAW }, '加载失败') !== '加载失败（-504002）') errs.push('E1 店员端看不到错误编号')
  P.installPlainCloudMsg()
  last = { success: false, msg: RAW }
  const a = (await wx.cloud.callFunction({})).result
  if (P.isRawText(a.msg) || a.rawMsg !== RAW) errs.push('E2 云函数返回的平台原文没有换掉，或原文没留底')
  last = { success: false, msg: '优惠券已领完' }
  if ((await wx.cloud.callFunction({})).result.msg !== '优惠券已领完') errs.push('E2 中文提示被改了')
  last = { success: true, msg: 'ok' }
  if ((await wx.cloud.callFunction({})).result.msg !== 'ok') errs.push('E2 成功结果被改了')
  if (!/installPlainCloudMsg\(\)/.test(S.app)) errs.push('E2 app.js 没有安装')

  // E3
  const UI = /\b(title|content|\w*(?:Error|Msg|Tip|Text)|msg)\s*:\s*[^,\n]*?\b(?:e|err|error|payErr)\.(?:message|errMsg)\s*\)?\s*(?:\|\||[,}\n])/
  for (const [f, src] of Object.entries(S.pages)) {
    src.split('\n').forEach((line, i) => {
      if (UI.test(line) && !/console\.|\.test\(/.test(line)) errs.push(`E3 ${f}:${i + 1} 把报错原文当提示：${line.trim().slice(0, 90)}`)
    })
  }
  for (const k of ['detail', 'orders', 'product']) if (!/PAY_CONFIRMING/.test(S[k])) errs.push(`E3 ${FILES[k]} 没有接住「已付款，等待确认」`)
  if (!/const pending = !!\(payResult && payResult\.pendingConfirm\);\s*wx\.showToast\(\{ title: pending \?/.test(S.orders)) errs.push('E3 订单列表把「等待确认」说成支付成功')
  if (!/catch \(confirmErr\) \{[\s\S]{0,120}pendingConfirm: true/.test(S.wallet)) errs.push('E3 充值已付款、确认出错时会说成失败')
  return errs
}

async function selftest() {
  const S = loadSources()
  const base = await check(S)
  if (base.length) { console.error('✗ 真源未通过，先修真源：\n  ' + base.join('\n  ')); process.exit(1) }
  const page = (line) => ({ ...S, pages: { ...S.pages, 'pages/x.js': line } })
  const cases = [
    ['付款成功不记号', { ...S, payA: S.payA.replace(/\n\s*markPayPending\(orderId\)/, '') }],
    ['feature 那份不记号', { ...S, payB: S.payB.replace(/\n\s*markPayPending\(orderId\)/, '') }],
    ['有记号仍唤起支付', { ...S, payA: S.payA.replace('if (isPayPending(orderId))', 'if (false)') }],
    ['到账不清记号', { ...S, payA: S.payA.replace(/clearPayPending\(orderId\)/g, 'void 0') }],
    ['记号只在内存', { ...S, pending: S.pending.replace('wx.setStorageSync(KEY, map)', 'void 0') }],
    ['两份记号代码不一致', { ...S, pendingB: S.pendingB.replace('pay_pending_v1', 'other') }],
    ['记号永不过期', { ...S, pending: S.pending.replace('< TTL', '< Infinity') }],
    ['唤起前就记号', { ...S, payA: S.payA.replace("wx.showLoading({ title: '唤起支付…', mask: true })", "markPayPending(orderId)") }],
    ['只看有没有中文', { ...S, plain: S.plain.replace('|| RAW.test(s)', '') }],
    ['店员端丢编号', { ...S, plain: S.plain.replace('code ? `${text}（${code}）` : text', 'text') }],
    ['入口没装', { ...S, app: S.app.replace('installPlainCloudMsg()', 'noop()') }],
    ['成功结果也改', { ...S, plain: S.plain.replace('r.success === false', 'true') }],
    ['页面弹 e.message', page("wx.showToast({ title: e.message || '失败', icon: 'none' })")],
    ['页面弹 errMsg', page("this.setData({ loadError: (err && err.errMsg) || '失败' })")],
    ['列表不接等待确认', { ...S, orders: S.orders.replace(/PAY_CONFIRMING/g, 'X') }],
    ['列表说成支付成功', { ...S, orders: S.orders.replace('title: pending ?', 'title: false ?') }],
    ['列表自动取消已付款的单', { ...S, orders: S.orders.replace("expired && payPendingState(item) !== 'waiting'", 'expired') }],
    ['详情自动取消已付款的单', { ...S, detail: S.detail.replace("isExpired && payWait !== 'waiting'", 'isExpired') }],
    ['等到账仍能取消', { ...S, detailWxml: S.detailWxml.replace(' wx:if="{{!payWait}}"', '') }],
    ['订单被关闭不提示', { ...S, detailWxml: S.detailWxml.replace("payWait === 'closed'", 'false') }],
    ['关闭的单当成照常', { ...S, pending: S.pending.replace("return 'closed'", "return ''") }],
    ['充值确认出错说失败', { ...S, wallet: S.wallet.replace('catch (confirmErr)', 'catch (zzz)') }]
  ]
  let bad = 0
  for (const [name, src] of cases) {
    const ok = (await check(src)).length > 0
    if (!ok) bad += 1
    console.log(`  ${ok ? '✓ 检出' : '✗ 漏检'}注入：${name}`)
  }
  if (bad) { console.error(`✗ 自检失败 ${bad} 条`); process.exit(1) }
  console.log(`✓ 自检通过：${cases.length} 条注入全部检出（只改内存副本）`)
}

if (process.argv.includes('--selftest')) await selftest()
else {
  const errs = await check(loadSources())
  if (errs.length) { console.error('✗ 付款防重复 / 报错说人话未通过：\n  ' + errs.join('\n  ')); process.exit(1) }
  console.log('✓ 付款防重复与报错提示通过（两份 payment.js 真跑，页面无报错原文直出）')
}
