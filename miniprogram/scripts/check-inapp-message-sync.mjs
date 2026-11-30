#!/usr/bin/env node
/**
 * check:inapp-message-sync —— 「山海有信」消息模块 inAppMessage.js 的副本一致性（2026-11-30 全局扫描审计 G）
 *
 * 背景：云函数不能跨目录 require，`inAppMessage.js` 在 19 个云函数里各留一份。
 * 盘点（2026-11-30）：
 *   · 模板（MINI_TEMPLATES）共 43 个键，**同名模板在所有副本里逐字一致**（各副本只带自己用到的子集）；
 *   · 发送逻辑（模板之外的代码）有 10 个版本：去重窗口（永久 / 24 小时）、queue 分流、
 *     actionUrl 是否带 vars 等确有差异 —— 收敛会改变发送行为，涉及支付 / 退款等稳定期函数，
 *     需逐个核对后再合并，本守卫先把现状钉住。
 *
 * 检查：
 *   A. 同名模板在所有出现它的副本里逐字一致（防一处改文案、别处没跟 → 顾客收到口径不一的山海有信）
 *   B. 发送逻辑的版本数只许减少（基线 ENGINE_VARIANTS_MAX）；新增副本必须复用已有版本
 *
 * 用法：node miniprogram/scripts/check-inapp-message-sync.mjs [--selftest]
 */
import { readFileSync, readdirSync, existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const FN_ROOT = join(ROOT, 'cloudfunctions')
/** 只许变小：收敛一个版本就把它调小 */
const ENGINE_VARIANTS_MAX = 10

function loadCopies() {
  const out = {}
  for (const fn of readdirSync(FN_ROOT)) {
    const p = join(FN_ROOT, fn, 'inAppMessage.js')
    if (existsSync(p)) out[fn] = readFileSync(p, 'utf8')
  }
  return out
}

function split(src) {
  const m = src.match(/const MINI_TEMPLATES = \{([\s\S]*?)\n\}\n/)
  if (!m) return null
  const templates = {}
  for (const t of m[1].matchAll(/\n {2}([a-z_0-9]+): \{([\s\S]*?)\n {2}\}/g)) templates[t[1]] = t[2].replace(/\s+/g, ' ').trim()
  const engine = src.replace(m[0], '<<TEMPLATES>>\n')
  return { templates, engine }
}

export function check(copies) {
  const errors = []
  const byKey = {}
  const engines = {}
  for (const [fn, src] of Object.entries(copies)) {
    const parts = split(src)
    if (!parts) { errors.push(`${fn}/inAppMessage.js 找不到 MINI_TEMPLATES`); continue }
    for (const [k, body] of Object.entries(parts.templates)) (byKey[k] = byKey[k] || []).push([fn, body])
    const h = createHash('sha256').update(parts.engine).digest('hex').slice(0, 10)
    ;(engines[h] = engines[h] || []).push(fn)
  }
  for (const [k, list] of Object.entries(byKey)) {
    const distinct = new Set(list.map(([, b]) => b))
    if (distinct.size > 1) errors.push(`模板 ${k} 在 ${list.map(([f]) => f).join(' / ')} 里文案不一致（同名模板须逐字相同）`)
  }
  const n = Object.keys(engines).length
  if (n > ENGINE_VARIANTS_MAX) {
    const lone = Object.values(engines).filter((fs) => fs.length === 1).map((fs) => fs[0])
    errors.push(`发送逻辑版本 ${n} > 基线 ${ENGINE_VARIANTS_MAX}（只许变少）：新改动 / 新副本须复用已有版本；单独成版的副本：${lone.join('、')}`)
  }
  return { errors, keys: Object.keys(byKey).length, variants: n, copies: Object.keys(copies).length }
}

function main() {
  const copies = loadCopies()
  if (process.argv.includes('--selftest')) {
    const base = check(copies)
    if (base.errors.length) { console.error('✗ 自检前提失败\n  - ' + base.errors.join('\n  - ')); process.exit(1) }
    const sameEngine = Object.keys(copies).find((fn) => fn === 'payCallback') || Object.keys(copies)[0]
    const cases = [
      ['payCallback 改了 order_paid 文案、confirmPayment 没跟', (c) => ({ ...c, payCallback: c.payCallback.replace("title: '", "title: '【改】") })],
      ['一份副本的发送逻辑单独改动（新增版本）', (c) => ({ ...c, cancelOrder: c.cancelOrder.replace("category: category || 'system',", "category: category || 'order',") })],
      ['新增一份副本带着新的发送逻辑', (c) => ({ ...c, zzNewFn: c[sameEngine].replace('return {', 'return { injected: true,') })],
      ['副本丢了 MINI_TEMPLATES', (c) => ({ ...c, authPhone: c.authPhone.replace('const MINI_TEMPLATES = {', 'const TEMPLATES = {') })],
    ]
    let ok = true
    for (const [name, inj] of cases) {
      const mutated = inj(copies)
      const changed = Object.keys(mutated).some((k) => mutated[k] !== copies[k])
      const caught = changed && check(mutated).errors.length > 0
      console.log(`${caught ? '✓' : '✗'} 注入「${name}」${caught ? '被检出' : changed ? '未检出' : '未命中源码'}`)
      if (!caught) ok = false
    }
    // 不误报：两份同版本副本同时改同一模板（同步改文案）不应报错
    const both = Object.fromEntries(Object.entries(copies).map(([k, v]) => [k, v.replaceAll("title: '", "title: '·")]))
    const bothChanged = Object.keys(both).some((k) => both[k] !== copies[k])
    const fp = check(both).errors
    const fpOk = bothChanged && fp.length === 0
    console.log(`${fpOk ? '✓' : '✗'} 对照「所有副本同步改文案」${!bothChanged ? '未命中源码' : fp.length ? '误报' : '不误报'}`)
    if (!fpOk) ok = false
    if (!ok) process.exit(1)
    console.log(`✓ check:inapp-message-sync 自检通过（${cases.length} 条内存注入 + 1 条不误报对照，未写盘）`)
    return
  }
  const r = check(copies)
  if (r.errors.length) { console.error('✗ check:inapp-message-sync\n  - ' + r.errors.join('\n  - ')); process.exit(1) }
  console.log(`✓ check:inapp-message-sync：${r.copies} 份副本、${r.keys} 个模板同名逐字一致；发送逻辑 ${r.variants} 个版本（基线 ${ENGINE_VARIANTS_MAX}，只许变少）`)
}
main()
