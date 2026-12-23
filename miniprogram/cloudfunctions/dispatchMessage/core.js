const { orderProductLine, pickMessageProducts, pickPackagePhotos } = require('./orderSummary')
const {
  DEFAULT_TEMPLATES,
  QUEUE_CUSTOMER,
  QUEUE_WORKFLOW,
  resolveMessageQueue
} = require('./templates')

const DEDUPE_HOURS = 24

function renderTemplate(str, vars = {}) {
  if (!str) return ''
  const merged = { relatedId: vars.relatedId || '', ...vars }
  return String(str).replace(/\{\{(\w+)\}\}/g, (_, key) => {
    const val = merged[key]
    return val !== undefined && val !== null ? String(val) : ''
  })
}

async function getTemplate(db, templateCode) {
  try {
    const res = await db.collection('message_templates')
      .where({ templateCode, enabled: true })
      .limit(1)
      .get()
    if (res.data && res.data[0]) return res.data[0]
  } catch (e) {
    // collection may not exist yet
  }
  const def = DEFAULT_TEMPLATES[templateCode]
  if (!def) return null
  return {
    templateCode,
    enabled: true,
    ...def
  }
}

async function checkDedupe(db, dedupeKey) {
  if (!dedupeKey) return false
  const since = new Date(Date.now() - DEDUPE_HOURS * 60 * 60 * 1000)
  try {
    const res = await db.collection('user_messages')
      .where({ dedupeKey })
      .limit(1)
      .get()
    if (!res.data || !res.data.length) return false
    const msg = res.data[0]
    const t = msg.createTime || msg._createTime
    if (!t) return true
    return new Date(t) >= since
  } catch (e) {
    return false
  }
}

async function writeMessage(db, payload) {
  const {
    openid,
    category,
    type,
    title,
    content,
    relatedId = '',
    actionUrl = '',
    icon = '',
    templateCode = '',
    dedupeKey = '',
    campaignId = '',
    queue = QUEUE_CUSTOMER,
    // 需求 10：商品卡（名称 + 图片 + 规格）
    products = [],
    // 发货包装图片（**可选**）：与 products 是**两类东西**，故独立字段。
    // 为什么不塞进 products：商品卡的口径是「名称+图片+规格」，后台/客服看到卡片
    // 会当成「买了什么」；把发货实拍混进去会让订单清单与信里展示对不上。
    photos = []
  } = payload

  const resolvedQueue = resolveMessageQueue({
    queue,
    category,
    eventType: templateCode || type,
    type
  })

  const data = {
    _openid: openid,
    openid,
    recipient: openid,
    category,
    queue: resolvedQueue,
    type,
    title,
    content: content || '',
    relatedId,
    actionUrl,
    icon,
    templateCode: templateCode || type,
    dedupeKey,
    read: false,
    createTime: db.serverDate(),
    _createTime: db.serverDate()
  }
  if (campaignId) data.campaignId = campaignId
  // 需求 10：信件里按「名称 + 图片 + 规格」展示商品。空数组不落字段，
  // 让「没有商品的信」与「有商品的信」在文档层面可区分（前端据 hasProducts 渲染）。
  if (Array.isArray(products) && products.length) data.products = products
  // 发货包装图片（可选）：同样「空数组不落字段」—— 于是**存量消息文档**里
  // 根本没有 photos 键，读到 undefined 与读到 [] 走的是同一个「不渲染」分支。
  if (Array.isArray(photos) && photos.length) data.photos = photos

  // 仅候补回柜通知使用批次级唯一键，覆盖并发与跨日重试。
  const batched = type === 'wishlist_available' && /:[a-f0-9]{32}$/.test(relatedId)
  if (batched) data._id = require('crypto').createHash('sha256').update(dedupeKey).digest('hex').slice(0, 32)
  let addRes
  try {
    addRes = await db.collection('user_messages').add({ data })
  } catch (e) {
    if (!batched) throw e
    const old = await db.collection('user_messages').doc(data._id).get()
    if (!old.data || old.data.dedupeKey !== dedupeKey) throw e
    return data._id
  }

  try {
    await db.collection('notification_logs').add({
      data: {
        recipient: openid,
        channel: campaignId ? 'inapp_campaign' : 'inapp',
        queue: resolvedQueue,
        category,
        type,
        templateCode: templateCode || type,
        title,
        content: content || '',
        relatedId,
        actionUrl,
        dedupeKey,
        campaignId: campaignId || '',
        status: 'success',
        sentAt: db.serverDate(),
        read: false
      }
    })
  } catch (logErr) {
    console.warn('notification_logs write failed:', logErr)
  }

  return addRes._id
}

async function dispatch(db, options) {
  const {
    eventType,
    openid,
    relatedId = '',
    vars = {},
    skipDedupe = false,
    title: overrideTitle,
    content: overrideContent,
    actionUrl: overrideActionUrl,
    category: overrideCategory,
    queue: overrideQueue,
    campaignId = '',
    photos: overridePhotos
  } = options

  if (!openid || !eventType) {
    return { success: false, msg: '缺少 openid 或 eventType' }
  }

  const template = await getTemplate(db, eventType)
  if (!template && !overrideTitle) {
    return { success: false, msg: `未知模板: ${eventType}` }
  }

  const mergedVars = { relatedId, ...vars }
  // 订单类消息：由 order.products 自动派生「名称（规格·工艺·装裱）」摘要，
  // 模板中用 {{productLine}} 引用；调用方只需把 order.products 传进 vars。
  if (mergedVars.productLine === undefined && Array.isArray(vars.products)) {
    mergedVars.productLine = orderProductLine(vars.products, {
      fallback: vars.productNames || '藏品订单'
    })
  }
  // 需求 10：同步裁出「名称 + 图片 + 规格」商品卡并落库，供信件详情页渲染。
  // 放在 dispatch 里统一做，各调用方只需把 order.products 传进 vars，无需各自裁剪。
  const messageProducts = pickMessageProducts(vars.products)
  // 发货包装图片（可选）：与商品卡同一处归一化，避免两条写路径（私信文档 / 订单文档）
  // 各写一份而漂移成「信里有图、订单详情里没有」。
  // 取值优先级：调用方的顶层 `photos` → vars.photos（老调用方把变量一股脑塞进 vars）。
  const messagePhotos = pickPackagePhotos(
    overridePhotos === undefined ? vars.photos : overridePhotos
  )
  const title = overrideTitle || renderTemplate(template.titleTemplate, mergedVars)
  const content = overrideContent !== undefined
    ? overrideContent
    : renderTemplate(template.contentTemplate, mergedVars)
  const actionUrl = overrideActionUrl !== undefined
    ? overrideActionUrl
    : renderTemplate(template.actionUrlTemplate || '', mergedVars)
  const category = overrideCategory || (template && template.category) || 'system'
  const type = eventType
  const queue = resolveMessageQueue({
    queue: overrideQueue || (template && template.queue),
    category,
    eventType,
    type
  })

  const dedupeKey = campaignId
    ? `campaign:${campaignId}:${openid}`
    : `${eventType}:${relatedId}:${openid}`

  if (!skipDedupe && !campaignId) {
    const dup = await checkDedupe(db, dedupeKey)
    if (dup) {
      return { success: true, skipped: true, reason: 'dedupe' }
    }
  }

  if (!title) {
    return { success: false, msg: '消息标题为空' }
  }

  const messageId = await writeMessage(db, {
    openid,
    category,
    queue,
    type,
    title,
    content,
    relatedId,
    actionUrl,
    templateCode: eventType,
    dedupeKey,
    campaignId,
    // 需求 10：商品卡随信落库
    products: messageProducts,
    // 发货包装图片（可选）随信落库
    photos: messagePhotos
  })

  return { success: true, messageId, dedupeKey, queue }
}

module.exports = {
  renderTemplate,
  getTemplate,
  checkDedupe,
  writeMessage,
  dispatch,
  DEFAULT_TEMPLATES,
  QUEUE_CUSTOMER,
  QUEUE_WORKFLOW,
  resolveMessageQueue
}
