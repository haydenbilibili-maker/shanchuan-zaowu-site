#!/usr/bin/env node
/**
 * 左右滑换标签 + 进详情图片不断档（2026-12-25）：真跑 WXS、订单页与详情页的方法。
 *  S1 推过线只通知一次、到头不通知、竖滑与左缘不管、收尾清空 transform
 *  S2 每个接了左右滑的页面：手势接全、方法存在、与点标签走同一条路
 *  S3 订单：连着切标签，旧请求晚回来不能盖住当前标签
 *  S4 进商品详情：列表那张先顶上，清晰图到 / 翻页 / 首位是视频时让位；敏感图不带；订单不带成交价、不带未揭晓的礼物
 * --selftest：内存注入，不写盘
 */
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const MP = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const rd = (p) => readFileSync(join(MP, p), 'utf8')
const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return f === 'node_modules' ? [] : statSync(p).isDirectory() ? walk(p) : p.endsWith('.wxml') ? [p] : [] })
const ORD = 'subpackages/business/orders/index.wxml'
const SRC = {
  swipe: rd('utils/swipeTabs.wxs'), orders: rd('subpackages/business/orders/index.js'), cache: rd('utils/productDetailCache.js'),
  detail: rd('subpackages/feature/detail/index.js'), detailX: rd('subpackages/feature/detail/index.wxml'), odetail: rd('subpackages/business/order-detail/index.js'), tabs: {}
}
for (const dir of ['pages', 'subpackages']) for (const f of walk(join(MP, dir))) {
  const x = readFileSync(f, 'utf8')
  if (x.includes('swipeTabs.')) SRC.tabs[relative(MP, f)] = { x, js: readFileSync(f.replace(/wxml$/, 'js'), 'utf8') }
}

function bench(code) {
  let now = 0
  let q = []
  const m = { exports: {} }
  new Function('module', 'getDate', code)(m, () => ({ getTime: () => now }))
  const calls = []
  const st = {}
  let style = {}
  const ins = { getState: () => st, setStyle: (s) => { style = { ...style, ...s } }, requestAnimationFrame: (f) => { q.push(f) } }
  const owner = { callMethod: (n, a) => calls.push([n, a]) }
  const ev = (x, y, ds) => ({ instance: ins, touches: [{ clientX: x, clientY: y }], currentTarget: { dataset: ds } })
  return {
    calls, style: () => style,
    tick(ms) { for (let t = 0; t < ms; t += 16) { now += 16; const r = q; q = []; r.forEach((f) => f()) } },
    drag(from, to, ms, ds) {
      m.exports.start(ev(...from, ds), owner)
      const got = []
      for (let i = 1; i <= 5; i++) { now += ms / 5; got.push(m.exports.move(ev(from[0] + ((to[0] - from[0]) * i) / 5, from[1] + ((to[1] - from[1]) * i) / 5, ds), owner)) }
      m.exports.end(ev(...to, ds), owner)
      return got
    }
  }
}

function checkSwipe(S, need) {
  const ds = (prev, next) => ({ swipe: 'go', prev, next })
  let b = bench(S.swipe)
  let r = b.drag([300, 300], [180, 306], 300, ds(true, true)); b.tick(600)
  need(b.calls.length === 1 && b.calls[0][0] === 'go' && b.calls[0][1].delta === 1, 'S1 往左滑应到后一个，且只通知一次')
  need(r[4] === false, 'S1 横滑时没拦住页面滚动')
  need(b.style().transform === '' && b.style().opacity === '', 'S1 收尾没清空样式，里面固定定位的东西会跟着跑')
  b.drag([100, 300], [220, 300], 300, ds(true, true)); b.tick(600)
  need(b.calls.length === 2 && b.calls[1][1].delta === -1, 'S1 往右滑应到前一个')
  for (const [from, to, d] of [[300, 120, ds(true, false)], [100, 300, ds(false, true)]]) {
    b = bench(S.swipe); b.drag([from, 300], [to, 300], 300, d); b.tick(600)
    need(!b.calls.length && b.style().transform === '', 'S1 到头了不应再通知')
  }
  b = bench(S.swipe); r = b.drag([200, 300], [120, 500], 300, ds(true, true)); b.tick(400)
  need(!b.calls.length && r.every((x) => x === true) && !b.style().transform, 'S1 竖滑被当成换标签')
  b = bench(S.swipe); b.drag([10, 300], [250, 300], 300, ds(true, true)); b.tick(400)
  need(!b.calls.length, 'S1 左缘起手应让给系统返回')
  need(Object.keys(S.tabs).length >= 5, `S2 接了左右滑的页面只剩 ${Object.keys(S.tabs).length} 个`)
  for (const [f, { x, js }] of Object.entries(S.tabs)) {
    need(/<wxs src="[^"]*swipeTabs\.wxs" module="swipeTabs" \/>/.test(x), `S2 ${f} 没引入 swipeTabs`)
    const tags = x.match(/<view[^>]*data-swipe=(?:"[^"]*"|[^>])*>/g) || []
    need(tags.length === 1, `S2 ${f} 应只有一处手势区`)
    for (const t of tags) {
      need(['start', 'move', 'end', 'cancel'].every((k) => t.includes(`{{swipeTabs.${k}}}`)) && /data-prev="\{\{/.test(t) && /data-next="\{\{/.test(t), `S2 ${f} 手势没接全`)
      const m = /data-swipe="(\w+)"/.exec(t)[1]
      const body = (new RegExp(`\\n  ${m}\\(e\\) \\{([\\s\\S]*?)\\n  \\},`).exec(js) || [])[1] || ''
      const via = (/this\.(\w+)\(/.exec(body) || [])[1]
      need(via && (js.match(new RegExp(`this\\.${via}\\(`, 'g')) || []).length + (x.includes(`bindtap="${via}"`) ? 1 : 0) >= 2, `S2 ${f} 滑动与点击没走同一条路`)
    }
  }
}

async function checkOrders(S, need) {
  let def
  const waits = []
  const q = (tag) => ({ where: (w) => q(w), orderBy: () => q(tag), skip: () => q(tag), limit: () => q(tag), get: () => new Promise((ok) => waits.push(() => ok({ data: [{ _id: JSON.stringify(tag.status), status: 'x' }] }))) })
  const cmd = new Proxy({}, { get: (_, k) => (v) => `${String(k)}:${v}` })
  const wx = { cloud: { database: () => ({ command: cmd, collection: () => q({}) }), callFunction: async () => ({ result: { list: [] } }) }, vibrateShort() {}, hideLoading() {}, showToast() {} }
  const req = (p) => {
    if (/appModal/.test(p)) return { withAppModal: (d) => d }
    if (/orderScope/.test(p)) return { ensureOpenId: async () => 'me', isOrderOwnedBy: () => true, isGiftReceiverOf: () => false }
    return new Proxy({}, { get: () => () => ({}) })
  }
  new Function('Page', 'wx', 'require', 'getApp', 'console', S.orders)((d) => { def = d }, wx, req, () => ({ globalData: {} }), { error() {}, warn() {}, log() {} })
  const pg = Object.create(def)
  pg.data = JSON.parse(JSON.stringify(def.data))
  pg.setData = function (o) { Object.assign(this.data, o) }
  pg.formatOrderRow = (o) => o
  pg.loadReviewStates = () => {}
  const flush = () => new Promise((r) => setTimeout(r, 5))
  pg.onSwipeTab({ delta: 1 }); await flush()
  pg.onSwipeTab({ delta: 1 }); await flush()
  need(waits.length === 2, 'S3 切标签后没有立刻取数')
  if (waits.length !== 2) return
  waits[1](); await flush()
  const right = pg.data.orders[0] && pg.data.orders[0]._id
  waits[0](); await flush()
  need(right && pg.data.curTab === 2 && pg.data.orders[0]._id === right, 'S3 旧标签的结果晚回来，盖住了当前标签')
  pg.data.curTab = 0; pg.onSwipeTab({ delta: -1 })
  need(pg.data.curTab === 0, 'S3 第一个标签还能往前滑')
}

function checkCarry(S, need) {
  const m = { exports: {} }
  new Function('module', 'require', S.cache)(m, () => ({ TTL: {}, STALE_WINDOW: {} }))
  const pv = (o) => m.exports.buildPreviewFromListItem(o)._cacheMeta.cover
  need(pv({ _id: 'a', images: ['big'], httpImage: 'shown' }) === 'shown' && pv({ _id: 'a', cover: 'c' }) === 'c' && pv({ _id: 'a' }) === '', 'S4 带过去的不是列表上正显示着的那张')
  const fn = (n) => { const b = new RegExp(`\\n  ${n}\\(([^)]*)\\) \\{([\\s\\S]*?)\\n  \\},`).exec(S.detail); if (!b) throw new Error('缺 ' + n); return new Function(...b[1].split(',').map((x) => x.trim()).filter(Boolean), b[2]) }
  const mk = () => ({ data: { heroCarry: 'x', heroCarryGone: false, heroSwiperH: 0 }, setData(o) { Object.assign(this.data, o) }, heroSlideSrc: () => 'first', syncHeroHeight(h) { this.h = h }, pauseHeroVideos() {}, dropHeroCarry: fn('dropHeroCarry') })
  const img = (src) => ({ detail: { width: 10, height: 10 }, currentTarget: { dataset: { src } } })
  let p = mk(); fn('onHeroCarryLoad').call(p, { detail: { width: 100, height: 150 } })
  need(p.h === 1.5, 'S4 带过来的图没有先把头图高度定下来，会跳一下')
  p = mk(); fn('onHeroImageLoad').call(p, img('other'))
  need(!p.data.heroCarryGone, 'S4 后面几张先到就撤了，第一张会空一下')
  fn('onHeroImageLoad').call(p, img('first'))
  need(p.data.heroCarryGone, 'S4 清晰图到了没让位')
  for (const n of ['onSwiperChange', 'onHeroMediaChange']) { p = mk(); fn(n).call(p, { detail: { current: 1 } }); need(p.data.heroCarryGone, `S4 ${n} 后还盖着第一张图`) }
  need(/heroSlides\[0\]\.kind !== 'image'\) patch\.heroCarryGone = true/.test(S.detail), 'S4 首位是视频时会被盖住')
  need(/<image class="hero-carry[^>]*wx:if="\{\{heroCarry && !sensitiveBlurEnabled && !sensitiveVeiled\}\}"/.test(S.detailX), 'S4 敏感图会绕过遮罩露出来')
  const od = /seedProductPreview\(\{([^}]*)\}\)/.exec(S.odetail)
  need(od && !/price/.test(od[1]) && /!hit\.sealed\) seedProductPreview/.test(S.odetail), 'S4 订单把成交价当现价带进详情，或把未揭晓的礼物带出去了')
}

async function check(S) {
  const e = []
  for (const f of [checkSwipe, checkOrders, checkCarry]) { try { await f(S, (c, m) => { if (!c) e.push(m) }) } catch (x) { e.push(`${f.name} 中断：${x.message}`) } }
  return e
}

if (process.argv.includes('--selftest')) {
  const rep = (k, a, b) => { if (!SRC[k].includes(a)) throw new Error('注入锚点失效：' + a); return { ...SRC, [k]: SRC[k].replaceAll(a, b) } }
  const cases = [
    ['到头还换', rep('swipe', '!s.can || !far', '!far')],
    ['竖滑也换', rep('swipe', 'Math.abs(dx) < Math.abs(dy) * 1.5', 'false')],
    ['左缘不让', rep('swipe', 'if (t.clientX < EDGE) return', '')],
    ['样式残留', rep('swipe', "transform: '', opacity: '' })", '})')],
    ['手势没接全', { ...SRC, tabs: { ...SRC.tabs, [ORD]: { ...SRC.tabs[ORD], x: SRC.tabs[ORD].x.replace('{{swipeTabs.cancel}}', '') } } }],
    ['旧结果盖住当前标签', rep('orders', 'if (seq !== this._ordersSeq) return;', '')],
    ['带的不是列表那张', rep('cache', 'item.httpImage || item.thumb', 'images[0] || item.thumb')],
    ['清晰图到了不让位', rep('detail', '      this.syncHeroHeight();\n      this.dropHeroCarry();', '      this.syncHeroHeight();')],
    ['视频被盖住', rep('detail', 'patch.heroCarryGone = true', 'patch.x = true')],
    ['敏感图露出来', rep('detailX', 'heroCarry && !sensitiveBlurEnabled && !sensitiveVeiled', 'heroCarry')],
    ['未揭晓礼物带出去', rep('odetail', 'hit && !hit.sealed', 'hit')]
  ]
  let miss = (await check(SRC)).length ? 1 : 0
  if (miss) console.error('✗ 原样应通过')
  for (const [n, s] of cases) { const g = await check(s); if (g.length) console.log(`✓ ${n} → ${g[0]}`); else { miss += 1; console.error('✗ 没抓到：' + n) } }
  console.log(miss ? `自检失败 ${miss} 项` : `自检通过：${cases.length} 个注入全部抓到`)
  process.exit(miss ? 1 : 0)
}
const errs = await check(SRC)
errs.forEach((x) => console.error('✗ ' + x))
console.log(errs.length ? `左右滑与图片衔接：${errs.length} 处不符` : `✓ 左右滑与图片衔接：${Object.keys(SRC.tabs).length} 个页面可滑、旧结果不盖新标签、进详情图片不断档`)
process.exit(errs.length ? 1 : 0)
