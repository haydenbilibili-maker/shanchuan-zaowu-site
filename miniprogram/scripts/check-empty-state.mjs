#!/usr/bin/env node
/**
 * check:empty-state —— 顾客端统一空状态（2026-12-01 全局扫描审计 H）
 *
 *  E1 组件契约：不传 action 不出按钮；inline 不出记号；眉题有默认（空 / 失败两种）；按钮默认描边，
 *     只有 action-kind="primary" 才金底；无发光（box-shadow / text-shadow / filter）；标题与按钮不换行
 *  E2 已迁移页面：用 <empty-state>、页面 json 本地声明（lazyCodeLoading 下全局组件可能不注入）、
 *     不再回到手写空状态类名（empty / empty-state / empty-inline / empty-all / nb-empty / ticket-empty / load-error）
 *  E3 每个 bind:action 指向的处理函数在该页 js 里真实存在
 *
 * 新页面要迁移：把路径加进 MIGRATED。
 * 用法：node miniprogram/scripts/check-empty-state.mjs [--selftest]
 */
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const MP = resolve(dirname(fileURLToPath(import.meta.url)), '..')
export const MIGRATED = [
  'subpackages/business/orders/index',
  'subpackages/business/address/index',
  'subpackages/business/booking/index',
  'subpackages/business/ticket/index',
  'subpackages/feature/care/my/index',
  'subpackages/feature/custom/orders/index',
  'subpackages/feature/custom/pet/list/index',
  'subpackages/feature/collection/log/index',
  'subpackages/feature/museum-guide/notes/index',
  'subpackages/feature/components/CommentList/index',
]
const C = 'components/EmptyState/index'
const read = (p) => readFileSync(join(MP, p), 'utf8')
const SRC = { cWxml: read(C + '.wxml'), cWxss: read(C + '.wxss'), cJs: read(C + '.js') }
for (const p of MIGRATED) for (const ext of ['wxml', 'json', 'js']) SRC[`${p}.${ext}`] = read(`${p}.${ext}`)

const OLD = /class="(?:empty|empty-state|empty-inline|empty-all|nb-empty|ticket-empty|load-error)(?:\s[^"]*)?"/

function check(s) {
  const e = []
  if (!/class="es-btn [^"]*"\s*\n\s*wx:if="\{\{action\}\}"/.test(s.cWxml)) e.push('E1 按钮未按 action 显隐')
  if (!/<view class="es-mark-wrap" wx:if="\{\{size !== 'inline'\}\}">/.test(s.cWxml)) e.push('E1 inline 仍出记号')
  if (!/eyebrow \|\| \(tone === 'error' \? 'NOT LOADED' : 'NOTHING HERE YET'\)/.test(s.cJs)) e.push('E1 眉题缺默认')
  if (!/actionKind: \{ type: String, value: 'outline' \}/.test(s.cJs)) e.push('E1 按钮默认不是描边')
  if (!/class="es-btn \{\{actionKind === 'primary' \? 'is-primary' : ''\}\}"/.test(s.cWxml)) e.push('E1 金底不受 action-kind 控制')
  const css = s.cWxss.replace(/\/\*[\s\S]*?\*\//g, '')
  if (/box-shadow|text-shadow|filter\s*:/.test(css)) e.push('E1 组件里有发光 / 阴影 / 滤镜')
  for (const sel of ['.es-title', '.es-btn', '.es-eyebrow']) {
    const m = new RegExp(`\\${sel} \\{([^}]*)\\}`).exec(css)
    if (!m || !/white-space:\s*nowrap/.test(m[1])) e.push(`E1 ${sel} 未禁止换行`)
  }
  for (const p of MIGRATED) {
    const w = s[`${p}.wxml`]
    if (!/<empty-state\b/.test(w)) e.push(`E2 ${p} 未用 <empty-state>`)
    let j = {}
    try { j = JSON.parse(s[`${p}.json`]) } catch { e.push(`E2 ${p}.json 不是合法 JSON`) }
    if ((j.usingComponents || {})['empty-state'] !== '/components/EmptyState/index') e.push(`E2 ${p}.json 未本地声明 empty-state`)
    const old = w.replace(/<!--[\s\S]*?-->/g, '').match(OLD)
    if (old) e.push(`E2 ${p} 又出现手写空状态 ${old[0]}`)
    for (const m of w.matchAll(/<empty-state\b[^>]*?bind:action="([A-Za-z_]\w*)"/g)) {
      if (!new RegExp(`\\n\\s+(?:async\\s+)?${m[1]}\\s*\\(|\\b${m[1]}\\s*:\\s*(?:async\\s+)?function`).test(s[`${p}.js`])) e.push(`E3 ${p} 的 bind:action="${m[1]}" 在 js 里找不到`)
    }
  }
  return e
}

if (process.argv.includes('--selftest')) {
  const base = check(SRC)
  if (base.length) { console.error('✗ 自检前提失败\n  - ' + base.join('\n  - ')); process.exit(1) }
  const O = 'subpackages/business/orders/index'
  const A = 'subpackages/business/address/index'
  const cases = [
    ['按钮不再按 action 显隐', { cWxml: SRC.cWxml.replace('    wx:if="{{action}}"\n', '') }],
    ['默认金底', { cJs: SRC.cJs.replace("actionKind: { type: String, value: 'outline' }", "actionKind: { type: String, value: 'primary' }") }],
    ['加了发光', { cWxss: SRC.cWxss.replace('.es-btn-press { opacity: 0.72; }', '.es-btn-press { opacity: 0.72; box-shadow: 0 0 24rpx #C4A76C; }') }],
    ['标题允许换行', { cWxss: SRC.cWxss.replace(/(\.es-title \{[^}]*?)white-space: nowrap;\n/, '$1') }],
    ['页面 json 漏声明', { [`${A}.json`]: SRC[`${A}.json`].replace('"empty-state"', '"empty-x"') }],
    ['回到手写空状态', { [`${A}.wxml`]: SRC[`${A}.wxml`] + '\n<view class="empty"><text>x</text></view>\n' }],
    ['处理函数改名', { [`${O}.js`]: SRC[`${O}.js`].replace('  onEmptyAction() {', '  onEmptyActionX() {') }],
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
  console.log(`✓ check:empty-state 自检通过（${cases.length} 条内存注入，不写盘）`)
} else {
  const e = check(SRC)
  if (e.length) { console.error('✗ check:empty-state\n  - ' + e.join('\n  - ')); process.exit(1) }
  console.log(`✓ check:empty-state：组件契约（按钮按需、默认描边、无发光、不换行）+ ${MIGRATED.length} 个页面已迁移且本地声明、处理函数存在`)
}
