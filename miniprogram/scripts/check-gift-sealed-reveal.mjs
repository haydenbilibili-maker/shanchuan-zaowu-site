#!/usr/bin/env node
/**
 * 礼赠 · 送达后揭晓守卫（2026-12-05，参照微信「送礼物」：礼物送达前对受礼人隐藏商品详情）
 *
 * 规则：送达前，受礼人在任何入口都只看到「待揭晓礼物」，看不到藏品名 / 图 / 学名 / 价格 / 包装实拍；
 *       送达（订单状态 received，或门店自提已核销）后照常揭晓；送礼人始终看完整信息。
 *
 * 用**真源码** + 桩数据库跑 manageGift（不联网、不写盘）：
 *   A getShare（礼笺页）：受礼人送达前只拿到占位，出参里搜不到真实藏品名 / 图 / 学名 / 商品 id；
 *     送达后揭晓；送礼人始终完整；门店自提核销前「到店领取时揭晓」、核销后揭晓
 *   B listMine（我的礼赠 · 收到的）：送达前占位；送出的照常
 *   C listReceivedOrders（订单列表合并的受礼单）：送达前去掉藏品明细与包装实拍
 *   D 客户端口径：business/utils/giftReveal.js 与云函数的「已送达」状态集逐项一致；订单详情受礼人送达前用占位、清空包装实拍、点藏品不跳详情
 *   E 其它出口：受礼人的「已启程」站内信不带藏品名 / 包装实拍 / 店长备注；礼赠物流轨迹只写通用物品名；
 *     礼笺分享卡（成功页 / 订单详情）不画藏品图，改画封缄占位（三份副本一致）
 *   F 页面：领取页封缄卡排在真藏品卡之前；我的礼赠 / 订单列表 / 订单详情都有封缄占位；送礼页写明规则
 *
 * 用法：node miniprogram/scripts/check-gift-sealed-reveal.mjs [--selftest]
 * --selftest：对真源做**内存注入**（不改文件），每条注入都必须被检出。
 */
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadCjsModule } from './lib/cjs-loader.mjs'

const NODE_CRYPTO = createRequire(import.meta.url)('crypto')
const HERE = dirname(fileURLToPath(import.meta.url))
const MP = resolve(HERE, '..')
const P = {
  gift: resolve(MP, 'cloudfunctions/manageGift/index.js'),
  ship: resolve(MP, 'cloudfunctions/managerShipOrder/index.js'),
  wxExpress: resolve(MP, 'cloudfunctions/managerShipOrder/wxExpress.js'),
  reveal: resolve(MP, 'subpackages/business/utils/giftReveal.js'),
  orderDetailJs: resolve(MP, 'subpackages/business/order-detail/index.js'),
  orderDetailWxml: resolve(MP, 'subpackages/business/order-detail/index.wxml'),
  ordersWxml: resolve(MP, 'subpackages/business/orders/index.wxml'),
  receiveWxml: resolve(MP, 'subpackages/feature/gift/receive/index.wxml'),
  receiveJs: resolve(MP, 'subpackages/feature/gift/receive/index.js'),
  myGiftsWxml: resolve(MP, 'subpackages/feature/gift/my-gifts/index.wxml'),
  composeWxml: resolve(MP, 'subpackages/feature/gift/compose/index.wxml'),
  successJs: resolve(MP, 'subpackages/feature/gift/success/index.js'),
  shareCard: resolve(MP, 'subpackages/feature/gift/giftShareCard.js'),
  shareCardMgr: resolve(MP, 'subpackages/manager/utils/giftShareCard.js')
}

const SELFTEST = process.argv.includes('--selftest')
let INJECT = null
function transform(file, src) {
  if (!INJECT || INJECT.file !== file) return src
  if (!src.includes(INJECT.find)) throw new Error(`注入锚点失效：${INJECT.name}`)
  return src.split(INJECT.find).join(INJECT.replace)
}
const read = (file) => transform(file, readFileSync(file, 'utf8'))
const load = (file, opts = {}) => loadCjsModule(file, { transform, ...opts })

// ---------------------------------------------------------------- 桩数据库
const _ = {
  in: (v) => ({ $op: 'in', v }),
  neq: (v) => ({ $op: 'neq', v }),
  exists: (v) => ({ $op: 'exists', v }),
  lte: (v) => ({ $op: 'lte', v }),
  gte: (v) => ({ $op: 'gte', v }),
  or: (...list) => ({ $op: 'or', v: list.flat() }),
  remove: () => ({ $op: 'remove' }),
  set: (v) => v
}
const pick = (doc, path) => path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), doc)
function cond(val, c) {
  if (c && c.$op === 'in') return c.v.some((x) => (x === null ? val == null : x === val))
  if (c && c.$op === 'neq') return val !== c.v
  if (c && c.$op === 'exists') return (val !== undefined) === c.v
  if (c && c.$op === 'or') return c.v.some((x) => cond(val, x))
  if (c && (c.$op === 'lte' || c.$op === 'gte')) return true
  return val === c
}
const match = (doc, where) => (where && where.$op === 'or'
  ? where.v.some((w) => match(doc, w))
  : Object.entries(where || {}).every(([k, c]) => cond(pick(doc, k), c)))
function makeDb(seed = {}) {
  const store = {}
  for (const [k, rows] of Object.entries(seed)) store[k] = rows.map((r) => JSON.parse(JSON.stringify(r)))
  const col = (name) => {
    store[name] = store[name] || []
    const rows = store[name]
    const query = (where, lim) => ({
      where: (w) => query(w, lim),
      orderBy: () => query(where, lim),
      limit: (n) => query(where, n),
      skip: () => query(where, lim),
      field: () => query(where, lim),
      async get() {
        let list = rows.filter((r) => match(r, where))
        if (lim) list = list.slice(0, lim)
        return { data: list.map((r) => JSON.parse(JSON.stringify(r))) }
      },
      async count() { return { total: rows.filter((r) => match(r, where)).length } },
      async update() { return { stats: { updated: 0 } } }
    })
    return {
      ...query(null, 0),
      doc: (id) => ({
        async get() {
          const r = rows.find((x) => x._id === id)
          if (!r) throw new Error('document not exist')
          return { data: JSON.parse(JSON.stringify(r)) }
        },
        async update() { return { stats: { updated: 0 } } },
        async set() { return { _id: id } }
      }),
      async add({ data }) { rows.push(data); return { _id: 'x' } }
    }
  }
  return { store, db: { collection: col, command: _, serverDate: () => new Date() } }
}

// ---------------------------------------------------------------- 夹具
const GIVER = 'o_giver'
const RECV = 'o_recv'
const SECRET = { title: '光明女神闪蝶', image: 'cloud://env/prod/morpho.jpg', latinName: 'Morpho helena', productId: 'p_morpho' }
const product = { id: SECRET.productId, productId: SECRET.productId, title: SECRET.title, image: SECRET.image, latinName: SECRET.latinName, price: 680, count: 2 }
const order = (id, status, meta = {}, over = {}) => ({
  _id: id, _openid: GIVER, openid: GIVER, source: 'gift', orderNo: `NO_${id}`, status, products: [product],
  totalPrice: 1360, paidTime: new Date(), createTime: new Date(), packagePhotos: ['cloud://env/pack/1.jpg'],
  giftMeta: {
    deliveryType: 'ship_to_receiver', shareToken: `tok_${id}`, receiverOpenid: RECV, acceptStatus: 'accepted',
    addressStatus: 'submitted', hidePrice: true, recipientName: '小满', cardBody: '生日快乐', ...meta
  },
  ...over
})
const leaks = (obj) => {
  const s = JSON.stringify(obj || {})
  return [SECRET.title, SECRET.image, SECRET.latinName, SECRET.productId, 'pack/1.jpg'].filter((x) => s.includes(x))
}

async function runChecks() {
  const fails = []
  const ok = (c, msg) => { if (!c) fails.push(msg) }

  const orders = [
    order('S1', 'shipped'),
    order('S2', 'paid'),
    order('R1', 'received'),
    order('K1', 'ready_pickup', { deliveryType: 'store_pickup', claimStatus: 'ready', storeName: '山海造物' }),
    order('K2', 'ready_pickup', { deliveryType: 'store_pickup', claimStatus: 'claimed', storeName: '山海造物' })
  ]
  const { db } = makeDb({ orders, content_display_flags: [{ _id: 'f1', status: 'active', priority: 1, showGift: true }], gift_receiver_verify: [] })
  const sdk = { init() {}, DYNAMIC_CURRENT_ENV: 'env', database: () => db, getWXContext: () => ({ OPENID: '' }), callFunction: async () => ({ result: { success: true } }), getTempFileURL: async () => ({ fileList: [] }) }
  const main = load(P.gift, {
    stubs: {
      'wx-server-sdk': sdk,
      crypto: NODE_CRYPTO,
      './sourceOrigin': { isNonClientSource: () => false, isClientSource: () => true },
      './inAppMessage': { dispatchInAppMessage: async () => ({ success: true }), writeDirect: async () => ({ success: true }) },
      './staffGuard': { assertStaff: async () => ({ ok: false, code: 'FORBIDDEN' }) },
      './giftSubscribe': { notifyGiftSubscribe: async () => ({}) }
    }
  }).main
  const call = (who, ev) => { sdk.getWXContext = () => ({ OPENID: who }); return main(ev) }

  // ---------------- A getShare
  for (const id of ['S1', 'S2', 'K1']) {
    const r = await call(RECV, { action: 'getShare', orderId: id, token: `tok_${id}` })
    const g = (r && r.gift) || {}
    const p0 = (g.products || [])[0] || {}
    ok(r && r.success && g.sealed === true && p0.sealed === true && p0.title === '待揭晓礼物', `A ${id} 送达前：受礼人礼笺页只能是「待揭晓礼物」占位`)
    ok(!leaks(g).length, `A ${id} 送达前：受礼人出参里不得出现真实藏品信息（漏出：${leaks(g).join('、')}）`)
    ok(p0.count === 2, `A ${id} 占位保留件数（2 件）`)
  }
  {
    const k1 = await call(RECV, { action: 'getShare', orderId: 'K1', token: 'tok_K1' })
    ok(k1 && k1.gift && k1.gift.revealHint === '到店领取时揭晓', 'A 门店自提核销前：提示「到店领取时揭晓」')
    const s1 = await call(RECV, { action: 'getShare', orderId: 'S1', token: 'tok_S1' })
    ok(s1 && s1.gift && s1.gift.revealHint === '送达后揭晓', 'A 快递礼赠：提示「送达后揭晓」')
  }
  for (const id of ['R1', 'K2']) {
    const r = await call(RECV, { action: 'getShare', orderId: id, token: `tok_${id}` })
    const p0 = ((r && r.gift && r.gift.products) || [])[0] || {}
    ok(r && r.success && !r.gift.sealed && p0.title === SECRET.title, `A ${id} 已送达 / 已核销：受礼人照常揭晓藏品`)
  }
  {
    const r = await call(GIVER, { action: 'getShare', orderId: 'S1', token: 'tok_S1' })
    const p0 = ((r && r.gift && r.gift.products) || [])[0] || {}
    ok(r && r.success && !r.gift.sealed && p0.title === SECRET.title && p0.image === SECRET.image, 'A 送礼人始终看到完整藏品')
    ok(r && r.gift && r.gift.giftRevealed === false, 'A 送礼人视图带出「尚未揭晓」，好提示 TA 看到的是封缄卡')
  }

  // ---------------- B listMine
  {
    const r = await call(RECV, { action: 'listMine', tab: 'received', pageSize: 40 })
    const list = (r && r.list) || []
    const byId = (id) => list.find((x) => x.orderId === id) || {}
    ok(list.length >= 4, 'B 收到的礼赠列表能列出夹具订单')
    ;['S1', 'S2', 'K1'].forEach((id) => {
      const it = byId(id)
      ok(it.sealed === true && it.productTitle === '待揭晓礼物' && !it.productImage && !leaks(it).length, `B ${id} 收到的（送达前）：只见占位，不露藏品`)
    })
    ;['R1', 'K2'].forEach((id) => ok(byId(id).productTitle === SECRET.title && !byId(id).sealed, `B ${id} 收到的（已送达）：照常揭晓`))
    const sent = await call(GIVER, { action: 'listMine', tab: 'sent', pageSize: 40 })
    const s1 = ((sent && sent.list) || []).find((x) => x.orderId === 'S1') || {}
    ok(s1.productTitle === SECRET.title && !s1.sealed, 'B 送出的：送礼人照常看到藏品')
  }

  // ---------------- C listReceivedOrders
  {
    const r = await call(RECV, { action: 'listReceivedOrders' })
    const list = (r && r.list) || []
    const byId = (id) => list.find((x) => x._id === id) || {}
    ;['S1', 'S2', 'K1'].forEach((id) => {
      const o = byId(id)
      ok(o.giftSealed === true && (o.products || [])[0] && o.products[0].sealed === true && !leaks(o).length,
        `C ${id} 订单列表的受礼单（送达前）：藏品明细与包装实拍都要去掉（漏出：${leaks(o).join('、')}）`)
    })
    ok(((byId('R1').products || [])[0] || {}).title === SECRET.title, 'C R1 已签收：订单列表照常显示藏品')
  }

  // ---------------- D 客户端口径
  {
    const R = load(P.reveal)
    const giftSrc = read(P.gift)
    const m = /const GIFT_REVEALED_STATUSES = (\[[^\]]*\])/.exec(giftSrc)
    const clientSrc = read(P.reveal)
    const c = /const REVEALED_STATUSES = (\[[^\]]*\])/.exec(clientSrc)
    ok(m && c && JSON.stringify(eval(m[1])) === JSON.stringify(eval(c[1])), 'D 客户端与云函数的「已送达」状态集必须逐项一致')
    for (const o of orders) {
      const serverRevealed = ['R1', 'K2'].includes(o._id)
      ok(R.isGiftRevealed(o) === serverRevealed, `D ${o._id} 客户端揭晓判定与云函数不一致`)
    }
    const sp = R.sealedProducts(orders[0].products)
    ok(sp.length === 1 && sp[0].sealed && sp[0].count === 2 && !leaks(sp).length, 'D 客户端占位只留件数')
    const od = read(P.orderDetailJs)
    ok(/const giftSealed = isReceiver && !isGiftRevealed\(data\)/.test(od), 'D 订单详情：受礼人且未送达才遮（送礼人不遮）')
    ok(/products: giftSealed \? sealedProducts\(data\.products\)/.test(od), 'D 订单详情：受礼人送达前清单用占位')
    ok(/giftSealed \? \[\]/.test(od), 'D 订单详情：受礼人送达前不给包装实拍')
    ok(/if \(this\.data\.giftSealed \|\| id === 'sealed'\) return;/.test(od), 'D 订单详情：占位藏品点了不跳商品详情')
  }

  // ---------------- E 其它出口
  {
    const ship = read(P.ship)
    const i = ship.indexOf("eventType: 'gift_shipped',\n          openid: receiverOpenid")
    const seg = i > 0 ? ship.slice(Math.max(0, i - 1200), i + 400) : ''
    ok(seg && /products: \[\{ title: '待揭晓礼物'/.test(seg), 'E 受礼人的「已启程」站内信：藏品行只写「待揭晓礼物」')
    ok(seg && /photos: \[\],[\s\S]*note: ''/.test(seg) && /vars: receiverVars,\s*photos: \[\],/.test(seg), 'E 受礼人的「已启程」站内信：不带包装实拍与店长备注')
    ok(seg && /content: receiverRendered\.content/.test(seg), 'E 受礼人那条要用遮过的变量重新渲染（不能复用给下单人的正文）')
    const wx = read(P.wxExpress)
    ok(/buildGoodsInfo\(cloud, isGift \? \[\{ title: '山海造物 · 待揭晓礼物' \}\] : order\.products\)/.test(wx), 'E 礼赠物流轨迹：物品信息只写通用名')
    const card = read(P.shareCard)
    ok(/function paintSealedThumb\(/.test(card) && /options\.sealed \? '' :/.test(card), 'E 分享卡：sealed 时不加载藏品图，改画封缄占位')
    // 2026-12-05 审计第二轮：business 副本已删，订单详情改 require.async 加载 feature 真源 → 剩两份
    ok(card === read(P.shareCardMgr), 'E 分享卡两份副本（feature 真源 / manager）必须一致')
    const succ = read(P.successJs)
    ok(/_prepareShareImage\(\{[\s\S]{0,120}sealed: true/.test(succ) && !/specimenFileID/.test(succ), 'E 成功页分享卡：sealed，不传藏品图')
    const od = read(P.orderDetailJs)
    const j = od.indexOf('async _prepareGiftShareImage()')
    ok(j > 0 && /sealed: true/.test(od.slice(j, j + 900)) && !/specimenFileID/.test(od.slice(j, j + 900)), 'E 订单详情分享卡：sealed，不传藏品图')
    ok(j > 0 && /require\.async\('\.\.\/\.\.\/feature\/gift\/giftShareCard\.js'\)/.test(od.slice(j, j + 900)), 'E 订单详情分享卡：加载的是 feature 真源（带 sealed 封缄画法的那一份）')
  }

  // ---------------- F 页面
  {
    const rw = read(P.receiveWxml)
    const a = rw.indexOf('wx:if="{{product && product.sealed}}"')
    const b = rw.indexOf('wx:elif="{{product}}"')
    ok(a > 0 && b > a, 'F 领取页：封缄卡必须先于真藏品卡判断')
    ok(/待揭晓礼物/.test(rw.slice(a, b)) && /\{\{revealHint\}\}/.test(rw.slice(a, b)), 'F 领取页封缄卡：「待揭晓礼物」+ 揭晓提示')
    ok(/senderSealedNote/.test(rw) && /senderSealedNote: gift\.giftRevealed/.test(read(P.receiveJs)), 'F 送礼人视图：提示 TA 送达前只看到「待揭晓礼物」')
    ok(/wx:if="\{\{item\.sealed\}\}"/.test(read(P.myGiftsWxml)), 'F 我的礼赠：封缄占位')
    ok(/wx:elif="\{\{prod\.sealed\}\}"/.test(read(P.ordersWxml)), 'F 订单列表：封缄占位')
    ok(/wx:if="\{\{item\.sealed\}\}"/.test(read(P.orderDetailWxml)), 'F 订单详情：封缄占位')
    ok(/礼物送达后揭晓/.test(read(P.composeWxml)), 'F 送礼页：写明「礼物送达后揭晓」规则')
  }
  return fails
}

const INJECTIONS = [
  { name: 'getShare 不遮', file: P.gift, find: "const sealed = role !== 'giver' && !isGiftRevealed(order)", replace: 'const sealed = false' },
  { name: '送礼人也被遮', file: P.gift, find: "const sealed = role !== 'giver' && !isGiftRevealed(order)", replace: 'const sealed = !isGiftRevealed(order)' },
  { name: '发货即揭晓', file: P.gift, find: "const GIFT_REVEALED_STATUSES = ['received']", replace: "const GIFT_REVEALED_STATUSES = ['shipped', 'received']" },
  { name: '自提核销不揭晓', file: P.gift, find: "if (meta.claimStatus === 'claimed' || order.pickupStatus === 'claimed') return true\n  return false\n}\n\nfunction giftRevealHint", replace: "return false\n}\n\nfunction giftRevealHint" },
  { name: '占位漏学名', file: P.gift, find: "    latinName: '',\n    image: '',\n    skuLabel: '',", replace: "    latinName: (order.products[0] || {}).latinName,\n    image: '',\n    skuLabel: ''," },
  { name: '我的礼赠不遮', file: P.gift, find: "const sealed = role === 'receiver' && !isGiftRevealed(order)", replace: 'const sealed = false' },
  { name: '订单列表不遮', file: P.gift, find: 'list: list.map(sealOrderForReceiver)', replace: 'list' },
  { name: '订单列表漏包装实拍', file: P.gift, find: '  delete sealed.packagePhotos\n', replace: '' },
  { name: '客户端状态集漂移', file: P.reveal, find: "const REVEALED_STATUSES = ['received']", replace: "const REVEALED_STATUSES = ['received', 'shipped']" },
  { name: '订单详情不遮', file: P.orderDetailJs, find: 'const giftSealed = isReceiver && !isGiftRevealed(data);', replace: 'const giftSealed = false;' },
  { name: '站内信带藏品', file: P.ship, find: "          products: [{ title: '待揭晓礼物', count: sealedCount }],", replace: '          products: order.products,' },
  { name: '站内信带包装实拍', file: P.ship, find: '          vars: receiverVars,\n          photos: [],', replace: '          vars: receiverVars,\n          photos,' },
  { name: '站内信复用下单人正文', file: P.ship, find: '          content: receiverRendered.content', replace: '          content: shipRendered.content' },
  { name: '物流轨迹带藏品名', file: P.wxExpress, find: "isGift ? [{ title: '山海造物 · 待揭晓礼物' }] : order.products", replace: 'order.products' },
  { name: '分享卡仍载入藏品图', file: P.shareCard, find: "options.sealed ? '' : (options.specimenFileID || options.specimenUrl || '')", replace: "(options.specimenFileID || options.specimenUrl || '')" },
  { name: '成功页分享卡回到藏品图', file: P.successJs, find: '          sealed: true\n        })', replace: '          specimenFileID: product0 && product0.image\n        })' },
  { name: '领取页封缄卡被删', file: P.receiveWxml, find: 'wx:if="{{product && product.sealed}}"', replace: 'wx:if="{{false}}"' },
  { name: '送礼页删规则', file: P.composeWxml, find: '礼物送达后揭晓', replace: '礼物包装' }
]

async function main() {
  if (!SELFTEST) {
    const fails = await runChecks()
    if (fails.length) {
      console.error(`✗ 送达后揭晓守卫：${fails.length} 处不通过`)
      fails.forEach((f) => console.error(`  - ${f}`))
      process.exit(1)
    }
    console.log('✓ 送达后揭晓守卫通过（getShare / 我的礼赠 / 订单列表 / 订单详情 / 站内信 / 物流轨迹 / 分享卡 / 页面）')
    return
  }
  const base = await runChecks()
  if (base.length) {
    console.error('✗ 自检前置：真源本身不通过')
    base.forEach((f) => console.error(`  - ${f}`))
    process.exit(1)
  }
  let missed = 0
  for (const inj of INJECTIONS) {
    INJECT = inj
    let fails
    try { fails = await runChecks() } catch (e) { fails = [`抛错：${e.message}`] }
    INJECT = null
    if (!fails.length) { missed += 1; console.error(`✗ 注入未被检出：${inj.name}`) } else console.log(`✓ 检出注入：${inj.name}`)
  }
  if (missed) process.exit(1)
  console.log(`✓ 自检通过：${INJECTIONS.length} 条注入全部检出`)
}
main().catch((e) => { console.error(e); process.exit(1) })
