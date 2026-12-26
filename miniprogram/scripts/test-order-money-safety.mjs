#!/usr/bin/env node
/**
 * 订单资金安全守卫（2026-12-26 稳定期审计 P0）
 *
 * 真跑 manageStoredValue / payOrder / confirmPayment / payCallback / refundOrder / confirmOrderReceipt 真源
 * （临时副本 + 桩 wx-server-sdk + 内存库；云函数互调按平台形态把 SOURCE 记成 "wx_client,scf"）。
 *   M1  买家直调 creditRefundForOrder：拒绝，钱包余额不变
 *   M2  全额钱包扣款 → 自己回账 → 确认支付：不得发货
 *   M3  回账 × 确认支付并发（随机交错）：要么「付款成功且钱已扣」，要么「未付款且钱已退」
 *   M4  回账连点并发：只退一次
 *   M5  回账中断（停在 refunding）后重新支付：不得复用旧扣款白拿
 *   M6  换过三次单号后，最早那张预支付单付款成功：订单仍能找回并履约，退款用实际付款单号
 *   M7  两张预支付单都付款：首笔凭据保留，多付的一笔留痕待人工退回
 *   M8  微信退款返回体为 FAIL：订单不得改成已退款，库存不加回
 *   M9  退款并发执行：微信只退一次、库存只加回一次、钱包只入账一次
 *   M10 退款重试沿用同一退款单号
 *   M11 店长直调带 _fromApproval：仍须走超管审批
 *   M12 确认收货与售后申请交错：售后状态不得被改回已签收
 *
 * 用法：node miniprogram/scripts/test-order-money-safety.mjs [--selftest]
 */
import { cpSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'

const FN_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../cloudfunctions')
const FNS = ['manageStoredValue', 'payOrder', 'confirmPayment', 'payCallback', 'refundOrder', 'confirmOrderReceipt']
const require = createRequire(import.meta.url)

const SDK = `
const S = () => global.__OMS
const { AsyncLocalStorage } = require('node:async_hooks')
const als = global.__OMS_ALS = global.__OMS_ALS || new AsyncLocalStorage()
const clone = (x) => (x === undefined ? undefined : structuredClone(x))
const CMD = (op) => (v) => ({ __op: op, v })
async function tick() {
  const n = S().rand ? Math.floor(S().rand() * 4) : 0
  for (let i = 0; i < n; i++) await new Promise((r) => setImmediate(r))
}
function test(got, want) {
  if (want && want.__op) {
    const v = want.v
    switch (want.__op) {
      case 'exists': return (got !== undefined) === v
      case 'in': return v.indexOf(got) !== -1
      case 'neq': return got !== v
      case 'gte': return got >= v
      case 'gt': return got > v
      case 'lt': return got < v
      case 'lte': return got <= v
      default: throw new Error('桩未实现查询 ' + want.__op)
    }
  }
  return Array.isArray(got) ? got.indexOf(want) !== -1 : got === want
}
function match(doc, cond) {
  if (cond && cond.__op === 'or') return cond.v.some((c) => match(doc, c))
  return Object.keys(cond || {}).every((k) => test(k.split('.').reduce((o, p) => (o == null ? undefined : o[p]), doc), cond[k]))
}
function resolveVal(v) {
  if (v && v.__op === 'serverDate') return new Date()
  if (Array.isArray(v)) return v.map(resolveVal)
  if (v && typeof v === 'object' && !(v instanceof Date)) {
    if (v.__op) throw new Error('桩未实现写入 ' + v.__op)
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, resolveVal(x)]))
  }
  return v
}
function patch(doc, data) {
  for (const [k, v] of Object.entries(data || {})) {
    if (typeof v === 'function') continue // 真 SDK 会忽略函数值：_.remove 漏写括号 = 什么都没改
    const parts = k.split('.')
    let o = doc
    for (const p of parts.slice(0, -1)) o = o[p] = o[p] || {}
    const last = parts[parts.length - 1]
    if (v && v.__op === 'remove') delete o[last]
    else if (v && v.__op === 'inc') o[last] = (o[last] || 0) + v.v
    else if (v && v.__op === 'push') o[last] = (o[last] || []).concat(v.v)
    else o[last] = resolveVal(v)
  }
}
const list = (name) => (S().db[name] = S().db[name] || [])
function query(name, conds) {
  const rows = () => list(name).filter((d) => conds.every((c) => match(d, c)))
  let cap = Infinity
  const api = {
    where: (c) => query(name, conds.concat([c])), orderBy: () => api, field: () => api, skip: () => api,
    limit: (n) => { cap = n; return api },
    get: async () => { await tick(); return { data: clone(rows().slice(0, cap)) } },
    count: async () => { await tick(); return { total: rows().length } },
    update: async ({ data }) => { await tick(); const r = rows(); r.forEach((d) => patch(d, data)); return { stats: { updated: r.length } } },
    remove: async () => ({ stats: { removed: 0 } })
  }
  return api
}
const command = { remove: () => ({ __op: 'remove' }), eq: (v) => v }
for (const op of ['exists', 'in', 'neq', 'inc', 'gt', 'gte', 'lt', 'lte', 'or', 'push', 'and', 'set']) command[op] = CMD(op)
const db = {
  command, serverDate: () => ({ __op: 'serverDate' }), createCollection: async () => ({}),
  collection: (name) => Object.assign(query(name, []), {
    doc: (id) => ({
      get: async () => { await tick(); const d = list(name).find((r) => r._id === id); if (!d) throw new Error('document not exists'); return { data: clone(d) } },
      update: async ({ data }) => { await tick(); if (S().hook) await S().hook(name, data); const d = list(name).find((r) => r._id === id); if (d) patch(d, data); return { stats: { updated: d ? 1 : 0 } } },
      set: async () => ({}), remove: async () => ({})
    }),
    add: async ({ data }) => { await tick(); const _id = data._id || name + '_' + (list(name).length + 1); list(name).push(Object.assign({ _id }, resolveVal(clone(data)))); return { _id } }
  })
}
module.exports = {
  DYNAMIC_CURRENT_ENV: 'x', init() {}, database: () => db,
  getWXContext: () => als.getStore() || { OPENID: '', SOURCE: '' },
  callFunction: async ({ name, data }) => {
    await tick()
    const fn = S().fns[name]
    if (!fn) return { result: { success: true } }
    const ctx = als.getStore() || {}
    return { result: await als.run({ OPENID: '', FROM_OPENID: ctx.OPENID || '', SOURCE: (ctx.SOURCE || '') + ',scf' }, () => fn(clone(data))) }
  },
  cloudPay: {
    unifiedOrder: async (req) => { S().unified.push(req); return { returnCode: 'SUCCESS', resultCode: 'SUCCESS', payment: { package: 'prepay_id=wx123456', timeStamp: '1', nonceStr: 'n', paySign: 's' } } },
    refund: async (req) => { await tick(); S().refunds.push(req); return S().refundReply || { returnCode: 'SUCCESS', resultCode: 'SUCCESS' } }
  },
  openapi: new Proxy({}, { get: () => new Proxy({}, { get: () => async () => ({}) }) })
}`

function materialize(mutation) {
  const base = mkdtempSync(join(tmpdir(), 'order-money-'))
  const fns = {}
  for (const fn of FNS) {
    const dir = join(base, fn)
    cpSync(join(FN_ROOT, fn), dir, { recursive: true, filter: (p) => !p.includes('node_modules') })
    if (mutation && mutation.fns.includes(fn)) {
      const f = join(dir, mutation.file)
      const src = readFileSync(f, 'utf8')
      if (!src.includes(mutation.from)) throw new Error(`注入失败（锚点不存在）：${mutation.name}`)
      writeFileSync(f, src.replace(mutation.from, mutation.to))
    }
    writeFileSync(join(dir, 'package.json'), '{"type":"commonjs"}')
    mkdirSync(join(dir, 'node_modules/wx-server-sdk'), { recursive: true })
    writeFileSync(join(dir, 'node_modules/wx-server-sdk/index.js'), SDK)
    fns[fn] = require(join(dir, 'index.js')).main
  }
  return { base, fns }
}

const BUYER = 'buyer_openid_0001'
const MANAGER = 'manager_openid_01'
function rng(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), a | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

let fns = null
function reset(order = {}, { seed = 0, balance = 10000 } = {}) {
  global.__OMS = {
    db: {
      orders: [{
        _id: 'o1', _openid: BUYER, orderNo: 'ORD0', status: 'pending_pay', totalPrice: 100, storeId: 's1',
        payExpireTime: new Date(Date.now() + 25 * 60e3), products: [{ id: 'p1', title: '蝶标本', count: 1, price: 100 }],
        stockHeld: true, stockHoldItems: [{ productId: 'p1', skuId: '', count: 1 }], address: { name: '甲', phone: '13800000000' },
        ...order
      }],
      products: [{ _id: 'p1', title: '蝶标本', stock: 0, soldCount: 0 }],
      stored_value_accounts: [{ _id: 'a1', openid: BUYER, _openid: BUYER, status: 'active', principalFen: balance, bonusFen: 0, availableFen: balance, version: 1 }],
      stored_value_ledgers: [], content_display_flags: [{ _id: 'f1', status: 'active', showStoredValue: true }],
      staff_members: [{ _id: 'm1', openid: MANAGER, role: 'manager', status: 'active', storeIds: ['s1'], storeId: 's1' }],
      users: [{ _id: 'u1', _openid: BUYER }], approval_requests: []
    },
    fns, unified: [], refunds: [], refundReply: null, hook: null, rand: seed ? rng(seed) : null
  }
}
const D = () => global.__OMS.db
const O = () => D().orders[0]
const bal = () => D().stored_value_accounts[0].availableFen
const as = (openid, source, fn, data) => global.__OMS_ALS.run({ OPENID: openid, SOURCE: source }, async () => {
  try { return await fns[fn](data) } catch (e) { return { __thrown: String(e && e.message) } }
})
const buyer = (fn, data) => as(BUYER, 'wx_client', fn, data)
const callback = (outTradeNo, transactionId, totalFee = 10000) =>
  as(BUYER, '', 'payCallback', { returnCode: 'SUCCESS', resultCode: 'SUCCESS', outTradeNo, transactionId, totalFee })
const admin = (data) => as('', '', 'refundOrder', { orderId: 'o1', adminOpsKey: 'ops', ...data })
const wallet = (action) => buyer('manageStoredValue', { action, orderId: 'o1' })
const PAID = ['paid', 'ready_pickup', 'shipped', 'received', 'paid_awaiting_address']

async function runAll() {
  const out = []
  const rec = (id, checks) => out.push({ id, bad: checks.filter(([ok]) => !ok).map(([, m]) => m) })

  reset({ useWalletPay: true })
  await buyer('payOrder', { orderId: 'o1' }); await buyer('confirmPayment', { orderId: 'o1' })
  { const paid = O().status; const before = bal(); const r = await wallet('creditRefundForOrder')
    rec('M1 买家直调退回钱包', [[paid === 'paid' && before === 0, `前置付款未完成（${paid}，余额 ${before}）`], [r.success === false, `应拒绝，实为 ${JSON.stringify(r)}`], [bal() === before, `余额 ${before} → ${bal()}`]]) }

  reset({ useWalletPay: true })
  { await buyer('payOrder', { orderId: 'o1' }); const r = await wallet('refundWalletForOrder'); await buyer('confirmPayment', { orderId: 'o1' })
    rec('M2 回账后再确认支付', [[r.success && bal() === 10000, `回账应成功，余额 ${bal()} ${JSON.stringify(r)}`], [O().status === 'pending_pay', `订单被履约为 ${O().status}`]])
    await buyer('payOrder', { orderId: 'o1' }); await buyer('confirmPayment', { orderId: 'o1' })
    rec('M2b 回账后重新支付仍可正常付款', [[O().status === 'paid', `状态 ${O().status}`], [bal() === 0, `余额 ${bal()}`]]) }

  { const bad = []
    for (let i = 1; i <= 60; i++) {
      reset({ useWalletPay: true }); await buyer('payOrder', { orderId: 'o1' }); global.__OMS.rand = rng(i)
      await Promise.all([wallet('refundWalletForOrder'), buyer('confirmPayment', { orderId: 'o1' })])
      const paid = PAID.includes(O().status)
      if (!((paid && bal() === 0) || (!paid && bal() === 10000))) bad.push([false, `seed ${i}：${O().status} 余额 ${bal()}`])
    }
    rec('M3 回账 × 确认支付并发 60 轮', bad.slice(0, 3)) }

  { const bad = []
    for (let i = 1; i <= 40; i++) {
      reset({ useWalletPay: true }); await buyer('payOrder', { orderId: 'o1' }); global.__OMS.rand = rng(i)
      await Promise.all([1, 2, 3, 4].map(() => wallet('refundWalletForOrder')))
      if (bal() !== 10000) bad.push([false, `seed ${i}：余额 ${bal()}（应 10000）`])
    }
    rec('M4 回账连点并发 40 轮', bad.slice(0, 3)) }

  reset({ useWalletPay: true })
  { await buyer('payOrder', { orderId: 'o1' })
    Object.assign(O(), { walletDebitStatus: 'refunding', walletRefundClaim: 1, walletRefundStartedAt: new Date(Date.now() - 5 * 60e3) })
    D().stored_value_accounts[0].availableFen = D().stored_value_accounts[0].principalFen = 10000
    D().stored_value_ledgers.push({ _id: 'x', openid: BUYER, amountFen: 10000, idempotencyKey: 'order_pay_refund:o1:1' })
    await buyer('payOrder', { orderId: 'o1' }); await buyer('confirmPayment', { orderId: 'o1' })
    rec('M5 回账中断后重新支付', [[O().status === 'paid' && bal() === 0, `状态 ${O().status} 余额 ${bal()}（应 paid / 0）`]]) }

  reset()
  { for (let i = 0; i < 3; i++) await buyer('payOrder', { orderId: 'o1' })
    const first = global.__OMS.unified[0].outTradeNo; const r = await callback(first, 'TX1')
    const st = O().status; O().status = 'refunding'; await admin({})
    const ref = global.__OMS.refunds[0] || {}
    rec('M6 旧预支付单付款找回订单', [[r.errcode === 0 && st === 'paid', `状态 ${st}`], [O().status === 'refunded', `退款后 ${O().status}`], [ref.outTradeNo === first, `退款单号用了 ${ref.outTradeNo}（应 ${first}）`]]) }

  reset()
  { await buyer('payOrder', { orderId: 'o1' }); await buyer('payOrder', { orderId: 'o1' })
    const [a, b] = global.__OMS.unified.map((u) => u.outTradeNo)
    await callback(b, 'TX_B'); await callback(a, 'TX_A'); await callback(a, 'TX_A')
    rec('M7 两张预支付单都付款', [[O().wxTransactionId === 'TX_B' && O().paidOutTradeNo === b, '首笔凭据被覆盖'], [(O().duplicatePayments || []).length === 1 && O().manualRefundRequired === true, `重复付款留痕 ${JSON.stringify(O().duplicatePayments)}`]]) }

  const paidWx = { status: 'refunding', wxPayMode: 'wechat', wxTransactionId: 'T', orderNo: 'ORDX1', paidOutTradeNo: 'ORDX1' }
  reset(paidWx)
  { global.__OMS.refundReply = { returnCode: 'SUCCESS', resultCode: 'FAIL', errCodeDes: '商户余额不足' }
    const r = await admin({}); const st = O().status; const stock = D().products[0].stock
    global.__OMS.refundReply = null; const r2 = await admin({}); const [x, y] = global.__OMS.refunds
    rec('M8 微信未受理退款', [[r.success === false && st === 'refunding' && stock === 0, `返回 ${JSON.stringify(r)}，状态 ${st}，库存 ${stock}`], [r2.success && O().status === 'refunded', `重试后 ${JSON.stringify(r2)}`]])
    rec('M10 退款重试沿用同一单号', [[x && y && x.outRefundNo === y.outRefundNo, `${x && x.outRefundNo} / ${y && y.outRefundNo}`]]) }

  { const bad = []
    for (let i = 1; i <= 40; i++) {
      reset({ ...paidWx, walletPaidFen: 3000, walletDebitStatus: 'consumed', paymentBreakdown: { totalFen: 10000, walletPayFen: 3000, wxpayFen: 7000, attempt: 1 } }, { balance: 0, seed: i })
      await Promise.all([admin({}), admin({}), admin({})])
      const n = global.__OMS.refunds.length
      if (n !== 1 || D().products[0].stock !== 1 || bal() !== 3000) bad.push([false, `seed ${i}：微信退 ${n} 次，库存 ${D().products[0].stock}，钱包 ${bal()}`])
    }
    rec('M9 退款并发 40 轮', bad.slice(0, 3)) }

  reset(paidWx)
  { const r = await as(MANAGER, 'wx_client', 'refundOrder', { orderId: 'o1', _fromApproval: true })
    rec('M11 店长直调伪造已审批', [[r.pendingApproval === true && !global.__OMS.refunds.length, `应进入审批，实为 ${JSON.stringify(r)}`]]) }

  { const bad = []
    for (let i = 1; i <= 40; i++) {
      reset({ status: 'shipped' }, { seed: i })
      const [a, b] = await Promise.all([buyer('confirmOrderReceipt', { orderId: 'o1' }), buyer('refundOrder', { orderId: 'o1', action: 'request', unboxVideoFileId: 'cloud://v' })])
      const want = b.success ? 'aftersales' : 'received'
      if (O().status !== want || !(a.success || b.success)) bad.push([false, `seed ${i}：状态 ${O().status}（应 ${want}）`])
    }
    rec('M12 确认收货 × 申请售后 40 轮', bad.slice(0, 3)) }
  return out
}

const BOTH = ['confirmPayment', 'payCallback']
const MUTATIONS = [
  { name: '退回钱包允许小程序直调', fns: ['manageStoredValue'], file: 'index.js', from: 'if (!keyOk && !isInternalSource())', to: 'if (false)', hit: 'M1' },
  { name: '确认支付只看 wxPayMode 且回账不清标记', fns: ['confirmPayment'], file: 'index.js', from: 'const hasWalletFullPay =\n', to: 'const hasWalletFullPay = Number(order.walletDebitAttempt) > 0 ||\n', hit: 'M2' },
  { name: '抢占履约不看钱包扣款是否仍在', fns: BOTH, file: 'fulfillOrder.js', from: '...(extraWhere || {}),', to: '', hit: 'M3' },
  { name: '回账不占位', fns: ['manageStoredValue'], file: 'index.js', from: 'const claimed = await claimWalletRefund(orderId, order)', to: 'const claimed = true', hit: 'M4' },
  { name: '回账中断时直接复用旧扣款', fns: ['manageStoredValue'], file: 'index.js', from: "if (order.walletDebitStatus === 'refunding') {\n    if (event._afterRefund)", to: 'if (false) {\n    if (event._afterRefund)', hit: 'M5' },
  { name: '换单号不留历史', fns: ['payOrder'], file: 'index.js', from: 'outTradeNoHistory: _.push([orderNo]),', to: '', hit: 'M6' },
  { name: '退款用当前单号', fns: ['refundOrder'], file: 'index.js', from: 'const paidOutTradeNo = order.paidOutTradeNo || order.orderNo', to: 'const paidOutTradeNo = order.orderNo', hit: 'M6' },
  { name: '重复付款覆盖首笔凭据', fns: ['payCallback'], file: 'index.js', from: 'if (transactionId && order.wxTransactionId && ', to: 'if (false && ', hit: 'M7' },
  { name: '不看微信退款返回体', fns: ['refundOrder'], file: 'index.js', from: 'if (!wxRefundResult || failed) {', to: 'if (false) {', hit: 'M8' },
  { name: '退款执行不占位', fns: ['refundOrder'], file: 'index.js', from: 'if (!claim || !claim.stats || claim.stats.updated !== 1) {', to: 'if (false) {', hit: 'M9' },
  { name: '退款单号带时间戳', fns: ['refundOrder'], file: 'index.js', from: '${wxRefundFen}`.slice(0, 32)', to: '${process.hrtime.bigint()}`.slice(0, 32)', hit: 'M10' },
  { name: '信任客户端自带的已审批标记', fns: ['refundOrder'], file: 'index.js', from: '!!(event && event._fromApproval) && isNonClientSource()', to: '!!(event && event._fromApproval)', hit: 'M11' },
  { name: '确认收货无条件写', fns: ['confirmOrderReceipt'], file: 'index.js', from: "where({ _id: orderId, status: 'shipped' })", to: 'where({ _id: orderId })', hit: 'M12' }
]

async function runOnce(mutation) {
  const real = { warn: console.warn, error: console.error, log: console.log, st: global.setTimeout }
  console.warn = console.error = console.log = () => {}
  global.setTimeout = (fn, ms, ...a) => real.st(fn, Math.ceil((Number(ms) || 0) / 100), ...a)
  const m = materialize(mutation)
  fns = m.fns
  try { return await runAll() } finally {
    Object.assign(console, { warn: real.warn, error: real.error, log: real.log })
    global.setTimeout = real.st
    rmSync(m.base, { recursive: true, force: true })
  }
}

Object.assign(process.env, { WX_PAY_SUB_MCH_ID: '1234567890', ADMIN_OPS_KEY: 'ops' })
for (const k of ['ALLOW_MOCK_PAY', 'STORED_VALUE_CALLBACK_KEY', 'PAY_CALLBACK_INTERNAL_KEY']) delete process.env[k]

if (process.argv.includes('--selftest')) {
  let miss = 0
  for (const mu of MUTATIONS) {
    const red = (await runOnce(mu)).filter((r) => r.bad.length).map((r) => r.id.split(' ')[0])
    const ok = red.includes(mu.hit)
    if (!ok) miss++
    console.log(`${ok ? '✓' : '✗'} ${mu.name} → ${red.join(',') || '未检出'}`)
  }
  console.log(miss ? `\n✗ ${miss} 条注入未检出` : `\n✓ ${MUTATIONS.length} 条注入全部检出`)
  process.exit(miss ? 1 : 0)
}
const results = await runOnce(null)
for (const r of results) console.log(`${r.bad.length ? '✗' : '✓'} ${r.id}${r.bad.length ? '\n    · ' + r.bad.join('\n    · ') : ''}`)
const badN = results.filter((r) => r.bad.length).length
console.log(badN ? `\n✗ ${badN} 个场景不通过` : `\n✓ 订单资金安全：${results.length} 个场景全部通过`)
process.exit(badN ? 1 : 0)
