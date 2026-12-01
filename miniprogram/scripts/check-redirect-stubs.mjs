#!/usr/bin/env node
/**
 * check:redirect-stubs —— 旧地址跳转页（2026-12-01 全局扫描审计 K）
 *
 * 分包迁页后旧地址留一个只做跳转的页面，让已发出的工作信息 / 收藏 / 二维码不失效。这类页面很容易「指向的新地址后来又搬了」而变成死链。
 *  R1 每个跳转页的目标页面在 app.json 里真实存在（tab 页必须 switchTab，非 tab 页不能 switchTab）
 *  R2 跳转页原样带参数（迁页类跳转：redirectTo + 拼回 options），不吞掉 id 等参数
 *  R3 跳转页清单与 STUBS 一致：新增跳转页要登记（并写明保留理由），下线要删条目 —— 清单即 K 的台账
 *
 * 用法：node miniprogram/scripts/check-redirect-stubs.mjs [--list] [--selftest]
 */
import { readFileSync, existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const MP = resolve(dirname(fileURLToPath(import.meta.url)), '..')

/** 台账：路径 → 保留理由（producer = 仍会产生旧链接的来源；none = 仓内已无来源，待访问量确认后可下线） */
export const STUBS = {
  'subpackages/business/points/index': 'producer: 云函数站内信 / 横幅配置 / 「我的」页仍用旧路径',
  'subpackages/business/coupons/index': 'producer: 云函数站内信 / 注册礼 / 横幅配置仍用旧路径',
  'subpackages/feature/wish-wall/index': 'producer: 门店二维码 getStoreQRCode / 彩蛋配置',
  'subpackages/extra/user/onboarding/done': 'producer: URL Link / 二维码物料 / 横幅配置',
  'subpackages/extra/user/stored-value/index': 'producer: 钱包面板 / 横幅配置',
  'subpackages/extra/staff/payslips/index': 'producer: 员工工作台入口',
  'subpackages/manager/support-desk/index': 'none: 仓内无来源，待 We 分析近 180 天访问量为 0 后下线',
  'subpackages/extra/ai-center/index': 'none: 仓内无来源，待 We 分析近 180 天访问量为 0 后下线',
  'subpackages/extra/ai-debate/index': 'none: 仓内无来源，待 We 分析近 180 天访问量为 0 后下线',
  'subpackages/extra/artisan/index': 'producer: 云函数站内信 / messageHelper 历史映射（E2 迁页，2026-12-01）',
  'subpackages/extra/artisan/concept/index': 'producer: messageHelper 历史映射（E2）',
  'subpackages/extra/artisan/profile/index': 'producer: messageHelper 历史映射（E2）',
  'subpackages/extra/artisan/works/index': 'producer: 3 个云函数站内信 / 订阅消息（E2）',
  'subpackages/extra/artisan/commission/index': 'producer: messageHelper 历史映射 manager/artisan → extra/artisan（E2）',
  'subpackages/extra/artisan/pet/index': 'producer: 云函数站内信（E2）',
  'subpackages/extra/supplier/index': 'recent: 第 3 轮迁页（2026-11-30）；仓内已无来源，保留到旧版本与收藏入口自然淘汰（建议 2027-03 后看访问量）',
  'subpackages/extra/supplier/catalog/index': 'recent: 第 3 轮迁页；同上',
  'subpackages/extra/supplier/buyer-cart/index': 'recent: 第 3 轮迁页；同上',
  'subpackages/extra/supplier/buyer-orders/index': 'recent: 第 3 轮迁页；同上',
  'subpackages/extra/supplier/orders/index': 'recent: 第 3 轮迁页；同上',
  'subpackages/extra/supplier/ship/index': 'recent: 第 3 轮迁页；同上',
  'subpackages/extra/supplier/settlement/index': 'recent: 第 3 轮迁页；同上',
  'subpackages/extra/investor/index': 'producer: messageHelper 历史映射（E3 迁页，2026-12-01）',
  'subpackages/extra/shareholder/index': 'producer: messageHelper 历史映射（E3）',
}

function loadApp(src) {
  const a = JSON.parse(src)
  const pages = new Set(a.pages)
  for (const s of a.subpackages || a.subPackages || []) for (const p of s.pages) pages.add(`${s.root.replace(/\/$/, '')}/${p}`)
  const tabs = new Set(((a.tabBar && a.tabBar.list) || []).map((t) => t.pagePath))
  return { pages, tabs }
}

/** 引用导入常量的跳转页：常量 → 实际目标（守卫核对目标页存在） */
const IMPORTED_TARGETS = {
  'subpackages/feature/wish-wall/index': ['subpackages/feature/wish-labels/index'],
}

/** 判定一个页面 js 是否只是跳转页；返回其中出现的全部页面路径与调用方式 */
export function stubTarget(js, page) {
  const code = js.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '')
  const lines = code.split('\n').filter((l) => l.trim())
  if (lines.length > 16 || !/wx\.(redirectTo|reLaunch)\(/.test(code) || /\bsetData\(/.test(code)) return null
  const targets = new Set(IMPORTED_TARGETS[page] || [])
  for (const m of code.matchAll(/[`'"]\/((?:pages|subpackages)\/[A-Za-z0-9_\-/]+?)(?:[?`'"$]|\$\{)/g)) targets.add(m[1])
  const calls = []
  for (const m of code.matchAll(/wx\.(redirectTo|switchTab|navigateTo|reLaunch)\(\{\s*url:\s*[`'"]\/([^`'"?$]+)/g)) calls.push({ api: m[1], target: m[2] })
  return { targets: [...targets], calls, keepsQuery: /Object\.keys\(options/.test(code) }
}

function check(appSrc, read) {
  const e = []
  const { pages, tabs } = loadApp(appSrc)
  const found = {}
  for (const p of pages) {
    const f = join(MP, p + '.js')
    if (!existsSync(f) && !read.has?.(p)) continue
    const js = read(p)
    if (js == null) continue
    const t = stubTarget(js, p)
    if (t) found[p] = t
  }
  for (const [p, t] of Object.entries(found)) {
    if (!STUBS[p]) e.push(`R3 新跳转页 ${p} 未登记到 STUBS（写明保留理由）`)
    if (!t.targets.length) { e.push(`R1 ${p} 看不出跳到哪`); continue }
    for (const x of t.targets) if (!pages.has(x)) e.push(`R1 ${p} → /${x} 目标页面不存在`)
    for (const c of t.calls) {
      if (c.api === 'switchTab' && !tabs.has(c.target)) e.push(`R1 ${p} 用 switchTab 去非 tab 页 /${c.target}`)
      if ((c.api === 'redirectTo' || c.api === 'navigateTo') && tabs.has(c.target)) e.push(`R1 ${p} 用 ${c.api} 去 tab 页 /${c.target}（须 switchTab）`)
    }
    if (t.targets.some((x) => /^subpackages\/b2bdesk\//.test(x)) && !t.keepsQuery) e.push(`R2 ${p} 迁页跳转没有原样带参数`)
  }
  for (const p of Object.keys(STUBS)) if (!found[p]) e.push(`R3 台账里的 ${p} 已不是跳转页（或已下线），请删条目`)
  return { e, found }
}

const appSrc = readFileSync(join(MP, 'app.json'), 'utf8')
const diskRead = (p) => { try { return readFileSync(join(MP, p + '.js'), 'utf8') } catch { return null } }

if (process.argv.includes('--selftest')) {
  const base = check(appSrc, diskRead)
  if (base.e.length) { console.error('✗ 自检前提失败\n  - ' + base.e.join('\n  - ')); process.exit(1) }
  const A = 'subpackages/extra/artisan/works/index'
  const cases = [
    ['目标页面被删', () => check(appSrc.replace('"artisan/works/index",', ''), diskRead)],
    ['迁页跳转吞掉参数', () => check(appSrc, (p) => p === A ? "Page({ onLoad() { wx.redirectTo({ url: '/subpackages/b2bdesk/artisan/works/index' }) } })" : diskRead(p))],
    ['tab 页用 redirectTo', () => check(appSrc, (p) => p === 'subpackages/extra/ai-center/index' ? "Page({ onLoad() { wx.redirectTo({ url: '/pages/index/index' }) } })" : diskRead(p))],
    ['新增跳转页未登记', () => check(appSrc, (p) => p === 'subpackages/extra/staff/index' ? "Page({ onLoad() { wx.redirectTo({ url: '/pages/user/index' }) } })" : diskRead(p))],
    ['台账条目已不是跳转页', () => check(appSrc, (p) => p === 'subpackages/extra/ai-debate/index' ? 'Page({ data: {}, onLoad() { this.setData({ a: 1 }) }, a() {}, b() {}, c() {}, d() {} })' : diskRead(p))],
  ]
  let ok = true
  for (const [name, run] of cases) {
    const caught = run().e.length > 0
    console.log(`${caught ? '✓' : '✗'} 注入「${name}」${caught ? '被检出' : '未检出'}`)
    if (!caught) ok = false
  }
  if (!ok) process.exit(1)
  console.log(`✓ check:redirect-stubs 自检通过（${cases.length} 条内存注入，不写盘）`)
} else {
  const { e, found } = check(appSrc, diskRead)
  if (process.argv.includes('--list')) for (const [p, t] of Object.entries(found)) console.log(`  ${p} → /${t.targets.join(' | /')}  ·  ${STUBS[p] || '未登记'}`)
  if (e.length) { console.error('✗ check:redirect-stubs\n  - ' + e.join('\n  - ')); process.exit(1) }
  const none = Object.values(STUBS).filter((r) => r.startsWith('none')).length
  console.log(`✓ check:redirect-stubs：${Object.keys(found).length} 个旧地址跳转页目标都存在、方式正确、迁页类原样带参；其中 ${none} 个仓内已无来源，待访问量确认后下线`)
}
