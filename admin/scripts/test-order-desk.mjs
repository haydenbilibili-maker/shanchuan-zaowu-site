#!/usr/bin/env node
/**
 * ERP 订单/退款台的纯逻辑：收货地址拼接、退款列表合并、北京日期；
 * 发货认快递公司与运单号整理（ERP 与小程序两份同判），微信物流同步时京东编码与重试（真跑 wxExpress，假网络）。
 * 用法：node admin/scripts/test-order-desk.mjs [--selftest]
 */
import fs from 'node:fs'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const UTILS = path.join(ROOT, 'admin/src/utils')
const FILES = ['orderAddress.js', 'refundRows.js', 'timeMs.js', 'shipCarrier.js']
const MP = path.join(ROOT, 'miniprogram')
const CJS = { 'shipHelper.js': path.join(MP, 'subpackages/manager/utils/shipHelper.js'), 'wxExpress.js': path.join(MP, 'cloudfunctions/managerShipOrder/wxExpress.js') }
const nodeRequire = createRequire(import.meta.url)

/** 微信侧假网络：badId=true 时带快递公司编码的请求报错，不带才给 token */
function loadCjs(name, mutate, net) {
  let src = fs.readFileSync(CJS[name], 'utf8')
  if (mutate && mutate.file === name) {
    if (!src.includes(mutate.from)) throw new Error(`注入点不存在：${mutate.name}`)
    src = src.replace(mutate.from, mutate.to)
  }
  const https = { request: (opt, cb) => {
    let body = ''
    return { on() {}, setTimeout() {}, write: (d) => { body += d }, end() {
      const sent = body ? JSON.parse(body) : {}
      net.sent.push(sent)
      const reply = net.answer(sent)
      const h = {}
      cb({ on: (k, f) => { h[k] = f } })
      h.data(JSON.stringify(reply)); h.end()
    } }
  } }
  const m = { exports: {} }
  new Function('module', 'require', src)(m, (p) => (p === 'https' ? https : nodeRequire(p)))
  return m.exports
}

async function load(mutate) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'order-desk-'))
  fs.writeFileSync(path.join(dir, 'package.json'), '{"type":"module"}')
  for (const f of FILES) {
    let src = fs.readFileSync(path.join(UTILS, f), 'utf8')
    if (mutate && mutate.file === f) {
      if (!src.includes(mutate.from)) throw new Error(`注入点不存在：${mutate.name}`)
      src = src.replace(mutate.from, mutate.to)
    }
    fs.writeFileSync(path.join(dir, f), src)
  }
  const mods = await Promise.all(FILES.map((f) => import(pathToFileURL(path.join(dir, f)).href)))
  fs.rmSync(dir, { recursive: true, force: true })
  return Object.assign({ mutate }, ...mods)
}

async function run(m) {
  const failures = []
  const eq = (name, got, want) => {
    if (JSON.stringify(got) !== JSON.stringify(want)) failures.push(`${name}：得到 ${JSON.stringify(got)}，应为 ${JSON.stringify(want)}`)
  }

  eq('下单地址含省市区', m.formatOrderAddress({ region: ['吉林省', '长春市', '朝阳区'], detail: '某路1号' }), '吉林省长春市朝阳区某路1号')
  eq('直辖市不重复', m.formatOrderAddress({ region: ['北京市', '北京市', '西城区'], detail: 'x' }), '北京市西城区x')
  eq('历史 province/city 回落', m.formatOrderAddress({ province: '吉林省', city: '长春市', detail: 'x' }), '吉林省长春市x')
  eq('空地址', m.formatOrderAddress(null), '')

  const order = (status, requestedAt) => ({
    _id: 'order_o1', orderId: 'o1', amount: 100, reason: '新原因', userName: '张**', status: m.mapOrderStatusToRefundStatus(status),
    createTime: requestedAt, _fromOrder: true, _orderStatus: status, relatedOrder: { _id: 'o1', refundRequestedAt: new Date(requestedAt) },
  })
  const one = (docs, orders) => m.mergeRefundRows(docs, orders)[0]

  const again = one([{ _id: 'r1', orderId: 'o1', status: 'rejected', rejectTime: 500, createTime: 100, reason: '旧原因', userName: '' }], [order('refunding', 1000)])
  eq('拒绝后再次申请回到待审', [again.status, again._id, again.reason, again._fromOrder, again.userName], ['pending', 'r1', '新原因', false, '张**'])
  eq('旧批准不算本次', one([{ _id: 'r1', orderId: 'o1', status: 'approved', approvedTime: 500 }], [order('aftersales', 1000)]).status, 'pending')
  eq('本次批准保留', one([{ _id: 'r1', orderId: 'o1', status: 'approved', approvedTime: 2000 }], [order('refunding', 1000)]).status, 'approved')
  eq('订单已退款以订单为准', one([{ _id: 'r1', orderId: 'o1', status: 'approved', approvedTime: 2000 }], [order('refunded', 1000)]).status, 'refunded')
  eq('多张审批单取最近', one([
    { _id: 'r2', orderId: 'o1', status: 'refunded', refundedTime: 3000 },
    { _id: 'r1', orderId: 'o1', status: 'rejected', rejectTime: 500 },
  ], [])._id, 'r2')
  eq('礼赠超时单可执行退款', one([], [order('expired_refunding', 1000)]).status, 'approved')

  // 北京 2026-01-02 07:30 = UTC 前一天 23:30
  eq('清晨仍是当天', m.beijingDate(Date.UTC(2026, 0, 1, 23, 30)), '2026-01-02')

  const helper = loadCjs('shipHelper.js', m.mutate)
  for (const [raw, no, who] of [
    ['JDVA00123456789-1-1-', 'JDVA00123456789', '京东快递'], ['jd0123456789012', 'JD0123456789012', '京东快递'], [' SF1234567890123 ', 'SF1234567890123', '顺丰速运'],
    ['78901234567890', '78901234567890', ''], ['AB-12-34567', 'AB-12-34567', ''],
  ]) {
    eq(`ERP 整理 ${raw}`, [m.normalizeTracking(raw), m.carrierOfTracking(raw)], [no, who])
    eq(`小程序整理 ${raw}`, [helper.normalizeTrackingInput(raw), helper.carrierOfTracking(raw)], [no, who])
  }
  eq('填京东单号自动选京东', helper.trackingPatch('JD0123456789012', { trackingNumber: '' })['tempShip.carrier'], '京东快递')
  eq('手选过的不被盖掉', 'tempShip.carrier' in helper.trackingPatch('JD01234567890123', { trackingNumber: 'JD0123456789012' }), false)
  eq('ERP 可选京东快递', m.ORDER_CARRIERS.includes('京东快递'), true)

  const sync = async (answer) => {
    const net = { sent: [], answer }
    const wx = loadCjs('wxExpress.js', m.mutate, net)
    const cloud = { openapi: { auth: { getAccessToken: async () => ({ access_token: 't' }) } } }
    const order = { _id: 'o1', _openid: 'u', wxTransactionId: 'T1', address: { phone: '13800000000' }, products: [] }
    return { res: await wx.syncWxExpress(cloud, order, { carrier: '京东快递', trackingNumber: 'JDVA00123456789-1-1-' }), sent: net.sent }
  }
  const good = await sync(() => ({ errcode: 0, waybill_token: 'tk' }))
  eq('京东运单同步', [good.res.status, good.res.waybillToken, good.sent.length, good.sent[0].waybill_id, good.sent[0].delivery_id], ['ok', 'tk', 2, 'JDVA00123456789', 'JD'])
  const picky = await sync((b) => (b.delivery_id ? { errcode: 9300001, errmsg: 'invalid delivery' } : { errcode: 0, waybill_token: 'tk' }))
  eq('编码不被接受时按单号再试', [picky.res.status, picky.sent.length], ['ok', 4])
  const closed = await sync(() => ({ errcode: 48001, errmsg: 'api unauthorized' }))
  eq('没开通权限不重试', [closed.res.waybillToken, closed.sent.length], ['', 2])
  return failures
}

const MUTATIONS = [
  { name: '不读 region', file: 'orderAddress.js', from: 'if (parts.length) return parts', to: '' },
  { name: '旧拒绝盖住新申请', file: 'refundRows.js', from: "status = approvedForThisRequest ? 'approved' : orderRow.status", to: '' },
  { name: '旧批准算数', file: 'refundRows.js', from: ' && toMs(doc.approvedTime) >= toMs(orderRow.relatedOrder?.refundRequestedAt)', to: '' },
  { name: '忽略订单已退款', file: 'refundRows.js', from: "status = 'refunded'", to: '' },
  { name: '审批单不分先后', file: 'refundRows.js', from: 'decidedAt(doc) >= decidedAt(prev)', to: 'true' },
  { name: 'ERP 不去包裹号后缀', file: 'shipCarrier.js', from: 'return jd ? jd[1].toUpperCase() : s', to: 'return s' },
  { name: '小程序不认京东', file: 'shipHelper.js', from: "return '京东快递'", to: "return ''" },
  { name: '云端不去包裹号后缀', file: 'wxExpress.js', from: 'return jd ? jd[1].toUpperCase() : s', to: 'return s' },
  { name: '云端丢了京东编码', file: 'wxExpress.js', from: "京东: 'JD',\n  京东物流: 'JD',\n  京东快递: 'JD',", to: '' },
  { name: '编码不认就放弃', file: 'wxExpress.js', from: 'return retry.waybill_token ? retry : res', to: 'return res' },
  { name: '没权限还重试', file: 'wxExpress.js', from: ' || permissionDenied(res)) return res', to: ') return res' },
  { name: '按 UTC 算今天', file: 'timeMs.js', from: 'ms + 8 * 3600 * 1000', to: 'ms' },
]

const base = await run(await load())
if (base.length) {
  console.error('✗ ERP 订单台逻辑\n  ' + base.join('\n  '))
  process.exit(1)
}
if (process.argv.includes('--selftest')) {
  const missed = []
  for (const mut of MUTATIONS) if (!(await run(await load(mut))).length) missed.push(mut.name)
  if (missed.length) {
    console.error('✗ 自检：注入后仍通过：' + missed.join('、'))
    process.exit(1)
  }
  console.log(`✓ 自检：${MUTATIONS.length} 种注入全部被发现`)
} else {
  console.log('✓ ERP 订单台逻辑：地址、退款合并、北京日期、快递识别与京东同步')
}
