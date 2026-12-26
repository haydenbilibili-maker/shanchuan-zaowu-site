#!/usr/bin/env node
/**
 * 离开与返回（2026-12-26）：日期不差一天、返回键有去处、填到一半不丢、权限被拒有出路
 *
 *   L1 取「今天」不得用 new Date().toISOString().slice(0, 10)：那是格林尼治日期，北京早上 8 点前是前一天
 *   L2 可分享的页不得裸用 wx.navigateBack()：从分享卡片打开时没有上一页，按了没反应（用 utils/util.backOr）
 *   L3 页面路径写死在代码里的，必须在 app.json 登记过（旧路径别名表除外）
 *   L4 真跑 backOr / guardLeave；用了离开提醒的页必须有解除
 *   L5 手机号不得只看长度
 *   L6 设置页只能由点按打开：wx.openSetting 走 utils/appModal.askSetting，点名的几处除外
 * 用法：node miniprogram/scripts/check-leave-safety.mjs [--selftest]
 */
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const MP = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const UTIL = 'utils/util.js'
/** 裸 navigateBack 前已确认有上一页的（逐个看过） */
const HAS_PREV = new Set([
  'subpackages/feature/gift/address/index.js', // 上一页是礼笺页才退
  'subpackages/feature/care/guide/index.js', // 上一页是养护中心才退
  'subpackages/feature/wish-labels/index.js' // 先数页面栈
])
/** 可以直接开设置页的：统一出口，以及确实在点按里调用的 */
const SETTING_OK = new Set([
  'utils/appModal.js', 'subpackages/feature/gift/giftVoice.js', 'subpackages/content/calendar/index/index.js',
  'subpackages/manager/gift-ops/index.js' // check:gift-export-flow 规定用站内弹窗，未改
])
/** 离开提醒必须接上的表单页 */
const FORMS = [
  'subpackages/feature/custom/pet/index.js', 'subpackages/feature/community/publish/index.js', 'subpackages/content/comment/index.js',
  'subpackages/extra/user/feedback/index.js', 'subpackages/extra/user/invoice-request/index.js', 'subpackages/business/framer-recruit/index.js',
  'subpackages/business/order-claim/index.js', 'subpackages/extra/staff/leave/index.js', 'subpackages/extra/staff/reimbursements/index.js'
]
const PAGE_LITERAL = /['"`]\/((?:pages|subpackages)\/[\w/-]+\/index)(?=[?'"`])/g

function walk(dir, out = []) {
  for (const n of readdirSync(dir)) {
    if (n === 'node_modules') continue
    const p = join(dir, n)
    if (statSync(p).isDirectory()) walk(p, out)
    else if (n.endsWith('.js')) out.push(p)
  }
  return out
}

function load() {
  const S = {}
  for (const d of ['pages', 'subpackages', 'components', 'utils']) for (const p of walk(join(MP, d))) S[relative(MP, p)] = readFileSync(p, 'utf8')
  return S
}

const APP = JSON.parse(readFileSync(join(MP, 'app.json'), 'utf8'))
const PAGES = new Set(APP.pages)
for (const s of APP.subpackages || APP.subPackages) for (const p of s.pages) PAGES.add(`${s.root.replace(/\/$/, '')}/${p}`)

const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' ')).replace(/(^|\s)\/\/.*$/gm, '$1')

function runUtil(src) {
  const errs = []
  const log = []
  let depth = 1
  const wx = {
    navigateBack: () => log.push('back'),
    switchTab: ({ url }) => log.push(`tab ${url}`),
    redirectTo: ({ url, fail }) => { log.push(`to ${url}`); if (url === '/坏') fail() },
    enableAlertBeforeUnload: () => log.push('on'),
    disableAlertBeforeUnload: () => log.push('off')
  }
  const mod = { exports: {} }
  new Function('module', 'exports', 'require', 'wx', 'getCurrentPages', src)(mod, mod.exports, () => ({}), wx, () => Array(depth).fill({}))
  const { backOr, guardLeave } = mod.exports
  const expect = (name, want, fn) => {
    log.length = 0
    fn()
    if (log.join('|') !== want) errs.push(`L4 ${name}：期望「${want}」，实际「${log.join('|')}」`)
  }
  expect('没有上一页时去主页签', 'tab /pages/user/index', () => backOr('/pages/user/index'))
  expect('没有上一页时去指定页', 'to /a', () => backOr('/a'))
  expect('指定页打不开时回首页', 'to /坏|tab /pages/index/index', () => backOr('/坏'))
  depth = 2
  expect('有上一页时只退回', 'back', () => backOr('/a'))
  const page = {}
  expect('离开提醒不重复开、能解除', 'on|off', () => { guardLeave(page, false); guardLeave(page, 'x'); guardLeave(page, true); guardLeave(page, ''); guardLeave(page, false) })
  return errs
}

function check(S) {
  const errs = []
  for (const [f, raw] of Object.entries(S)) {
    const src = strip(raw)
    const at = (i) => `${f}:${src.slice(0, i).split('\n').length}`
    for (const m of src.matchAll(/(?:new Date\(\)|\bnow)\.toISOString\(\)\.slice\(0, ?10\)/g)) errs.push(`L1 ${at(m.index)} 早上 8 点前会得到前一天，用 utils/activityExpiry.todayKey`)
    if (/^(pages|subpackages\/(business|feature|content))\//.test(f) && /onShareAppMessage/.test(src) && !HAS_PREV.has(f)) {
      for (const m of src.matchAll(/wx\.navigateBack\(\)/g)) errs.push(`L2 ${at(m.index)} 从分享卡片打开时返回没反应，用 backOr`)
    }
    if (f !== 'utils/messageHelper.js' && f !== 'subpackages/plays/config/ritualPlays.js') {
      for (const m of src.matchAll(PAGE_LITERAL)) if (!PAGES.has(m[1])) errs.push(`L3 ${at(m.index)} 页面不存在：${m[1]}`)
    }
    for (const m of src.matchAll(/[pP]hone\s*(?:\|\| '')?\)?\.length\s*(?:<|!==)\s*11/g)) errs.push(`L5 ${at(m.index)} 手机号只看长度，会放过错号`)
    if (!SETTING_OK.has(f)) for (const m of src.matchAll(/wx\.openSetting\(/g)) errs.push(`L6 ${at(m.index)} 不在点按里开设置会被拒绝，用 askSetting`)
  }
  for (const f of FORMS) {
    const src = strip(S[f])
    const calls = [...src.matchAll(/guardLeave\(this, ([^\n]+)/g)].map((m) => m[1])
    const dynamic = calls.some((a) => !/^(true|false)\b/.test(a))
    if (!calls.length) errs.push(`L4 ${f} 填到一半误退没有提醒`)
    else if (!dynamic && !calls.some((a) => a.startsWith('false'))) errs.push(`L4 ${f} 离开提醒没有解除，提交成功后还会弹`)
  }
  errs.push(...runUtil(S[UTIL]))
  return errs
}

function selftest() {
  const S = load()
  const base = check(S)
  if (base.length) { console.error('✗ 真源未通过，先修真源：\n  ' + base.join('\n  ')); process.exit(1) }
  const swap = (f, a, b) => {
    if (!S[f].includes(a)) throw new Error(`注入锚点失效：${f} ${a}`)
    return { ...S, [f]: S[f].replaceAll(a, b) }
  }
  const x = (src) => ({ ...S, 'subpackages/feature/x.js': src })
  const cases = [
    ['格林尼治日期当今天', x('const d = new Date().toISOString().slice(0, 10)')],
    ['分享页裸返回', x('Page({ onShareAppMessage() {}, goBack() { wx.navigateBack() } })')],
    ['直播分享写旧地址', swap('subpackages/content/live/watch/index.js', '/subpackages/content/live/watch/index', '/subpackages/feature/live/watch/index')],
    ['手机号只看长度', x("if (String(this.data.contactPhone || '').length < 11) return")],
    ['失败回调直接开设置', x("wx.saveImageToPhotosAlbum({ fail: (err) => { if (err.errMsg.includes('auth')) { wx.openSetting({}) } } })")],
    ['招募页丢解除', swap('subpackages/business/framer-recruit/index.js', 'guardLeave(this, false)', '')],
    ['评价页丢提醒', swap('subpackages/content/comment/index.js', 'guardLeave(this,', 'void (this,')],
    ['返回不看页面栈', swap(UTIL, 'getCurrentPages().length > 1', 'true')],
    ['离开提醒重复开', swap(UTIL, 'if (!!page._leaveGuarded === !!on) return', '')]
  ]
  let bad = 0
  for (const [name, src] of cases) {
    const ok = check(src).length > 0
    if (!ok) bad += 1
    console.log(`  ${ok ? '✓ 检出' : '✗ 漏检'}注入：${name}`)
  }
  if (check(x("const d = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10) // wx.navigateBack()\nPage({ onShareAppMessage() {}, a() { wx.navigateBack({ fail: b }) } })")).length) { bad += 1; console.log('  ✗ 误报：正确写法') } else console.log('  ✓ 不误报：加过 8 小时、带 fail 的返回')
  if (bad) { console.error(`✗ 自检失败 ${bad} 条`); process.exit(1) }
  console.log(`✓ 自检通过：${cases.length} 条注入全部检出（只改内存副本）`)
}

if (process.argv.includes('--selftest')) selftest()
else {
  const errs = check(load())
  if (errs.length) { console.error('✗ 离开与返回未通过：\n  ' + errs.join('\n  ')); process.exit(1) }
  console.log('✓ 离开与返回通过（日期、返回去处、离开提醒、权限出路）')
}
