// 顾客只读本人养护留言。工单的订单字段由顾客填写，不能据此授权查看订单。
const PAGE = 10
const STATES = ['pending', 'replied', 'resolved', 'archived']
function stamp(value) {
  const n = new Date(value || 0).getTime()
  return Number.isFinite(n) && n > 0 ? n : 0
}
function text(value, length) {
  return typeof value === 'string' ? value.trim().slice(0, length) : ''
}
function publicTicket(row) {
  const id = text(row._id, 128)
  const status = STATES.includes(row.status) ? row.status : 'unknown'
  const message = text(row.message, 500)
  const replies = (Array.isArray(row.replies) ? row.replies : []).slice(-20)
    .filter(item => item && text(item.content, 500))
    .map(item => ({ content: text(item.content, 500), at: stamp(item.at) }))
  const last = text(row.replyContent, 500)
  if (last && !replies.length) replies.push({ content: last, at: stamp(row.repliedAt) })
  return {
    id, status, message, product: text(row.productName, 100), repair: message.startsWith('【修复咨询】'),
    created: stamp(row.createTime), reopened: stamp(row.reopenedAt), resolved: stamp(row.resolveTime),
    archived: stamp(row.archivedAt), replies
  }
}

async function customerTickets(db, openid, event) {
  if (typeof openid !== 'string' || !openid.trim()) return { success: false }
  const where = { _openid: openid, topic: 'specimen_care' }
  const offset = event.offset === undefined ? 0 : event.offset
  if (!Number.isSafeInteger(offset) || offset < 0 || offset > 100000) return { success: false }
  if (event.ticketId !== undefined) {
    if (typeof event.ticketId !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(event.ticketId)) return { success: false }
    where._id = event.ticketId
  } else if (event.pending === true) where.status = 'pending'

  // 内部备注、电话、图片及操作人不进入客户端响应。历史回复逐字段投影。
  let query = db.collection('support_tickets').where(where).field({
    _id: true, _openid: true, topic: true, status: true, message: true, productName: true,
    replies: true, replyContent: true, repliedAt: true, createTime: true,
    resolveTime: true, reopenedAt: true, archivedAt: true
  })
  if (!where._id) query = query.orderBy('createTime', 'desc').orderBy('_id', 'desc').skip(offset)
  const result = await query.limit(where._id ? 1 : PAGE + 1).get()
  if (!Array.isArray(result.data)) throw Error('Invalid ticket response')
  const items = result.data.slice(0, PAGE).filter(row => row && row._openid === openid &&
    row.topic === 'specimen_care' && (!where._id || row._id === where._id) &&
    (!where.status || row.status === where.status)).map(publicTicket)
  return { success: true, data: { kind: 'careTickets', items,
    more: !where._id && result.data.length > PAGE, next: offset + PAGE } }
}
module.exports = { customerTickets }
