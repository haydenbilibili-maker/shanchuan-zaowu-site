#!/usr/bin/env node
/**
 * check:gift-stamp-coupon-sheet —— 2026-11-30 产品负责人点名三项（真机截图反馈）
 *
 *  S 邮戳：标本旅程「抵达」站盖红色「已签收」（原「已达」）；该印出现时面单右上角「已签收」圆戳不再重复盖
 *  G 礼赠待填址底栏：唯一金底主操作整行（原生 button 须 width 100% !important，否则基础库 184px 缩成窄条）；
 *    次级行用底栏统一 .btn-text 等宽一行（代填地址 / 提醒 / 退款），不再有整行长文案钮与窄「幽灵」钮；
 *    礼赠档案卡入口不再金底实心（一屏一个实心钮）
 *  C 选择礼券：购物车与结算页同一份 couponSheetView（逐字一致）；可用在前按本单可省降序、最省打标、
 *    不可用沉底且无单选圈、点选按原下标；购物车选不了本单可省为 0 的券；弹层打开收起 TabBar、关闭恢复
 *
 * 用法：node miniprogram/scripts/check-gift-stamp-coupon-sheet.mjs [--selftest]
 */
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'

const MP = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const P = {
  odWxml: 'subpackages/business/order-detail/index.wxml',
  odJs: 'subpackages/business/order-detail/index.js',
  odWxss: 'subpackages/business/order-detail/index.wxss',
  cartWxml: 'pages/cart/index.wxml',
  cartJs: 'pages/cart/index.js',
  cartWxss: 'pages/cart/index.wxss',
  coWxml: 'subpackages/business/confirm-order/index.wxml',
  coJs: 'subpackages/business/confirm-order/index.js',
  view: 'pages/cart/couponSheetView.js',
  viewX: 'subpackages/business/confirm-order/couponSheetView.js',
}
const SRC = Object.fromEntries(Object.entries(P).map(([k, p]) => [k, readFileSync(join(MP, p), 'utf8')]))

const rule = (css, sel) => {
  const m = new RegExp(`(?:^|\\})\\s*${sel.replace(/\./g, '\\.')}\\s*\\{([^}]*)\\}`).exec(css.replace(/\/\*[\s\S]*?\*\//g, ''))
  return m ? m[1] : ''
}

function check(s) {
  const e = []
  // S
  if (!/class="sj-stamp pm pm--rect pm--arrive[^"]*"[\s\S]{0,400}?<text class="pm-label">已签收<\/text>/.test(s.odWxml)) e.push('S 抵达站邮戳不是「已签收」')
  if (/>已达<\/(view|text)>/.test(s.odWxml)) e.push('S 仍有「已达」邮戳')
  if (!/\.pm--delivered \.pm-face, \.pm--arrive \.pm-face \{ color: rgb\(204, 76, 60\); \}/.test(s.odWxss)) e.push('S 抵达站邮戳不是红色')
  if (!/wx:if="\{\{postmark && !\(order\.status === 'received' && journeyArrived\)\}\}"/.test(s.odWxml)) e.push('S 面单圆戳未在旅程已盖「已签收」时隐藏')
  if (!/journeyArrived: journey\.some\(\(j\) => j\.key === 'arrive' && j\.state === 'done'\)/.test(s.odJs)) e.push('S journeyArrived 未按旅程抵达站计算')
  // G
  const bar = (s.odWxml.match(/<view class="gift-await-bar" wx:if="\{\{isGiftOrder && giftAwaitingAddress\}\}">[\s\S]*?\n    <\/view>\n/) || [''])[0]
  if (!bar) e.push('G 找不到礼赠待填址底栏')
  else {
    if ((bar.match(/btn-gift-primary/g) || []).length !== 1) e.push('G 底栏须恰好一个金底主操作')
    if (/btn-gift-fill|btn-gift-ghost|btn-gift-secondary/.test(bar)) e.push('G 底栏仍用旧的整行长文案钮 / 幽灵钮')
    const row = (bar.match(/<view class="gift-await-row">[\s\S]*?\n      <\/view>/) || [''])[0]
    const btns = row.match(/<view class="btn-text[^"]*"/g) || []
    if (btns.length < 2 || btns.length > 3) e.push(`G 次级行应为 2–3 枚 .btn-text（实为 ${btns.length}）`)
    if (/>[^<{]{9,}<\/view>/.test(row)) e.push('G 次级按钮文案过长（会挤成两行或撑破等宽）')
  }
  const pr = rule(s.odWxss, '.btn-gift-primary')
  if (!/width:\s*100%\s*!important/.test(pr)) e.push('G 主操作 button 未强制整行宽（基础库默认 184px）')
  if (/background:\s*var\(--brass-400\)/.test(rule(s.odWxss, '.ga-entry.primary'))) e.push('G 礼赠档案卡入口仍是金底实心')
  // C
  if (s.view !== s.viewX) e.push('C 购物车与结算页的 couponSheetView 不一致')
  try {
    const m = { exports: {} }
    vm.runInNewContext(s.view, { module: m, exports: m.exports })
    const r = m.exports.buildCouponSheet([
      { _id: 'a', _save: 0, _disabled: true, _reason: 'x' },
      { _id: 'b', _save: 5 },
      { _id: 'c', _save: 12 },
    ], 56)
    const ids = r.couponRows.map((x) => `${x._id}${x._idx}${x._off ? '-' : ''}${x._best ? '*' : ''}`).join()
    if (ids !== 'c2*,b1,a0-') e.push(`C 排序 / 原下标 / 最省标记不对：${ids}`)
    if (r.couponOffStart !== 2) e.push('C 不可用分隔位置不对')
    if (m.exports.buildCouponSheet([{ _id: 'a', _disabled: true }], 56).couponSummary !== '本单暂无可用礼券') e.push('C 全不可用时摘要不对')
  } catch (err) { e.push('C couponSheetView 无法运行：' + err.message) }
  for (const [k, name] of [['cartWxml', '购物车'], ['coWxml', '结算页']]) {
    const w = s[k]
    if (!/wx:for="\{\{couponRows\}\}"/.test(w)) e.push(`C ${name}礼券列表未用 couponRows`)
    if (!/data-index="\{\{item\._idx\}\}"/.test(w)) e.push(`C ${name}点选未按原下标`)
    if (!/class="ui-pop-radio [^"]*" wx:if="\{\{!item\._off\}\}"/.test(w)) e.push(`C ${name}不可用券仍有单选圈`)
    if (!/class="coupon-divider" wx:if="\{\{index === couponOffStart && couponOffStart > 0\}\}"/.test(w)) e.push(`C ${name}缺「本单不可用」分隔`)
    if (!/style="height: \{\{couponListHeight\}\};"/.test(w)) e.push(`C ${name}列表高度未按行估算`)
  }
  if (!/showCouponModal: true, \.\.\.buildCouponSheet\(this\.data\.coupons, 56\) \}\);\n    this\.setTabBarHidden\(true\);/.test(s.cartJs)) e.push('C 购物车打开礼券未收起 TabBar')
  if (!/closeCouponModal\(\) \{\n    this\.setData\(\{ showCouponModal: false \}\);\n    this\.setTabBarHidden\(false\);/.test(s.cartJs)) e.push('C 购物车关闭礼券未恢复 TabBar')
  if (!/if \(coupon\._disabled \|\| \(coupon\.minSpend && base < coupon\.minSpend\)\) \{/.test(s.cartJs)) e.push('C 购物车仍可选本单可省为 0 的券')
  if (/var\(--tabbar-offset\)/.test(rule(s.cartWxss, '.coupon-mask .ui-pop-sheet'))) e.push('C 购物车礼券面板仍给 TabBar 让位（TabBar 已收起）')
  if (!/showCouponModal: true, \.\.\.buildCouponSheet\(this\.data\.coupons, 50\) \}\)/.test(s.coJs)) e.push('C 结算页打开礼券未生成展示行')
  return e
}

if (process.argv.includes('--selftest')) {
  const base = check(SRC)
  if (base.length) { console.error('✗ 自检前提失败\n  - ' + base.join('\n  - ')); process.exit(1) }
  const cases = [
    ['抵达站回到「已达」', { odWxml: SRC.odWxml.replace('<view class="pm-face"><text class="pm-label">已签收</text></view>', '<view class="pm-face"><text class="pm-label">已达</text></view>') }],
    ['圆戳不再隐藏', { odWxml: SRC.odWxml.replace(`wx:if="{{postmark && !(order.status === 'received' && journeyArrived)}}"`, 'wx:if="{{postmark}}"') }],
    ['主操作宽度不强制', { odWxss: SRC.odWxss.replace('  width: 100% !important;\n', '  width: 100%;\n') }],
    ['次级行回到长文案', { odWxml: SRC.odWxml.replace('>我来填地址</view>', '>已拿到地址或送给自己？我来填写收货地址</view>') }],
    ['档案卡入口回到金底', { odWxss: SRC.odWxss.replace('.ga-entry.primary { border-color: var(--brass-400);', '.ga-entry.primary { background: var(--brass-400); border-color: var(--brass-400);') }],
    ['结算页副本漂移', { viewX: SRC.viewX.replace('const DIVIDER_RPX = 72', 'const DIVIDER_RPX = 80') }],
    ['排序改成升序', { view: SRC.view.replace('(Number(b._save) || 0) - (Number(a._save) || 0)', '(Number(a._save) || 0) - (Number(b._save) || 0)'), viewX: SRC.viewX.replace('(Number(b._save) || 0) - (Number(a._save) || 0)', '(Number(a._save) || 0) - (Number(b._save) || 0)') }],
    ['购物车按显示序取券', { cartWxml: SRC.cartWxml.replace('data-index="{{item._idx}}"', 'data-index="{{index}}"') }],
    ['不可用券有单选圈', { coWxml: SRC.coWxml.replace(` wx:if="{{!item._off}}"></view>`, '></view>') }],
    ['购物车不收 TabBar', { cartJs: SRC.cartJs.replace('    this.setTabBarHidden(true);\n', '') }],
    ['购物车可选 0 元券', { cartJs: SRC.cartJs.replace('if (coupon._disabled || (coupon.minSpend && base < coupon.minSpend)) {', 'if (coupon.minSpend && base < coupon.minSpend) {') }],
  ]
  let ok = true
  for (const [name, patch] of cases) {
    const m = { ...SRC, ...patch }
    const changed = Object.keys(patch).some((k) => m[k] !== SRC[k])
    const caught = changed && check(m).length > 0
    console.log(`${caught ? '✓' : '✗'} 注入「${name}」${caught ? '被检出' : changed ? '未检出' : '未命中源码'}`)
    if (!caught) ok = false
  }
  if (!ok) process.exit(1)
  console.log(`✓ check:gift-stamp-coupon-sheet 自检通过（${cases.length} 条内存注入，不写盘）`)
} else {
  const e = check(SRC)
  if (e.length) { console.error('✗ check:gift-stamp-coupon-sheet\n  - ' + e.join('\n  - ')); process.exit(1) }
  console.log('✓ check:gift-stamp-coupon-sheet：签收只盖一枚红色「已签收」、礼赠待填址底栏一主一行等宽、选择礼券排序 / 沉底 / 收起 TabBar')
}
