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
 *  H9 首页下拉区写整屏宽并居中
 *  H10 点它应一声（真跑组件 JS）：只有 tappable 的静立可点；连点只应一次；点头图没加载出来也会收场；离开页面不留计时
 *  H11 首页下拉（真跑 pullHorse.wxs）：拉到刷新线正好居中、往回推会退、一次下拉只通知逻辑层一次；刷新完先跑走再收起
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
SRC.homeCss = rd('pages/index/index.wxss'); SRC.homeX = rd('pages/index/index.wxml'); SRC.homeJs = rd('pages/index/index.js'); SRC.pull = rd('utils/pullHorse.wxs'); SRC.wxss = rd(C + 'index.wxss'); SRC.js = rd(C + 'index.js'); SRC.wxml = rd(C + 'index.wxml'); SRC.empty = rd('components/EmptyState/index.wxml'); SRC.list = rd('components/ProductList/index.wxml')
for (const k of Object.keys(SHEETS)) { const f = join(MP, C, 'assets', k + '.png'); const b = readFileSync(f); SRC.png[k] = { w: b.readUInt32BE(16), h: b.readUInt32BE(20), bytes: statSync(f).size } }
for (const dir of ['pages', 'subpackages', 'components', 'custom-tab-bar']) for (const f of walk(join(MP, dir))) {
  const t = readFileSync(f, 'utf8').replace(/<!--[\s\S]*?-->/g, '')
  if (/<horse-motion\b/.test(t)) SRC.users[relative(MP, f).replace(/\\/g, '/').replace(/\.wxml$/, '')] = readFileSync(f.replace(/wxml$/, 'json'), 'utf8')
}

/** 组件台架：计时器由测试推进 */
function horse(js, data) {
  let def
  let now = 0
  let id = 0
  const timers = new Map()
  const log = { buzz: 0 }
  const setT = (f, ms) => { timers.set(++id, { f, at: now + ms }); return id }
  new Function('Component', 'wx', 'setTimeout', 'clearTimeout', js)((d) => { def = d }, { vibrateShort: () => { log.buzz += 1 } }, setT, (t) => timers.delete(t))
  const c = { ...def.methods, data: { ...def.data, state: 'idle', tappable: true, ...data }, setData(o) { Object.assign(this.data, o) }, triggerEvent() {} }
  const tick = (ms) => { now += ms; for (const [k, t] of [...timers]) if (t.at <= now) { timers.delete(k); t.f() } }
  return { c, log, timers, tick, leave: () => def.lifetimes.detached.call(c) }
}

function checkGreet(s, e) {
  const need = (ok, m) => { if (!ok) e.push('H10 ' + m) }
  let h = horse(s.js, {})
  h.c.onTap(); h.c.onTap()
  need(h.log.buzz === 1 && h.c.data.greeting === 'wait', '连点应只应一次')
  h.c.onNodReady(); need(h.c.data.greeting === 'on', '点头图好了没有换上')
  h.tick(1700); need(h.c.data.greeting === 'on', '点头没演完就被撤下')
  h.tick(400); need(h.c.data.greeting === '' && !h.timers.size, '应完没有回到静立')
  h = horse(s.js, {}); h.c.onTap(); h.tick(3000); need(h.c.data.greeting === '', '点头图加载不出来时卡住，再也点不动')
  h = horse(s.js, {}); h.c.onTap(); h.leave(); need(!h.timers.size, '离开页面后还留着计时')
  for (const d of [{ tappable: false }, { state: 'run' }]) { h = horse(s.js, d); h.c.onTap(); need(!h.log.buzz && !h.c.data.greeting, '不该应的场合应了') }
  need(/\.hm-wrap\.is-tappable \{ pointer-events: auto; \}/.test(s.wxss) && /bindtap="onTap"/.test(s.wxml), '点不到马')
}

function checkPull(s, e) {
  const need = (ok, m) => { if (!ok) e.push('H11 ' + m) }
  const m = { exports: {} }
  new Function('module', s.pull)(m)
  const ds = { horse: false }
  const calls = []
  let x = null
  const owner = { callMethod: (n) => { calls.push(n); ds.horse = true }, selectComponent: (q) => (q === '.home-horse' ? { setStyle: (o) => { x = +/translateX\((-?\d+)vw\)/.exec(o.transform)[1] } } : null) }
  const at = (dy) => { m.exports.pulling({ instance: { getDataset: () => ds }, detail: { dy } }, owner); return x }
  const line = +(/refresher-threshold="(\d+)"/.exec(s.homeX) || [])[1]
  need(at(0) <= -55 && at(line / 2) < 0 && at(line / 2) > at(0), '没有跟着手走进来')
  need(at(line) === 0 && at(line * 2) === 0, '拉到刷新线时应正好居中')
  need(at(line / 3) < 0, '往回推时没有退回去')
  need(calls.length === 1 && calls[0] === 'onHomeRefresherPulling', '拉一次反复通知逻辑层，会卡')
  need(/data-horse="\{\{homePulling\}\}"/.test(s.homeX) && /bindrefresherpulling="\{\{pullHorse\.pulling\}\}"/.test(s.homeX) && /class="home-horse /.test(s.homeX), '首页没接上跟手')
  need(/homeHorseOff: true \}\);\s*setTimeout\(\(\) => this\.setData\(\{ homeRefreshing: false \}\), \d+\)/.test(s.homeJs), '刷新完应先跑走再收起')
  need(/onHomeRefresherEnd\(\) \{[^}]*homeHorseOff: false/.test(s.homeJs), '收起后没复位，下次下拉马不在')
  need(/prefers-reduced-motion: reduce\) \{ \.home-horse\.is-off \{ animation: none; \} \}/.test(s.homeCss), '减弱动态效果未停住')
}

function check(s) {
  const e = []
  for (const f of [checkGreet, checkPull]) { try { f(s, e) } catch (x) { e.push(`${f === checkGreet ? 'H10' : 'H11'} 中断：${x.message}`) } }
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
  if (!main[1] || Object.keys(SHEETS).some((k) => ['x', 'y'].some((a) => !main[1].includes(`.hm--${k} .hm-${a} { animation: none; }`))) || !/\.hm-pass \{ display: none; \}/.test(main[1]) || !/\.hm-ground \{ display: none; \}/.test(main[1])) e.push('H3 减弱动态效果未停住')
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
    ['H10', '连点反复震', rep('js', " || this.data.greeting) return", ') return')],
    ['H10', '图坏了卡住', rep('js', "      // 图一直没加载出来也要能收场，下次还能再点\n      this._greetTimer = setTimeout(() => this.endGreet(), GREET_MS)\n", '')],
    ['H10', '默认就拦点击', rep('js', '!this.data.tappable || ', '')],
    ['H11', '刷新线改了马不居中', rep('homeX', 'refresher-threshold="64"', 'refresher-threshold="40"')],
    ['H11', '每帧都通知', rep('pull', '!e.instance.getDataset().horse', 'true')],
    ['H11', '收起不复位', rep('homeJs', 'homePulling: false, homeHorseOff: false }', 'homePulling: false }')],
    ['H3', '地面线不停', rep('wxss', '  .hm-ground { display: none; }\n', '')],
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
