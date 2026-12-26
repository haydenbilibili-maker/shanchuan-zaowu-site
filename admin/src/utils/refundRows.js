/**
 * 退款审核列表的合并逻辑（纯函数，便于单测）。
 *
 * 数据有两路：`refunds` 审批单 + 处于退款状态的订单。审批单记录的是「当时的决定」，
 * 订单状态是现状；同一订单可以被拒绝后再次申请，此时旧审批单不得盖住新申请。
 */
import { toMs } from './timeMs.js'

/** 订单侧退款相关状态 */
export const ORDER_REFUND_STATUSES = [
  'refunding',         // 小程序申请退款
  'aftersales',        // 售后中
  'expired_refunding', // 礼赠填址超时，待全额退
  'refund_approved',
  'refund_rejected',
  'refunded',
]

const OPEN_STATUSES = ['refunding', 'aftersales', 'refund_approved', 'expired_refunding']

export function mapOrderStatusToRefundStatus(orderStatus) {
  switch (orderStatus) {
    // 超时单只能全额退、不可拒绝，直接进入待执行
    case 'expired_refunding':
    case 'refund_approved':
      return 'approved'
    case 'refund_rejected':
      return 'rejected'
    case 'refunded':
      return 'refunded'
    default:
      return 'pending'
  }
}

const decidedAt = (doc) =>
  Math.max(toMs(doc.approvedTime), toMs(doc.rejectTime), toMs(doc.refundedTime), toMs(doc.createTime))

/** 合并一张审批单与它对应的订单行 */
export function mergeRefundRow(doc, orderRow) {
  if (!orderRow) return doc
  const live = orderRow._orderStatus
  let status = doc.status
  if (live === 'refunded') {
    status = 'refunded'
  } else if (OPEN_STATUSES.includes(live)) {
    // 订单仍在退款中：只有「本次申请之后」作出的批准才算数，其余一律回到待审
    const approvedForThisRequest =
      doc.status === 'approved' && toMs(doc.approvedTime) >= toMs(orderRow.relatedOrder?.refundRequestedAt)
    status = approvedForThisRequest ? 'approved' : orderRow.status
  }
  const reopened = status === 'pending' && doc.status !== 'pending'
  return {
    ...orderRow,
    ...doc,
    ...(reopened
      ? {
          amount: orderRow.amount,
          refundAmount: orderRow.refundAmount,
          reason: orderRow.reason,
          description: orderRow.description,
          createTime: orderRow.createTime,
        }
      : {}),
    // 审批单不落脱敏联系人（为空），展示时回落到订单
    userName: doc.userName || orderRow.userName,
    contactPhone: doc.contactPhone || orderRow.contactPhone,
    status,
    _fromOrder: false,
    _orderStatus: live,
    relatedOrder: orderRow.relatedOrder,
  }
}

/** 合并两路数据；同一订单有多张审批单时取最近一次决定 */
export function mergeRefundRows(docRows, orderRows) {
  const byKey = new Map()
  for (const row of orderRows || []) byKey.set(row.orderId || row._id, row)
  const latestDoc = new Map()
  for (const doc of docRows || []) {
    const key = doc.orderId || doc._id
    const prev = latestDoc.get(key)
    if (!prev || decidedAt(doc) >= decidedAt(prev)) latestDoc.set(key, doc)
  }
  for (const [key, doc] of latestDoc) byKey.set(key, mergeRefundRow(doc, byKey.get(key)))
  return [...byKey.values()].sort((a, b) => toMs(b.createTime) - toMs(a.createTime))
}
