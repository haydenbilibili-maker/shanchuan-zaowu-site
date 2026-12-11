#!/usr/bin/env node
/**
 * 分享封面不带个人信息（2026-12-05）
 *
 * 事故：首页 onShareAppMessage 不给 imageUrl，微信截页面顶部当封面 ——「早上好，XX」与博物君状态
 *       跟着分享卡发给了别人。规则：带个人信息的页面分享时必须给固定封面，不许落到「截页面」。
 *
 *   A utils/brandShareCard.js：桩画布真跑 paintBrandShareCard，画上去的文字只能是品牌固定文案（不收任何用户字段）；
 *     shareImagePayload 任何情况下都带 imageUrl（画好用画好的，没画好先给兜底图并带 promise）；兜底图真实存在
 *   B 首页 / 山海图鉴 / 博物君：分享出参走 shareImagePayload；页面有离屏 #brandShareCanvas；朋友圈分享也带封面
 *   C 礼笺领取页：分享带 imageUrl（封缄卡，sealed: true），有离屏 #giftShareCanvas
 *   D 主包四个 Tab（馆藏 / 工坊 / 购物车 / 我的）：必须有 onShareAppMessage + onShareTimeline，
 *     走 tabShareAppMessage / tabShareTimeline（品牌兜底图；购物车/我的会话 path 落到首页）
 *   E pageShareAppMessage / pageShareTimeline：分包页通用助手，固定品牌封面
 *
 * 用法：node miniprogram/scripts/check-brand-share-cover.mjs [--selftest]
 */
import { readFileSync, existsSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadCjsModule } from './lib/cjs-loader.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const MP = resolve(HERE, '..')
const P = {
  util: resolve(MP, 'utils/brandShareCard.js'),
  fallback: resolve(MP, 'assets/brand/share-fallback.jpg'),
  homeJs: resolve(MP, 'pages/index/index.js'),
  homeWxml: resolve(MP, 'pages/index/index.wxml'),
  colJs: resolve(MP, 'subpackages/feature/collection/index.js'),
  colWxml: resolve(MP, 'subpackages/feature/collection/index.wxml'),
  mgJs: resolve(MP, 'subpackages/feature/museum-guide/index.js'),
  mgWxml: resolve(MP, 'subpackages/feature/museum-guide/index.wxml'),
  recvJs: resolve(MP, 'subpackages/feature/gift/receive/index.js'),
  recvWxml: resolve(MP, 'subpackages/feature/gift/receive/index.wxml'),
  catJs: resolve(MP, 'pages/category/index.js'),
  atelierJs: resolve(MP, 'pages/atelier/index.js'),
  cartJs: resolve(MP, 'pages/cart/index.js'),
  userJs: resolve(MP, 'pages/user/index.js')
}
/** [js, key, 中文名] */
const TAB_PAGES = [
  [P.catJs, 'category', '馆藏'],
  [P.atelierJs, 'atelier', '工坊'],
  [P.cartJs, 'cart', '购物车'],
  [P.userJs, 'user', '我的']
]
let INJECT = null
function transform(file, src) {
  if (!INJECT || INJECT.file !== file) return src
  if (!src.includes(INJECT.find)) throw new Error(`注入锚点失效：${INJECT.name}`)
  return src.split(INJECT.find).join(INJECT.replace)
}
const read = (f) => transform(f, readFileSync(f, 'utf8'))
const ALLOWED_TEXT = ['山', '海', '山海造物', "NATURE'S CREATIONS", '自然标本 · 博物美学']

function fakeCanvas() {
  const texts = []
  const ctx = new Proxy({}, {
    get: (t, k) => {
      if (k === 'fillText') return (s) => texts.push(String(s))
      if (k === 'createLinearGradient') return () => ({ addColorStop() {} })
      if (k in t) return t[k]
      return () => {}
    },
    set: (t, k, v) => { t[k] = v; return true }
  })
  return { canvas: { getContext: () => ctx, width: 0, height: 0 }, texts }
}

async function runChecks() {
  const fails = []
  const ok = (c, m) => { if (!c) fails.push(m) }
  const wx = { createSelectorQuery: () => ({}), getWindowInfo: () => ({ pixelRatio: 2 }) }
  const U = loadCjsModule(P.util, { transform, globals: { wx } })

  // A
  for (const withPhoto of [false, true]) {
    const { canvas, texts } = fakeCanvas()
    U.paintBrandShareCard(canvas, { photo: withPhoto ? { width: 10, height: 8 } : null, nickName: '令狐冲大哥', greeting: '早上好，令狐冲大哥' })
    ok(texts.length > 0, `A 封面（${withPhoto ? '有图' : '纯品牌'}）要画出品牌文字`)
    const extra = texts.filter((t) => !ALLOWED_TEXT.includes(t))
    ok(!extra.length, `A 封面（${withPhoto ? '有图' : '纯品牌'}）只能画品牌固定文案，多出：${extra.join(' / ')}`)
  }
  {
    const page = {}
    const a = U.shareImagePayload(page, { title: 't', path: '/p' }, () => Promise.resolve(''))
    ok(a.imageUrl === U.BRAND_FALLBACK_IMAGE && a.promise, 'A 没画好：先给兜底封面并带 promise（不许空 imageUrl 让微信截页面）')
    const r = await a.promise
    ok(r && r.imageUrl === U.BRAND_FALLBACK_IMAGE, 'A 画失败：promise 也回落到兜底封面')
    const b = U.shareImagePayload(page, { title: 't' }, () => Promise.resolve('/tmp/x.jpg'))
    const rb = await b.promise
    ok(rb && rb.imageUrl === '/tmp/x.jpg', 'A 画成功：promise 给画好的封面')
    page._shareImageUrl = '/tmp/ready.jpg'
    ok(U.shareImagePayload(page, { title: 't' }, () => '').imageUrl === '/tmp/ready.jpg', 'A 已画好：直接用')
    ok(U.BRAND_FALLBACK_IMAGE === '/assets/brand/share-fallback.jpg' && existsSync(P.fallback), 'A 兜底封面文件必须真实存在于主包')
  }

  // B
  const home = read(P.homeJs)
  const hs = home.slice(home.indexOf('onShareAppMessage()'), home.indexOf('onShareAppMessage()') + 300)
  ok(/return shareImagePayload\(this,/.test(hs), 'B 首页分享必须走 shareImagePayload（固定封面）')
  const ht = home.slice(home.indexOf('onShareTimeline()'), home.indexOf('onShareTimeline()') + 200)
  ok(/imageUrl: this\._shareImageUrl \|\| BRAND_FALLBACK_IMAGE/.test(ht), 'B 首页朋友圈分享也要带封面')
  ok(/id="brandShareCanvas"/.test(read(P.homeWxml)), 'B 首页要有离屏 #brandShareCanvas')
  for (const [js, wxml, name] of [[P.colJs, P.colWxml, '山海图鉴'], [P.mgJs, P.mgWxml, '博物君']]) {
    const s = read(js)
    const seg = s.slice(s.indexOf('onShareAppMessage()'), s.indexOf('onShareAppMessage()') + 600)
    ok(/shareImagePayload\(this,/.test(seg), `B ${name}分享必须走 shareImagePayload`)
    ok(/id="brandShareCanvas"/.test(read(wxml)), `B ${name}要有离屏 #brandShareCanvas`)
  }

  // C
  const rj = read(P.recvJs)
  const rs = rj.slice(rj.indexOf('onShareAppMessage()'), rj.indexOf('onShareAppMessage()') + 500)
  ok(/imageUrl: this\.data\.shareImageUrl \|\| '\/assets\/brand\/share-fallback\.jpg'/.test(rs), 'C 礼笺领取页分享必须带封面（不截页面）')
  const pj = rj.slice(rj.indexOf('async _prepareShareImage()'), rj.indexOf('async _prepareShareImage()') + 700)
  ok(/sealed: true/.test(pj), 'C 领取页封面用封缄卡（sealed），不画藏品')
  ok(/id="giftShareCanvas"/.test(read(P.recvWxml)), 'C 领取页要有离屏 #giftShareCanvas')

  // D · 主包四个 Tab（缺钩子 → 微信菜单转发置灰；2026-12-11 真机）
  {
    const tabs = U.TAB_SHARE || {}
    ok(tabs.category && tabs.atelier && tabs.cart && tabs.user, 'D TAB_SHARE 必须登记四个 Tab')
    for (const key of ['category', 'atelier', 'cart', 'user']) {
      const a = U.tabShareAppMessage(key)
      ok(a.imageUrl === U.BRAND_FALLBACK_IMAGE && a.path && a.title, `D tabShareAppMessage(${key}) 须含 title/path/品牌封面`)
      const tl = U.tabShareTimeline(key)
      ok(tl.imageUrl === U.BRAND_FALLBACK_IMAGE && tl.title, `D tabShareTimeline(${key}) 须含 title/品牌封面`)
    }
    ok(U.tabShareAppMessage('cart').path === '/pages/index/index', 'D 购物车会话 path 落到首页')
    ok(U.tabShareAppMessage('user').path === '/pages/index/index', 'D 我的会话 path 落到首页')
    ok(U.tabShareAppMessage('category').path === '/pages/category/index', 'D 馆藏会话 path 落到本 Tab')
    ok(U.tabShareAppMessage('atelier').path === '/pages/atelier/index', 'D 工坊会话 path 落到本 Tab')
  }
  for (const [js, key, name] of TAB_PAGES) {
    const s = read(js)
    ok(/\n  onShareAppMessage\(\)/.test(s), `D ${name} 必须有 onShareAppMessage（否则转发置灰）`)
    ok(/\n  onShareTimeline\(\)/.test(s), `D ${name} 必须有 onShareTimeline（否则朋友圈置灰）`)
    ok(new RegExp(`tabShareAppMessage\\('${key}'\\)`).test(s), `D ${name} 须走 tabShareAppMessage('${key}')`)
    ok(new RegExp(`tabShareTimeline\\('${key}'\\)`).test(s), `D ${name} 须走 tabShareTimeline('${key}')`)
  }

  // E · 分包通用分享助手（2026-12-11 全链路）
  {
    ok(typeof U.pageShareAppMessage === 'function' && typeof U.pageShareTimeline === 'function', 'E 必须导出 pageShareAppMessage / pageShareTimeline')
    const a = U.pageShareAppMessage('山海造物 · 测试', '/subpackages/feature/search/index')
    ok(a.imageUrl === U.BRAND_FALLBACK_IMAGE && a.title === '山海造物 · 测试' && a.path === '/subpackages/feature/search/index', 'E pageShareAppMessage 须含 title/path/品牌封面')
    const tl = U.pageShareTimeline('山海造物 · 测试')
    ok(tl.imageUrl === U.BRAND_FALLBACK_IMAGE && tl.title === '山海造物 · 测试', 'E pageShareTimeline 须含 title/品牌封面')
    const fallback = U.pageShareAppMessage('', '')
    ok(fallback.path === '/pages/index/index' && fallback.imageUrl === U.BRAND_FALLBACK_IMAGE, 'E pageShareAppMessage 空参回落到首页 + 品牌封面')
  }
  return fails
}

const INJECTIONS = [
  { name: '封面画了昵称', file: P.util, find: "  const line = String(opts.line || '自然标本 · 博物美学')", replace: "  const line = String(opts.greeting || opts.line || '自然标本 · 博物美学')" },
  { name: '没画好时不给图', file: P.util, find: '  const fallback = { ...base, imageUrl: BRAND_FALLBACK_IMAGE }', replace: '  const fallback = { ...base }' },
  { name: '首页回到截页面', file: P.homeJs, find: '    return shareImagePayload(this, {', replace: '    return ({' },
  { name: '首页朋友圈不带封面', file: P.homeJs, find: "      imageUrl: this._shareImageUrl || BRAND_FALLBACK_IMAGE\n", replace: '' },
  { name: '首页删画布', file: P.homeWxml, find: 'id="brandShareCanvas"', replace: 'id="x"' },
  { name: '博物君回到截页面', file: P.mgJs, find: 'return shareImagePayload(this,', replace: 'return Object.assign(' },
  { name: '领取页不带封面', file: P.recvJs, find: "imageUrl: this.data.shareImageUrl || '/assets/brand/share-fallback.jpg'", replace: "imageUrl: this.data.shareImageUrl" },
  { name: '领取页封面画藏品', file: P.recvJs, find: "        hasVoice: !!this.data.hasVoice,\n        sealed: true", replace: "        hasVoice: !!this.data.hasVoice,\n        sealed: false" },
  { name: '馆藏删掉转发钩子', file: P.catJs, find: "  onShareAppMessage() { return tabShareAppMessage('category') },", replace: "  onShareAppMessageX() { return tabShareAppMessage('category') }," },
  { name: '馆藏会话不走 tabShare', file: P.catJs, find: "return tabShareAppMessage('category')", replace: "return { title: '馆藏' }" },
  { name: '购物车分享仍指向购物车', file: P.util, find: "  cart: ['山海造物 · 把山海带回家', '/pages/index/index'],", replace: "  cart: ['山海造物 · 把山海带回家', '/pages/cart/index']," },
  { name: 'pageShare 不带品牌封面', file: P.util, find: 'function pageShareAppMessage(title, path) {\n  return { title: String(title || \'山海造物\'), path: String(path || \'/pages/index/index\'), imageUrl: BRAND_FALLBACK_IMAGE }\n}', replace: 'function pageShareAppMessage(title, path) {\n  return { title: String(title || \'山海造物\'), path: String(path || \'/pages/index/index\') }\n}' }
]

async function main() {
  const self = process.argv.includes('--selftest')
  const base = await runChecks()
  if (base.length) {
    console.error(`✗ 分享封面守卫：${base.length} 处不通过`)
    base.forEach((f) => console.error(`  - ${f}`))
    process.exit(1)
  }
  if (!self) { console.log('✓ 分享封面守卫通过（首页 / 山海图鉴 / 博物君 / 礼笺领取页 / 四个 Tab / pageShare 助手不截页面、封面不含个人信息）'); return }
  let missed = 0
  for (const inj of INJECTIONS) {
    INJECT = inj
    let fails
    try { fails = await runChecks() } catch (e) { fails = [e.message] }
    INJECT = null
    if (!fails.length) { missed += 1; console.error(`✗ 注入未被检出：${inj.name}`) } else console.log(`✓ 检出注入：${inj.name}`)
  }
  if (missed) process.exit(1)
  console.log(`✓ 自检通过：${INJECTIONS.length} 条注入全部检出`)
}
main().catch((e) => { console.error(e); process.exit(1) })
