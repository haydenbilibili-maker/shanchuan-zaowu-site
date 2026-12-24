#!/usr/bin/env node
/**
 * check:vi-align —— 顾客端与 VI 规范对齐（docs/小程序VI规范_v1 §4 / §8.1 / §9.3 / §12）
 *
 *  V1 主按钮实心黄铜：高 ≥ 56rpx 的按钮不用手写金色渐变（铜钮材质走 --mat-brass）
 *  V2 选中态是金线环 + 淡底，不是整块实心金（单选点 / 开关 / 下划线等小件除外）
 *  V4 主标志是晶洞（VIS 4.2）：不引用旧方印图片，画布印章不旋转
 *  V3 纪律 04：同一文字节点不写「EN · 中」「中｜EN」
 *
 * 员工端 / 管理端 / 供应商端不在本守卫范围。用法：node miniprogram/scripts/check-vi-align.mjs [--selftest]
 */
import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const MP = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const SKIP = /(^|\/)(node_modules|cloudfunctions|manager|b2bdesk|staff|ai|studio|supplier|honorary-curators|shareholder-config|property-cost|member-crm|member-level-adjust|artisan-commission|approvals)(\/|$)|\/ops-|-ops(\/|$)|shipment|live\/(studio|broadcast)/
/** 预约页双面入馆券：产品负责人 2026-11-22 点名恢复原样，票面标签保留中英对照 */
const V3_ALLOW = [/^subpackages\/business\/booking\/index\.wxml$/, /^subpackages\/content\/user\/legal\//]

function files(dir, out = []) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name); const r = relative(MP, p).replace(/\\/g, '/')
    if (SKIP.test(r)) continue
    if (e.isDirectory()) files(p, out)
    else if (/\.(wxss|wxml|js)$/.test(e.name)) out.push([r, readFileSync(p, 'utf8')])
  }
  return out
}
const GOLD_GRAD = /background(?:-image)?:\s*linear-gradient\([^;]*(#C4A76C|#A8903C|#D4BC85|--color-primary|--brass-[345]00)/i
const SOLID = /background(?:-color)?:\s*(var\(--(color-primary|brass-400)\b[^;]*|#C4A76C)\s*(;|$)/i

function check(list) {
  const e = []
  for (const [f, raw] of list) {
    if (/assets\/brand\/seal-/.test(raw)) e.push(`V4 ${f}：还在用旧方印图片，换 /assets/brand/geode-*.png`)
    if (f.endsWith('.js')) {
      if (/drawBrandSeal\([^\n]*rotate:/.test(raw)) e.push(`V4 ${f}：标志不旋转`)
      continue
    }
    if (f.endsWith('.wxss')) {
      const s = raw.replace(/\/\*[\s\S]*?\*\//g, '')
      for (const m of s.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
        const sel = m[1].trim().replace(/\s+/g, ' '); const b = m[2]

        if (GOLD_GRAD.test(b) && (/(btn|cta|submit|primary)\b/.test(sel)) && !/(::|entry-go)/.test(sel)) e.push(`V1 ${f} ${sel}：主按钮用实心 --brass-400，不写金色渐变`)
        if (/(chip|pill|tab)[\w-]*\.(active|on|is-on|is-active|selected)$/.test(sel) && SOLID.test(b)) e.push(`V2 ${f} ${sel}：选中态用淡底 + 金线，不用整块实心金`)

      }
    } else if (!V3_ALLOW.some((r) => r.test(f))) {
      const s = raw.replace(/<!--[\s\S]*?-->/g, '').replace(/<wxs[\s\S]*?<\/wxs>/g, '')
      for (const m of s.matchAll(/>([^<>]+)</g)) {
        const t = m[1].replace(/\{\{[\s\S]*?\}\}/g, '').trim()
        if (/^[A-Z][A-Z' .·]{2,}\s*[·｜|]\s*[\u4e00-\u9fa5]{2}|[\u4e00-\u9fa5]{2}\s*[·｜|]\s*[A-Z]{3,}/.test(t)) e.push(`V3 ${f}「${t.slice(0, 30)}」：中英分两行，或只留一种`)
      }
    }
  }
  return e
}

const LIST = files(MP)
const base = check(LIST)
if (base.length) { console.error('✗ check:vi-align\n  - ' + base.join('\n  - ')); process.exit(1) }
if (process.argv.includes('--selftest')) {
  const cases = [
    ['V1', '按钮又写回金色渐变', 'x.wxss', '.btn-primary { height: 88rpx; background: linear-gradient(160deg, #D4BC85, #A8903C); }'],
    ['V2', '选中又变实心金', 'x.wxss', '.tab-pill.active { background: var(--color-primary); }'],
    ['V4', '旧方印回来', 'x.wxml', '<image src="/assets/brand/seal-standard.png" />'],
    ['V4', '印章又转了角度', 'x.js', "drawBrandSeal(ctx, 1, 1, 40, { color: '#9E3B2E', rotate: -6 })"],
    ['V3', '眉题中英并列', 'x.wxml', '<text>LETTERS · 来信</text>'],
    ['V3', '标签中英并列', 'x.wxml', '<text>日期｜DATE</text>']
  ]
  for (const [id, name, f, src] of cases) if (!check([...LIST, [f, src]]).some((x) => x.startsWith(id))) { console.error(`✗ 自检：「${name}」没被检出`); process.exit(1) }
  const fine = [['x.wxss', '.btn { background: var(--mat-brass); } .tab.active { background: rgba(196,167,108,.14); } .dot.is-on { background: var(--brass-400); }'], ['x.wxml', '<text>AI 鉴定</text><text>山海造物 · 主店</text><text>ATLAS · VOL. I</text>']]
  if (check(fine).length) { console.error('✗ 自检：误报 ' + check(fine).join('；')); process.exit(1) }
  console.log(`✓ check:vi-align 自检通过（${cases.length} 条注入 + 5 个不误报，不写盘）`)
} else console.log(`✓ check:vi-align：${LIST.length} 个顾客端文件，按钮 / 选中态 / 中英排布 / 标志与 VI 规范一致`)
