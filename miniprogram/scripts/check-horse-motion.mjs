#!/usr/bin/env node
/**
 * check:horse-motion —— 「马上有」动画（components/HorseMotion）
 *
 *  H1 精灵图与样式对得上：PNG 尺寸 = 单格 × 网格；wxss 的宽高百分比、steps() 与网格一致，
 *     列动画时长 × 行数 = 行动画时长（差一点就会整匹马跳格）
 *  H2 三张图合计 ≤ 100 KB（在主包里）
 *  H3 不拦点击；减弱动态效果时循环动画停住、送签整段不出现；送签的 done 不依赖 animationend
 *  H4 出错不放动画：EmptyState 失败态不出马
 *  H5 用到的地方都在页面 / 组件自己的 json 里声明
 *  H7 只有加载循环；静立两次、点头一次后停住
 *  H8 商品列表只在首屏出马，翻页不出
 *  H6 禁用场合：支付 / 订单 / 售后 / 退款 / 登录 / 伴宠纪念不得出现
 *
 * 用法：node miniprogram/scripts/check-horse-motion.mjs [--selftest]
 */
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { SHEETS, CELL } from './horse/rig.mjs'

const MP = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const C = 'components/HorseMotion/'
const MAX_BYTES = 100 * 1024
const BANNED = /(?:^|\/)(?:pages\/cart|pay|payment|checkout|orders?|order-[\w-]+|aftersale[\w-]*|refund[\w-]*|login|custom\/pet)(?:\/|$)/

function walk(d, out = []) {
  for (const e of readdirSync(d, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name === 'cloudfunctions') continue
    const p = join(d, e.name)
    if (e.isDirectory()) walk(p, out)
    else if (e.name.endsWith('.wxml')) out.push(p)
  }
  return out
}
const SRC = { wxss: '', js: '', wxml: '', empty: '', list: '', png: {}, users: {} }
const rd = (p) => readFileSync(join(MP, p), 'utf8')
SRC.homeCss = rd('pages/index/index.wxss'); SRC.wxss = rd(C + 'index.wxss'); SRC.js = rd(C + 'index.js'); SRC.wxml = rd(C + 'index.wxml'); SRC.empty = rd('components/EmptyState/index.wxml'); SRC.list = rd('components/ProductList/index.wxml')
for (const k of Object.keys(SHEETS)) { const f = join(MP, C, 'assets', k + '.png'); const b = readFileSync(f); SRC.png[k] = { w: b.readUInt32BE(16), h: b.readUInt32BE(20), bytes: statSync(f).size } }
for (const dir of ['pages', 'subpackages', 'components', 'custom-tab-bar']) for (const f of walk(join(MP, dir))) {
  const t = readFileSync(f, 'utf8').replace(/<!--[\s\S]*?-->/g, '')
  if (/<horse-motion\b/.test(t)) SRC.users[relative(MP, f).replace(/\\/g, '/').replace(/\.wxml$/, '')] = readFileSync(f.replace(/wxml$/, 'json'), 'utf8')
}

function check(s) {
  const e = []
  const css = s.wxss.replace(/\/\*[\s\S]*?\*\//g, '')
  const main = css.split('@media (prefers-reduced-motion: reduce)')
  for (const [k, { cols, rows }] of Object.entries(SHEETS)) {
    const p = s.png[k]
    if (p.w !== cols * CELL[0] || p.h !== rows * CELL[1]) e.push(`H1 ${k}.png 是 ${p.w}×${p.h}，应为 ${cols * CELL[0]}×${rows * CELL[1]}（重跑 make-horse-sprites）`)
    const y = new RegExp(`\\.hm--${k} \\.hm-y \\{ height: (\\d+)%; animation: hm-y ([\\d.]+)s steps\\((\\d+)\\) (infinite|\\d+);`).exec(main[0])
    const x = new RegExp(`\\.hm--${k} \\.hm-x \\{ width: (\\d+)%; animation: hm-x ([\\d.]+)s steps\\((\\d+)\\) (infinite|\\d+);`).exec(main[0])
    if (!x || !y) { e.push(`H1 ${k} 的位移规则缺失`); continue }
    if (+x[1] !== cols * 100 || +x[3] !== cols || +y[1] !== rows * 100 || +y[3] !== rows) e.push(`H1 ${k} 的百分比 / steps 与 ${cols}×${rows} 网格不符`)
    if (Math.abs(+x[2] * rows - +y[2]) > 1e-6) e.push(`H1 ${k} 列时长 × 行数 ≠ 行时长`)
    if (k === 'run' ? x[4] !== 'infinite' || y[4] !== 'infinite' : !(+y[4] >= 1) || +x[4] !== +y[4] * rows) e.push(`H7 ${k} 的次数不对：加载才循环，静立 / 点头播完要停回第 1 帧`)
  }
  const sum = Object.values(s.png).reduce((a, p) => a + p.bytes, 0)
  if (sum > MAX_BYTES) e.push(`H2 精灵图合计 ${sum} B > ${MAX_BYTES} B`)
  for (const sel of ['.hm-wrap', '.hm-pass']) if (!new RegExp(`\\${sel} \\{[^}]*pointer-events: none`).test(main[0])) e.push(`H3 ${sel} 会拦点击`)
  if (!main[1] || Object.keys(SHEETS).some((k) => ['x', 'y'].some((a) => !main[1].includes(`.hm--${k} .hm-${a} { animation: none; }`))) || !/\.hm-pass \{ display: none; \}/.test(main[1])) e.push('H3 减弱动态效果未停住')
  if (/bind:?animationend/.test(s.wxml) || !/setTimeout\([\s\S]*?triggerEvent\('done'\)/.test(s.js)) e.push('H3 done 不应依赖 animationend')
  if (!/<horse-motion wx:elif="\{\{mark === 'horse' && tone !== 'error'\}\}"/.test(s.empty)) e.push('H4 EmptyState 失败态会出马')
  if (!/<horse-motion wx:if="\{\{loading && list\.length === 0\}\}"/.test(s.list)) e.push('H8 商品列表翻页时黑马又跑出来了')
  if (!Object.keys(s.users).length) e.push('H5 没有任何页面在用（扫描失效？）')
  for (const [p, json] of Object.entries(s.users)) {
    if ((JSON.parse(json).usingComponents || {})['horse-motion'] !== '/components/HorseMotion/index') e.push(`H5 ${p}.json 未声明 horse-motion`)
    if (BANNED.test(p)) e.push(`H6 ${p} 是禁用场合`)
  }
  if (!/\.home-refresher \{[^}]*width: 100vw;[^}]*justify-content: center/.test(s.homeCss)) e.push('H9 首页下拉区要写整屏宽并居中（不写宽度，真机上马贴在左边）')
  return e
}

if (process.argv.includes('--selftest')) {
  const base = check(SRC)
  if (base.length) { console.error('✗ 自检前提不成立：\n  - ' + base.join('\n  - ')); process.exit(1) }
  const rep = (k, a, b) => { if (!SRC[k].includes(a)) throw new Error('注入锚点失效：' + a); return { ...SRC, [k]: SRC[k].replace(a, b) } }
  const cases = [
    ['H9', '下拉区没写宽度', rep('homeCss', 'width: 100vw; ', '')],
    ['H1', '图换了没改样式', { ...SRC, png: { ...SRC.png, run: { ...SRC.png.run, w: 1200 } } }],
    ['H1', 'steps 写错', rep('wxss', 'hm-x 0.24s steps(4)', 'hm-x 0.24s steps(5)')],
    ['H1', '时长对不上', rep('wxss', 'hm-x 0.6s steps(5)', 'hm-x 0.5s steps(5)')],
    ['H2', '图变大', { ...SRC, png: { ...SRC.png, idle: { ...SRC.png.idle, bytes: 90000 } } }],
    ['H3', '减弱动态失效', rep('wxss', '.hm-pass { display: none; }', '')],
    ['H3', 'done 靠动画事件', rep('wxml', 'class="hm-pass-run"', 'class="hm-pass-run" bindanimationend="x"')],
    ['H4', '失败态出马', rep('empty', " && tone !== 'error'", '')],
    ['H7', '点头又循环', rep('wxss', 'steps(4) 1;', 'steps(4) infinite;')],
    ['H7', '停在半路', rep('wxss', 'steps(5) 10;', 'steps(5) 9;')],
    ['H8', '翻页出马', rep('list', 'loading && list.length === 0', 'loading')],
    ['H5', '没声明', { ...SRC, users: { ...SRC.users, 'pages/x/index': '{}' } }],
    ['H6', '放进售后页', { ...SRC, users: { ...SRC.users, 'subpackages/business/aftersale-apply/index': '{"usingComponents":{"horse-motion":"/components/HorseMotion/index"}}' } }],
  ]
  for (const [id, name, s] of cases) if (!check(s).some((x) => x.startsWith(id))) { console.error(`✗ 自检：「${name}」没被检出`); process.exit(1) }
  console.log(`✓ check:horse-motion 自检通过（${cases.length} 条内存注入，不写盘）`)
} else {
  const e = check(SRC)
  if (e.length) { console.error('✗ check:horse-motion\n  - ' + e.join('\n  - ')); process.exit(1) }
  console.log(`✓ check:horse-motion：网格一致、合计 ${Object.values(SRC.png).reduce((a, p) => a + p.bytes, 0)} B、减弱动态可停、失败态与禁用场合不出马；${Object.keys(SRC.users).length} 处在用`)
}
