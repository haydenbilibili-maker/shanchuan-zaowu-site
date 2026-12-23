/** 上架时只入队。定时器按批次续跑，发送前重新核对在架状态、定金锁与有效候补。 */
const { createHash } = require('crypto')
const { notifyWishlistAvailable } = require('./depositNotify')
const PAGE = 20
const jobs = db => db.collection('wishlist_jobs')

async function enqueueWishlist(db, product, winner) {
  const productId = product._id
  const batch = product.shelfApprovalId || product.shelfApprovedFrom || product.shelfApprovedAt
  if (!batch || !productId) throw new Error('缺少上架批次')
  const id = createHash('sha256').update(JSON.stringify([productId, batch])).digest('hex').slice(0, 32)
  try {
    await jobs(db).add({ data: {
      _id: id, productId, batch, winner: winner || '', cursor: '', attempts: 0,
      sent: 0, skipped: 0, failed: 0, status: 'pending', due: Date.now(), created: Date.now()
    } })
  } catch (e) {
    // 相同审批重入时保留旧进度，不能将已完成的批次重置为待发送。
    const old = await jobs(db).doc(id).get()
    if (!old.data || old.data.productId !== productId) throw e
    return { jobId: id, status: old.data.status }
  }
  return { jobId: id, status: 'pending' }
}

async function processWishlist(db, job) {
  const now = Date.now()
  const lease = now + 90000
  const locked = await jobs(db).where({ _id: job._id, status: 'pending', due: db.command.lte(now) })
    .update({ data: { due: lease } })
  if (!locked.stats.updated) return
  const finish = data => jobs(db).where({ _id: job._id, due: lease }).update({ data })
  try {
    const product = (await db.collection('products').doc(job.productId).get()).data
    const batch = product && (product.shelfApprovalId || product.shelfApprovedFrom || product.shelfApprovedAt)
    if (!product || product.isOffShelf || String(batch) !== String(job.batch)) {
      return finish({ status: 'cancelled' })
    }
    const page = await notifyWishlistAvailable(db, {
      productId: job.productId, productTitle: product.title, batchId: job._id,
      excludeOpenids: [job.winner, product.depositLockOpenid],
      cursor: job.cursor, size: PAGE, created: job.created
    })
    if (!page.success) throw new Error('部分候补未完成')
    return finish({
      status: page.more ? 'pending' : 'done', cursor: page.cursor, due: Date.now(),
      sent: job.sent + page.delivered, skipped: job.skipped + page.skipped, attempts: 0,
      failed: 0
    })
  } catch (e) {
    // 保留本页起点。重放时以批次和接收人去重，五次失败后转人工检查。
    const attempts = job.attempts + 1
    return finish({ status: attempts >= 5 ? 'failed' : 'pending', attempts,
      failed: 1, due: Date.now() + 60000 * Math.pow(2, attempts) })
  }
}

async function sweepWishlist(db) {
  const started = Date.now()
  let pages = 0
  while (pages < 20 && Date.now() - started < 30000) {
    const res = await jobs(db).where({ status: 'pending', due: db.command.lte(Date.now()) })
      .orderBy('due', 'asc').limit(1).get()
    if (!res.data.length) break
    await processWishlist(db, res.data[0])
    pages++
  }
  return { success: true, pages }
}

module.exports = { enqueueWishlist, processWishlist, sweepWishlist }
