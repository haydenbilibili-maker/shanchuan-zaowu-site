#!/usr/bin/env node
/**
 * check:postmark —— 邮戳规范（2026-12-01 产品负责人点名重做）
 *
 *  P1 状态 → 邮戳：每个订单状态落到规定的油墨 / 形状 / 中文（见 order-detail/postmark.js 表头），
 *     礼赠单发货前用金色礼赠戳，中文最多 4 个字，日期取该状态发生那天
 *  P2 素材：七枚邮戳图都在 assets/postmarks/ 下，单张 ≤ 16 KiB；生成器在 scripts/design/gen-postmarks.py
 *  P3 页面：一单一枚圆戳；签收且旅程已到抵达站时只留旅程的红色矩形戳；邮戳不可点、读屏念「邮戳：xx」
 *  P4 样式：五种油墨与图同色；无发光（box-shadow / text-shadow / filter）
 *  P5 售罄（2026-12-01）：主包 assets/postmarks/soldout.png；Postmark 组件不可点、读屏、图坏整枚不显示、照片上垫圆底；
 *     商品卡 / 分类 / 购物车 / 积分商城 / 详情头图五处都用 <post-mark kind="soldout"> 且 backed，并在 json 本地声明
 *
 * 用法：node miniprogram/scripts/check-postmark.mjs [--selftest]
 */
import { readFileSync, statSync, existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'

const MP = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const OD = 'subpackages/business/order-detail'
const ASSETS = 'subpackages/business/assets/postmarks'
const KINDS = ['office', 'returns', 'transit', 'delivered', 'gift', 'void', 'arrive']
const SOLDOUT_USES = [
  ['components/ProductCard/index', 'size="md" still backed'],
  ['pages/category/index', 'size="md" still backed'],
  ['pages/cart/index', 'size="sm" still backed'],
  ['subpackages/business/components/WalletPanelPoints/index', 'size="md" still backed'],
  ['subpackages/feature/detail/index', 'size="lg" backed'],
]
const PM = 'components/Postmark/index'
const SRC = {
  pmJs: readFileSync(join(MP, PM + '.js'), 'utf8'),
  pmWxml: readFileSync(join(MP, PM + '.wxml'), 'utf8'),
  pmWxss: readFileSync(join(MP, PM + '.wxss'), 'utf8'),
  ...Object.fromEntries(SOLDOUT_USES.flatMap(([p]) => [[p + '.wxml', readFileSync(join(MP, p + '.wxml'), 'utf8')], [p + '.json', readFileSync(join(MP, p + '.json'), 'utf8')]])),
  cardWxss: readFileSync(join(MP, 'components/ProductCard/index.wxss'), 'utf8'),
  catWxss: readFileSync(join(MP, 'pages/category/index.wxss'), 'utf8'),
  cartWxss: readFileSync(join(MP, 'pages/cart/index.wxss'), 'utf8'),
  pointsWxss: readFileSync(join(MP, 'subpackages/business/components/WalletPanelPoints/index.wxss'), 'utf8'),
  pm: readFileSync(join(MP, OD, 'postmark.js'), 'utf8'),
  wxml: readFileSync(join(MP, OD, 'index.wxml'), 'utf8'),
  wxss: readFileSync(join(MP, OD, 'index.wxss'), 'utf8'),
  js: readFileSync(join(MP, OD, 'index.js'), 'utf8'),
}

const CASES = [
  [{ status: 'pending_pay' }, {}, 'office', '待付款'],
  [{ status: 'fulfilling' }, {}, 'office', '确认中'],
  [{ status: 'paid' }, {}, 'office', '待发货'],
  [{ status: 'paid', storePickup: true }, {}, 'office', '待自取'],
  [{ status: 'ready_pickup' }, {}, 'office', '待自取'],
  [{ status: 'paid_awaiting_address' }, { isGiftOrder: true, giftAwaiting: true }, 'gift', '待填址'],
  [{ status: 'paid' }, { isGiftOrder: true }, 'gift', '待发货'],
  [{ status: 'shipped', logistics: { shipTime: '2026-12-02T08:00:00+08:00' } }, { isGiftOrder: true }, 'transit', '运输中', '12·02'],
  [{ status: 'received', receiveTime: '2026-12-05T10:00:00+08:00' }, {}, 'delivered', '已签收', '12·05'],
  [{ status: 'aftersales' }, {}, 'returns', '售后中'],
  [{ status: 'refunding' }, {}, 'returns', '退款中'],
  [{ status: 'refund_approved' }, {}, 'returns', '退款中'],
  [{ status: 'expired_refunding' }, {}, 'returns', '退款中'],
  [{ status: 'refund_rejected' }, {}, 'returns', '未通过'],
  [{ status: 'refunded' }, {}, 'void', '已退款'],
  [{ status: 'cancelled' }, {}, 'void', '已取消'],
  [{ status: 'void' }, {}, 'void', '已取消'],
  [{ status: 'paid' }, { depositLabel: '已付定金' }, 'office', '已付定金'],
  [{ status: 'paid' }, { depositLabel: '定金已付 · 尾款待付' }, 'office', '待发货'],
]

function check(s, sizes) {
  const e = []
  let resolvePostmark
  try {
    const m = { exports: {} }
    vm.runInNewContext(s.pm, { module: m, exports: m.exports, Number, Date, String })
    resolvePostmark = m.exports.resolvePostmark
  } catch (err) { return ['P1 postmark.js 无法加载：' + err.message] }
  for (const [o, ctx, kind, label, date] of CASES) {
    const r = resolvePostmark(o, ctx)
    const tag = `${o.status}${ctx.isGiftOrder ? '（礼赠）' : ''}${ctx.depositLabel ? '（定金）' : ''}`
    if (!r || r.kind !== kind) e.push(`P1 ${tag} 应为 ${kind}，实为 ${r && r.kind}`)
    if (!r || r.label !== label) e.push(`P1 ${tag} 中文应为「${label}」，实为「${r && r.label}」`)
    if (r && r.label.length > 4) e.push(`P1 ${tag} 中文超过 4 字`)
    if (date && (!r || r.date !== date)) e.push(`P1 ${tag} 日期应为 ${date}，实为 ${r && r.date}`)
    if (r && r.shape !== (kind === 'void' ? 'rect' : 'round')) e.push(`P1 ${tag} 形状不对`)
  }
  for (const k of KINDS) {
    const sz = sizes[k]
    if (sz == null) e.push(`P2 缺邮戳图 ${ASSETS}/${k}.png`)
    else if (sz > 16 * 1024) e.push(`P2 ${k}.png ${(sz / 1024).toFixed(1)} KiB 超过 16 KiB`)
  }
  if (!existsSync(join(MP, '..', 'scripts/design/gen-postmarks.py'))) e.push('P2 缺生成器 scripts/design/gen-postmarks.py')
  const marks = s.wxml.match(/class="pm pm--\{\{postmark\.shape\}\}/g) || []
  if (marks.length !== 1) e.push(`P3 面单圆戳应恰好一处（实为 ${marks.length}）`)
  if (!/wx:if="\{\{postmark && !\(order\.status === 'received' && journeyArrived\)\}\}"/.test(s.wxml)) e.push('P3 签收后面单圆戳未让位给旅程矩形戳')
  if (!/aria-label="邮戳：\{\{postmark\.label\}\}"/.test(s.wxml)) e.push('P3 邮戳缺读屏名')
  if (!/\.pm \{[^}]*pointer-events: none;/.test(s.wxss)) e.push('P3 邮戳会挡住下方按钮（须 pointer-events: none）')
  if (!/postmark: resolvePostmark\(data, \{/.test(s.js)) e.push('P3 页面未用 resolvePostmark')
  const ink = {
    office: '98, 132, 190', transit: '104, 160, 118', delivered: '204, 76, 60', gift: '204, 170, 104', void: '146, 138, 126',
  }
  for (const [k, rgb] of Object.entries(ink)) {
    if (!new RegExp(`\\.pm--${k} \\.pm-face[^{]*\\{ color: rgb\\(${rgb}\\); \\}`).test(s.wxss)) e.push(`P4 ${k} 油墨色与图不一致`)
  }
  const pmCss = s.wxss.slice(s.wxss.indexOf('/* ── 邮戳系统'), s.wxss.indexOf('.holes {')).replace(/\/\*[\s\S]*?\*\//g, '')
  if (/box-shadow|text-shadow|filter\s*:/.test(pmCss)) e.push('P4 邮戳样式里有发光 / 阴影 / 滤镜')
  // P5 售罄
  if (sizes.soldout == null) e.push('P5 缺主包售罄邮戳图 assets/postmarks/soldout.png')
  else if (sizes.soldout > 16 * 1024) e.push('P5 soldout.png 超过 16 KiB')
  if (!/wx:if="\{\{src && !failed\}\}"/.test(s.pmWxml) || !/binderror="onArtError"/.test(s.pmWxml)) e.push('P5 组件图坏时没有整枚隐藏')
  if (!/aria-label="邮戳：\{\{label\}\}"/.test(s.pmWxml)) e.push('P5 组件缺读屏名')
  if (!/<view class="pm-disc" wx:if="\{\{backed\}\}"><\/view>/.test(s.pmWxml)) e.push('P5 组件缺照片圆底')
  const pmc = s.pmWxss.replace(/\/\*[\s\S]*?\*\//g, '')
  if (!/\.pm \{[^}]*pointer-events: none;/.test(pmc)) e.push('P5 组件会挡点击')
  if (/box-shadow|text-shadow|filter\s*:/.test(pmc)) e.push('P5 组件里有发光 / 阴影 / 滤镜')
  if (!/MAIN_KINDS = \{ soldout: true[,} ]/.test(s.pmJs)) e.push('P5 售罄图应取主包（各分包与主包页面共用）')
  for (const [p, attrs] of SOLDOUT_USES) {
    if (!s[p + '.wxml'].includes(`<post-mark kind="soldout"`) || !s[p + '.wxml'].includes(attrs)) e.push(`P5 ${p} 售罄未用邮戳组件（${attrs}）`)
    let j = {}
    try { j = JSON.parse(s[p + '.json']) } catch { e.push(`P5 ${p}.json 不是合法 JSON`) }
    if ((j.usingComponents || {})['post-mark'] !== '/components/Postmark/index') e.push(`P5 ${p}.json 未本地声明 post-mark`)
  }
  // P6 售罄置灰蒙层（2026-12-01 产品负责人：要更明显）
  const strongVeil = (css) => /\.soldout-veil \{[^}]*rgba\(20, ?19, ?17, ?0?\.4[6-9]|rgba\(20, ?19, ?17, ?0?\.5/.test(css)
  const strongGrey = (css) => /grayscale\(0\.[67]/.test(css)
  if (!strongVeil(s.cardWxss) || !strongGrey(s.cardWxss)) e.push('P6 商品卡售罄蒙层/去色不够（应为渐变 ≈.46–.6 + grayscale ≈0.7）')
  if (!strongVeil(s.catWxss) || !strongGrey(s.catWxss)) e.push('P6 分类页售罄蒙层/去色不够')
  if (!/\.thumb-mask\.sold \{[^}]*rgba\(20, ?19, ?17, ?0?\.5/.test(s.cartWxss)) e.push('P6 购物车售罄遮罩不够明显（≈.5）')
  if (!/\.sold-out-mask \{[^}]*rgba\(20, ?19, ?17, ?0?\.5/.test(s.pointsWxss)) e.push('P6 积分商城售罄遮罩不够明显（≈.5）')
  return e
}

const SIZES = Object.fromEntries(KINDS.map((k) => {
  const p = join(MP, ASSETS, `${k}.png`)
  return [k, existsSync(p) ? statSync(p).size : null]
}))
{
  const p = join(MP, 'assets/postmarks/soldout.png')
  SIZES.soldout = existsSync(p) ? statSync(p).size : null
}

if (process.argv.includes('--selftest')) {
  const base = check(SRC, SIZES)
  if (base.length) { console.error('✗ 自检前提失败\n  - ' + base.join('\n  - ')); process.exit(1) }
  const cases = [
    ['运输中改成蓝戳', { pm: SRC.pm.replace("case 'shipped': kind = 'transit';", "case 'shipped': kind = 'office';") }, SIZES],
    ['礼赠单不再用金戳', { pm: SRC.pm.replace('if (c.isGiftOrder && kind ===', 'if (false && c.isGiftOrder && kind ===') }, SIZES],
    ['定金长文案塞进圆心', { pm: SRC.pm.replace('String(c.depositLabel).length <= 4', 'String(c.depositLabel).length <= 40') }, SIZES],
    ['签收日期取下单日', { pm: SRC.pm.replace("when = (o && (o.receiveTime || o.pickupClaimedAt))", 'when = o && o.createTime') }, SIZES],
    ['缺一张邮戳图', {}, { ...SIZES, gift: null }],
    ['邮戳图过大', {}, { ...SIZES, transit: 40 * 1024 }],
    ['签收后圆戳不让位', { wxml: SRC.wxml.replace(`wx:if="{{postmark && !(order.status === 'received' && journeyArrived)}}"`, 'wx:if="{{postmark}}"') }, SIZES],
    ['邮戳挡点击', { wxss: SRC.wxss.replace(/(\.pm \{[^}]*)pointer-events: none;/, '$1') }, SIZES],
    ['缺售罄图', {}, { ...SIZES, soldout: null }],
    ['商品卡回到文字售罄', { 'components/ProductCard/index.wxml': SRC['components/ProductCard/index.wxml'].replace('<post-mark kind="soldout" label="售罄" size="md" still backed />', '<text>售罄</text>') }, SIZES],
    ['购物车不垫圆底', { 'pages/cart/index.wxml': SRC['pages/cart/index.wxml'].replace('size="sm" still backed', 'size="sm" still') }, SIZES],
    ['积分商城漏声明', { 'subpackages/business/components/WalletPanelPoints/index.json': SRC['subpackages/business/components/WalletPanelPoints/index.json'].replace('"post-mark"', '"post-x"') }, SIZES],
    ['组件图坏不隐藏', { pmWxml: SRC.pmWxml.replace('wx:if="{{src && !failed}}"', 'wx:if="{{src}}"') }, SIZES],
    ['售罄蒙层退回轻遮罩', { cardWxss: SRC.cardWxss.replace('rgba(20, 19, 17, 0.46)', 'rgba(26, 24, 20, 0.32)').replace('grayscale(0.72)', 'grayscale(0.32)'), catWxss: SRC.catWxss.replace('rgba(20,19,17,.46)', 'rgba(26,24,20,.32)').replace('grayscale(0.72)', 'grayscale(0.32)') }, SIZES],
    ['绿墨改色', { wxss: SRC.wxss.replace('.pm--transit .pm-face { color: rgb(104, 160, 118); }', '.pm--transit .pm-face { color: rgb(60, 200, 90); }') }, SIZES],
  ]
  let ok = true
  for (const [name, patch, sizes] of cases) {
    const m = { ...SRC, ...patch }
    const caught = check(m, sizes).length > 0
    console.log(`${caught ? '✓' : '✗'} 注入「${name}」${caught ? '被检出' : '未检出'}`)
    if (!caught) ok = false
  }
  if (!ok) process.exit(1)
  console.log(`✓ check:postmark 自检通过（${cases.length} 条内存注入，不写盘）`)
} else {
  const e = check(SRC, SIZES)
  if (e.length) { console.error('✗ check:postmark\n  - ' + e.join('\n  - ')); process.exit(1) }
  console.log(`✓ check:postmark：${CASES.length} 种状态落到规定的油墨 / 形状 / 中文 / 日期，7 枚邮戳图齐全且各 ≤16 KiB，一单一枚、签收让位、不挡点击、无发光；售罄邮戳 5 处统一`)
}
