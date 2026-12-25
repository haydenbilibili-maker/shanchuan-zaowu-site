#!/usr/bin/env node
/**
 * ERP 订单/退款台的纯逻辑：收货地址拼接、退款列表合并、北京日期。
 * 用法：node admin/scripts/test-order-desk.mjs [--selftest]
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const UTILS = path.join(ROOT, 'admin/src/utils')
const FILES = ['orderAddress.js', 'refundRows.js', 'timeMs.js']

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
  return Object.assign({}, ...mods)
}

function run(m) {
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
  return failures
}

const MUTATIONS = [
  { name: '不读 region', file: 'orderAddress.js', from: 'if (parts.length) return parts', to: '' },
  { name: '旧拒绝盖住新申请', file: 'refundRows.js', from: "status = approvedForThisRequest ? 'approved' : orderRow.status", to: '' },
  { name: '旧批准算数', file: 'refundRows.js', from: ' && toMs(doc.approvedTime) >= toMs(orderRow.relatedOrder?.refundRequestedAt)', to: '' },
  { name: '忽略订单已退款', file: 'refundRows.js', from: "status = 'refunded'", to: '' },
  { name: '审批单不分先后', file: 'refundRows.js', from: 'decidedAt(doc) >= decidedAt(prev)', to: 'true' },
  { name: '按 UTC 算今天', file: 'timeMs.js', from: 'ms + 8 * 3600 * 1000', to: 'ms' },
]

const base = run(await load())
if (base.length) {
  console.error('✗ ERP 订单台逻辑\n  ' + base.join('\n  '))
  process.exit(1)
}
if (process.argv.includes('--selftest')) {
  const missed = []
  for (const mut of MUTATIONS) if (!run(await load(mut)).length) missed.push(mut.name)
  if (missed.length) {
    console.error('✗ 自检：注入后仍通过：' + missed.join('、'))
    process.exit(1)
  }
  console.log(`✓ 自检：${MUTATIONS.length} 种注入全部被发现`)
} else {
  console.log('✓ ERP 订单台逻辑：地址、退款合并、北京日期')
}
