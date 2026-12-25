#!/usr/bin/env node
/**
 * 跟手交互与等待体验守卫（2026-12-25）：真跑两份 WXS（模拟触摸）+ 真跑鉴定页 JS（模拟云函数）。
 *
 *  T1 弹层：只从顶端起手才拖；拖过线 / 轻甩才收，且只通知一次；没过线弹回；逻辑层没收就弹回，不留半截
 *  T2 每个接了拖拽的弹层：四个手势齐全，data-close 与所在遮罩点一下的关法是同一个方法，且方法真的存在
 *  T3 日历：横推跟手、竖滑不拦滚动、左缘让给系统返回、首尾两天翻不过去、推过线只翻一次
 *  T4 日历：换好新的一天 / 按钮翻页前都要归位（turnKey），否则日签停在屏外或掀页动画不播
 *  T5 鉴定：守着等 → 停半拍再进结果；说了「不等了」/ 切走 → 不跳页，只留条子；离开本页 → 什么都不弹；失败同理
 *  T6 鉴定：计时器在成功 / 失败 / 离开时都停；鉴定中再点框不会开第二张
 *  T7 米白标本牌上不用金字（对比 ≥ 4.5）
 * --selftest：内存注入，不写盘
 */
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const MP = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const rd = (p) => readFileSync(join(MP, p), 'utf8')
const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return f === 'node_modules' ? [] : statSync(p).isDirectory() ? walk(p) : p.endsWith('.wxml') ? [p] : [] })
const SRC = {
  drag: rd('utils/sheetDrag.wxs'), turn: rd('subpackages/content/calendar/utils/pageTurn.wxs'),
  cal: rd('subpackages/content/calendar/index/index.js'), calX: rd('subpackages/content/calendar/index/index.wxml'),
  ident: rd('subpackages/feature/identify/index.js'), tips: rd('subpackages/feature/utils/lookTips.js'),
  card: rd('subpackages/feature/components/SpeciesCard/index.wxss'), sheets: {}
}
for (const dir of ['pages', 'subpackages', 'components']) for (const f of walk(join(MP, dir))) {
  const x = readFileSync(f, 'utf8')
  if (x.includes('sheetDrag.')) SRC.sheets[relative(MP, f)] = { x, js: readFileSync(f.replace(/wxml$/, 'js'), 'utf8') }
}

// ———— WXS 台架：时钟与动画帧由测试推进 ————
function bench(code) {
  let now = 0
  let q = []
  const m = { exports: {} }
  new Function('module', 'getDate', code)(m, () => ({ getTime: () => now }))
  const calls = []
  const st = {}
  let style = {}
  const cls = new Set()
  const ins = {
    getState: () => st, setStyle: (s) => { style = { ...style, ...s } }, getBoundingClientRect: () => ({ top: 300, height: 500 }),
    requestAnimationFrame: (f) => { q.push(f) }
  }
  const under = { addClass: (c) => cls.add(c), removeClass: (c) => cls.delete(c) }
  const owner = { callMethod: (n, a) => calls.push([n, a]), selectComponent: () => under }
  const ev = (x, y, ds) => ({ instance: ins, touches: [{ clientX: x, clientY: y }], currentTarget: { dataset: ds || {} } })
  return {
    M: m.exports, calls, st, cls, owner, ins, style: () => style, ev,
    tick(ms) { for (let t = 0; t < ms; t += 16) { now += 16; const r = q; q = []; r.forEach((f) => f()) } },
    drag(from, to, ms, ds) {
      m.exports.start(ev(from[0], from[1], ds), owner)
      const got = []
      for (let i = 1; i <= 5; i++) { now += ms / 5; got.push(m.exports.move(ev(from[0] + ((to[0] - from[0]) * i) / 5, from[1] + ((to[1] - from[1]) * i) / 5, ds), owner)) }
      m.exports.end(ev(to[0], to[1], ds), owner)
      return got
    }
  }
}

function checkDrag(S, e) {
  const need = (c, m) => { if (!c) e.push(m) }
  const ds = { close: 'closeX' }
  let b = bench(S.drag)
  b.drag([100, 480], [100, 700], 300, ds); b.tick(900)
  need(!b.calls.length && !b.style().transform, 'T1 从正文起手也把弹层拖走了（会拦住里面的滚动）')
  b = bench(S.drag)
  b.drag([100, 310], [100, 360], 600, ds); b.tick(900)
  need(!b.calls.length && /translateY\(0px\)/.test(b.style().transform || ''), 'T1 没拖过线应弹回')
  b = bench(S.drag)
  const r = b.drag([100, 310], [100, 460], 500, ds)
  need(r.every((x) => x === false), 'T1 拖动时没有拦住底下页面滚动')
  need(b.style().animation === 'none', 'T1 不清掉进场动画，拖动位移不生效')
  b.tick(100); need(!b.calls.length, 'T1 还没滑到底就收起，会闪断')
  b.tick(300); need(b.calls.length === 1 && b.calls[0][0] === 'closeX', 'T1 拖过线应通知收起一次')
  b.tick(900); need(b.calls.length === 1, 'T1 重复通知收起')
  need(/translateY\(0px\)/.test(b.style().transform), 'T1 逻辑层没收时应弹回原位')
  b = bench(S.drag)
  b.drag([100, 310], [100, 355], 60, ds); b.tick(400)
  need(b.calls.length === 1, 'T1 轻甩应收起')
  b = bench(S.drag)
  b.drag([100, 340], [100, 200], 300, ds); b.tick(400)
  need(!b.calls.length, 'T1 往上拖不应收起')
  // T2
  need(Object.keys(S.sheets).length >= 10, `T2 接了拖拽的页面只剩 ${Object.keys(S.sheets).length} 个`)
  for (const [f, { x, js }] of Object.entries(S.sheets)) {
    need(/<wxs src="[^"]*sheetDrag\.wxs" module="sheetDrag" \/>/.test(x), `T2 ${f} 没引入 sheetDrag`)
    for (const m of x.matchAll(/<view class="ui-pop-mask([^>]*)>\s*<view class="ui-pop-sheet([^>]*)>/g)) {
      const c = /data-close="(\w+)"/.exec(m[2])
      if (!c) continue
      const tap = /(?:bind|catch)tap="(\w+)"/.exec(m[1])
      need(tap && tap[1] === c[1], `T2 ${f} 拖下去用 ${c[1]}，点遮罩用 ${tap ? tap[1] : '无'} —— 两种关法要一致`)
      need(new RegExp(`\\b${c[1]}\\s*[(:]`).test(js), `T2 ${f} 没有 ${c[1]} 这个方法`)
      need(['start', 'move', 'end', 'cancel'].every((k) => m[2].includes(`{{sheetDrag.${k}}}`)), `T2 ${f} 手势没接全`)
    }
  }
}

function checkTurn(S, e) {
  const need = (c, m) => { if (!c) e.push(m) }
  let b = bench(S.turn)
  let r = b.drag([300, 300], [100, 310], 400, { index: 50 })
  need(b.calls.length === 1 && b.calls[0][0] === 'onPageTurned' && b.calls[0][1].delta === 1, 'T3 往左推应翻到后一天')
  need(b.cls.has('show-next') && r[4] === false, 'T3 横推时应露出后一天并拦住页面滚动')
  b.drag([300, 300], [100, 310], 400, { index: 50 })
  need(b.calls.length === 1, 'T3 还没归位就能再翻，会跳两天')
  b.M.settle(1, 0, b.owner, b.ins)
  need(b.style().transform === '' && b.style().animation === '' && !b.cls.size, 'T4 换好新的一天后没有归位')
  b.drag([100, 300], [300, 300], 400, { index: 51 })
  need(b.calls.length === 2 && b.calls[1][1].delta === -1, 'T3 往右推应翻到前一天')
  b = bench(S.turn)
  r = b.drag([200, 300], [190, 500], 300, { index: 50 })
  need(!b.calls.length && r.every((x) => x === true) && !b.style().transform, 'T3 竖滑被当成翻页（会挡住滚动）')
  b = bench(S.turn)
  b.drag([10, 300], [250, 300], 300, { index: 50 })
  need(!b.calls.length && !b.style().transform, 'T3 左缘起手应让给系统返回')
  for (const [i, x] of [[0, 330], [364, 40]]) {
    b = bench(S.turn)
    b.drag([180, 300], [x, 300], 200, { index: i })
    need(!b.calls.length && !b.cls.size, `T3 第 ${i} 天不应再翻过去`)
  }
  b = bench(S.turn)
  b.drag([200, 300], [150, 300], 900, { index: 50 })
  need(!b.calls.length && /translate3d\(0px/.test(b.style().transform), 'T3 没推过线应弹回')
  need(/change:turnkey="\{\{pageTurn\.settle\}\}"/.test(S.calX) && /data-index="\{\{day\.index\}\}"/.test(S.calX), 'T4 日签没接归位信号')
  const step = (/\n  step\(delta\) \{[\s\S]*?\n  \},/.exec(S.cal) || [''])[0]
  const turned = (/\n  onPageTurned\(e\) \{[\s\S]*?\n  \},/.exec(S.cal) || [''])[0]
  need(/flip:[^\n]*turnKey: this\.data\.turnKey \+ 1/.test(step), 'T4 按钮翻页前没清掉拖动留下的样式，掀页动画不播')
  need((turned.match(/turnKey: this\.data\.turnKey \+ 1/g) || []).length === 2, 'T4 推过线后每条路都要归位')
}

// ———— 鉴定页真跑 ————
async function runIdentify(S, script) {
  const log = { nav: [], modal: 0, toast: 0, timers: new Set(), calls: 0 }
  let release
  const gate = new Promise((ok) => { release = ok })
  let def
  const req = (p) => {
    if (/lookTips/.test(p)) { const m = { exports: {} }; new Function('module', S.tips)(m); return m.exports }
    if (/identifyImage/.test(p)) return { compressToMaxSize: async (x) => x, isAllowedImage: () => true }
    if (/identifyFailure/.test(p)) return { identifyFailureCopy: () => ({ title: '没认出来', content: '换个角度再拍' }) }
    if (/trackBehavior/.test(p)) return { trackBehavior() {} }
    if (/appModal/.test(p)) return { openAppModal: () => { log.modal += 1 } }
    if (/contentDisplayFlags/.test(p)) return { fetchContentDisplayFlags: async () => ({ flags: { showAiIdentify: true } }), toastAiIdentifyClosed() {} }
    return { pageShareAppMessage() {}, pageShareTimeline() {} }
  }
  const wx = {
    getStorageSync: () => '', setStorageSync() {}, vibrateShort() {}, showToast: () => { log.toast += 1 }, navigateTo: (o) => log.nav.push(o.url),
    chooseMedia: (o) => o.success({ tempFiles: [{ tempFilePath: '/a.jpg' }] }),
    cloud: {
      uploadFile: (o) => { setTimeout(() => o.success({ fileID: 'cloud://x' }), 0) },
      callFunction: async ({ data }) => {
        if (data.action) return { result: { success: true, data: [] } }
        log.calls += 1
        await gate
        return script.fail ? { result: { success: false, msg: 'x' } } : { result: { success: true, data: { record_id: 'r1', species_info: { species_name_zh: '大蓝闪蝶' } } } }
      }
    }
  }
  const setI = (f, ms) => { const t = setInterval(f, ms); log.timers.add(t); return t }
  const clrI = (t) => { clearInterval(t); log.timers.delete(t) }
  const fastT = (f, ms) => setTimeout(f, Math.min(ms, 5))
  new Function('Page', 'wx', 'require', 'setInterval', 'clearInterval', 'setTimeout', 'console', S.ident)((d) => { def = d }, wx, req, setI, clrI, fastT, { error() {}, warn() {}, log() {} })
  const pg = Object.create(def)
  pg.data = JSON.parse(JSON.stringify(def.data))
  pg.setData = function (o) { Object.assign(this.data, o) }
  pg.onShow()
  const job = pg.onTakePhoto()
  await new Promise((r) => setTimeout(r, 15))
  await script.during(pg, log)
  release()
  await job
  await new Promise((r) => setTimeout(r, 15))
  const timers = log.timers.size
  log.timers.forEach((t) => clearInterval(t))
  return { ...log, timers, d: pg.data }
}

async function checkIdentify(S, e) {
  const need = (c, m) => { if (!c) e.push(m) }
  let r = await runIdentify(S, { during: (p) => { need(p.data.watching && p.data.lookTip && p.data.clock === '0:00', 'T5 等待卡应有计时与看实物的提示') } })
  need(r.nav.length === 1 && /record_id=r1&fresh=1/.test(r.nav[0]) && !r.d.doneNote && !r.d.busy, 'T5 守着等应进结果页')
  need(!r.timers, 'T6 成功后计时没停')
  r = await runIdentify(S, { during: async (p) => { p.onLeaveWait(); p.onFrameTap(); need(p.data.watching, 'T6 鉴定中点框应回到等待卡'); p.onLeaveWait(); await 0 } })
  need(r.calls === 1, 'T6 鉴定中又开了第二张')
  need(!r.nav.length && r.d.doneNote && r.d.doneNote.ok && /大蓝闪蝶/.test(r.d.doneNote.title) && !r.d.busy, 'T5 说了不等，就不能再自动跳页，要留条子')
  r = await runIdentify(S, { during: (p) => p.onHide() })
  need(!r.nav.length && r.d.doneNote, 'T5 切走后不能把人拽回结果页')
  r = await runIdentify(S, { during: (p) => p.onUnload() })
  need(!r.nav.length && !r.modal && !r.d.doneNote && !r.timers, 'T5 离开本页后不能再跳页或弹框')
  r = await runIdentify(S, { fail: true, during: () => {} })
  need(r.modal === 1 && !r.d.busy && !r.d.watching && !r.timers, 'T5 守着等时失败应弹说明并收起等待卡')
  r = await runIdentify(S, { fail: true, during: (p) => p.onLeaveWait() })
  need(!r.modal && r.d.doneNote && !r.d.doneNote.ok, 'T5 后台失败应留条子，不弹框')
}

function checkInk(S, e) {
  const lum = (h) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }; const n = parseInt(h.slice(1), 16); return 0.2126 * f(n >> 16) + 0.7152 * f((n >> 8) & 255) + 0.0722 * f(n & 255) }
  for (const sel of ['.name-latin', '.name-zh', '.prot-tag.tone-warn .prot-val', '.prot-tag.tone-info .prot-val', '.prot-summary']) {
    const b = new RegExp(sel.replace(/\./g, '\\.') + ' \\{([^}]*)\\}').exec(S.card)
    const c = b && /color:\s*(#[0-9a-fA-F]{6})/.exec(b[1])
    const k = c ? (lum('#FAF6ED') + 0.05) / (lum(c[1]) + 0.05) : 0
    if (k < 4.5) e.push(`T7 标本牌 ${sel} 在米白底上对比 ${k.toFixed(1)}，读不清`)
  }
}

async function check(S) {
  const e = []
  for (const f of [checkDrag, checkTurn, checkIdentify, checkInk]) { try { await f(S, e) } catch (x) { e.push(`${f.name} 中断：${x.message}`) } }
  return e
}

if (process.argv.includes('--selftest')) {
  const rep = (k, a, b) => { if (!SRC[k].includes(a)) throw new Error('注入锚点失效：' + a); return { ...SRC, [k]: SRC[k].replace(a, b) } }
  const cart = 'pages/cart/index.wxml'
  const cases = [
    ['从正文也能拖', rep('drag', 't.clientY - box.top > ZONE', 'false')],
    ['松手就收', rep('drag', 's.dy < CLOSE && !', 'false && !')],
    ['重复通知', rep('drag', 'if (!s.sent) {', 'if (true) {')],
    ['没收不弹回', rep('drag', '    put(ins, 0, 220)\n  }\n  ins.requestAnimationFrame(step)', '  }\n  ins.requestAnimationFrame(step)')],
    ['进场动画压住位移', rep('drag', "animation: 'none', ", '')],
    ['两种关法不一致', { ...SRC, sheets: { ...SRC.sheets, [cart]: { ...SRC.sheets[cart], x: SRC.sheets[cart].x.replace('data-close="closeCouponModal"', 'data-close="checkout"') } } }],
    ['竖滑也翻页', rep('turn', 'Math.abs(dx) < Math.abs(dy) * 1.3', 'false')],
    ['左缘不让', rep('turn', 'if (t.clientX < EDGE) return', '')],
    ['首日还能往前', rep('turn', '(i <= 0 && dx > 0) || ', '')],
    ['能连翻两次', rep('turn', 's.out || e.touches', 'e.touches')],
    ['归位不清动画', rep('turn', "ins.setStyle({ animation: '', transition: 'none', transform: '' })", '')],
    ['按钮翻页不归位', rep('cal', "'out-prev', turnKey: this.data.turnKey + 1 }", "'out-prev' }")],
    ['不等了还跳页', rep('ident', 'if (!this.data.watching || this._hidden) {', 'if (this._hidden) {')],
    ['离开还跳页', rep('ident', 'if (this._gone) return\n      if (!this.data.watching', 'if (!this.data.watching').ident ? { ...SRC, ident: SRC.ident.replaceAll('if (this._gone) return', '') } : SRC],
    ['计时不停', { ...SRC, ident: SRC.ident.replace(/\n {6}this\.stopClock\(\)/g, '') }],
    ['又开第二张', rep('ident', "      this.setData({ watching: true })\n      return\n", '')],
    ['后台失败弹框', rep('ident', '      if (quiet) {\n        this.leaveNote({ ok: false, title: copy.title', '      if (false) {\n        this.leaveNote({ ok: false, title: copy.title')],
    ['学名又用金字', rep('card', 'color: #7a6728', 'color: #C4A76C')]
  ]
  let miss = (await check(SRC)).length ? 1 : 0
  if (miss) console.error('✗ 原样应通过')
  for (const [n, s] of cases) { const g = await check(s); if (g.length) console.log(`✓ ${n} → ${g[0]}`); else { miss += 1; console.error('✗ 没抓到：' + n) } }
  console.log(miss ? `自检失败 ${miss} 项` : `自检通过：${cases.length} 个注入全部抓到`)
  process.exit(miss ? 1 : 0)
}
const errs = await check(SRC)
errs.forEach((x) => console.error('✗ ' + x))
console.log(errs.length ? `跟手交互：${errs.length} 处不符` : `✓ 跟手交互：${Object.keys(SRC.sheets).length} 个页面的弹层可下拉收起、日历跟手翻页、鉴定可后台等待`)
process.exit(errs.length ? 1 : 0)
