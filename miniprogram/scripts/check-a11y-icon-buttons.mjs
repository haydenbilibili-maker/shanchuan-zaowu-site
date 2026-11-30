#!/usr/bin/env node
/**
 * check:a11y-icon-buttons —— 高频页「纯图标可点元素」必须有读屏名（2026-11-30 全局扫描审计 I）
 *
 * 判定「纯图标可点元素」：带 bindtap / catchtap 的元素，其子树里没有任何可读文字
 *   （去掉标签后无 CJK / 字母 / 数字，也没有 {{…}} 文字插值），但有 <image> 或图标类（icon / ico / arrow / close 等）。
 * 这样的元素须带 aria-label（或 aria-role="img" 之外的可读名），否则读屏只会念「按钮」。
 * 子树里有 aria-label 的 <image> 也算有名。
 *
 * 范围：SCOPE 内的高频顾客页 + 主包公共组件。范围外存量不管；范围内新增无名图标钮即红（基线为 0）。
 *
 * 用法：node miniprogram/scripts/check-a11y-icon-buttons.mjs [--list] [--selftest]
 */
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const MP = resolve(dirname(fileURLToPath(import.meta.url)), '..')

export const SCOPE = [
  'pages',
  'custom-tab-bar',
  'components',
  'subpackages/feature/detail',
  'subpackages/feature/identify',
  'subpackages/feature/collection',
  'subpackages/feature/articles',
  'subpackages/feature/search',
  'subpackages/feature/wish-labels',
  'subpackages/feature/components/CollectorJourney',
  'subpackages/business/confirm-order',
  'subpackages/business/order-list',
  'subpackages/business/order-detail',
  'subpackages/business/address',
  'subpackages/business/booking',
]

function walk(dir, out = []) {
  if (!existsSync(dir)) return out
  for (const name of readdirSync(dir)) {
    const p = join(dir, name)
    const st = statSync(p)
    if (st.isDirectory()) walk(p, out)
    else if (name.endsWith('.wxml')) out.push(p)
  }
  return out
}

const VOID = new Set(['image', 'input', 'icon', 'import', 'include', 'wxs', 'br', 'progress', 'slider', 'switch', 'checkbox', 'radio'])
const ICONISH = /\b(icon|ico|arrow|chevron|close|back|more|plus|minus|share|search|heart|star|del|trash|x-btn)\b/i

/** 极简 WXML 解析：足够判断子树是否有文字 / 图像 */
export function parse(src) {
  const s = src.replace(/<!--[\s\S]*?-->/g, (m) => m.replace(/[^\n]/g, ' '))
  const root = { tag: '#root', attrs: '', children: [], text: '', line: 0 }
  const stack = [root]
  const re = /<\/?([a-zA-Z][\w-]*)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>|([^<]+)/g
  let m
  while ((m = re.exec(s))) {
    const top = stack[stack.length - 1]
    if (m[4] !== undefined) { top.children.push({ tag: '#text', text: m[4] }); continue }
    const isClose = m[0].startsWith('</')
    const tag = m[1].toLowerCase()
    if (isClose) {
      for (let i = stack.length - 1; i > 0; i--) if (stack[i].tag === tag) { stack.length = i; break }
      continue
    }
    const line = s.slice(0, m.index).split('\n').length
    const node = { tag, attrs: m[2] || '', children: [], line }
    top.children.push(node)
    if (!m[3] && !VOID.has(tag)) stack.push(node)
  }
  return root
}

function attr(node, name) {
  const m = new RegExp(`(?:^|\\s)${name}\\s*=\\s*("([^"]*)"|'([^']*)')`).exec(node.attrs)
  return m ? (m[2] !== undefined ? m[2] : m[3]) : null
}

function hasText(node) {
  if (node.tag === '#text') return /[一-鿿A-Za-z0-9]/.test(node.text.replace(/\{\{[\s\S]*?\}\}/g, 'x'))
  if (node.tag === 'wxs') return false
  if (attr(node, 'aria-label')) return true
  if (['text', 'button', 'input', 'textarea', 'rich-text'].includes(node.tag) && attr(node, 'placeholder')) return true
  return node.children.some(hasText)
}

function hasIcon(node) {
  if (node.tag === 'image' || node.tag === 'icon') return true
  if (node.tag !== '#text' && ICONISH.test(attr(node, 'class') || '')) return true
  return (node.children || []).some(hasIcon)
}

export function findUnlabeled(src) {
  const out = []
  const visit = (n) => {
    if (n.tag !== '#text' && n.tag !== '#root') {
      const tappable = /(?:^|\s)(bind|catch):?tap\s*=/.test(n.attrs)
      if (tappable && !attr(n, 'aria-label') && !hasText(n) && hasIcon(n)) out.push(n.line)
    }
    ;(n.children || []).forEach(visit)
  }
  visit(parse(src))
  return out
}

function scan(read = (p) => readFileSync(p, 'utf8')) {
  const hits = []
  for (const dir of SCOPE) {
    for (const f of walk(join(MP, dir))) {
      for (const line of findUnlabeled(read(f))) hits.push(`${relative(MP, f)}:${line}`)
    }
  }
  return hits
}

function selftest() {
  const cases = [
    ['纯图片按钮无名', '<view bindtap="a"><image src="x.png" /></view>', 1],
    ['图标类 view 无名', '<view class="nav-back" catchtap="b"><view class="arrow"></view></view>', 1],
    ['带 aria-label 不报', '<view bindtap="a" aria-label="返回"><image src="x.png" /></view>', 0],
    ['图片自身带名不报', '<view bindtap="a"><image aria-label="分享" src="x.png" /></view>', 0],
    ['有文字不报', '<view bindtap="a"><image src="x.png" /><text>购物车</text></view>', 0],
    ['插值文字不报', '<view bindtap="a"><image src="x.png" />{{count}}</view>', 0],
    ['无图标的空白遮罩不报', '<view class="mask" catchtap="close"></view>', 0],
    ['注释里的按钮不报', '<!-- <view bindtap="a"><image src="x.png" /></view> -->', 0],
  ]
  let ok = true
  for (const [name, src, want] of cases) {
    const got = findUnlabeled(src).length
    const pass = got === want
    console.log(`${pass ? '✓' : '✗'} ${name}（期望 ${want}，得 ${got}）`)
    if (!pass) ok = false
  }
  // 真源注入：给范围内第一处带 aria-label 的图标钮去掉名字，必须被检出
  const base = scan()
  if (base.length) { console.error('✗ 自检前提失败：真源已有未命名图标钮'); process.exit(1) }
  const target = SCOPE.flatMap((d) => walk(join(MP, d))).find((f) => /aria-label="[^"]+"/.test(readFileSync(f, 'utf8')) && findUnlabeled(readFileSync(f, 'utf8').replace(/\s?aria-label="[^"]+"/g, '')).length)
  if (!target) { console.error('✗ 自检找不到可注入的真源'); process.exit(1) }
  const injected = scan((p) => (p === target ? readFileSync(p, 'utf8').replace(/\s?aria-label="[^"]+"/g, '') : readFileSync(p, 'utf8')))
  const caught = injected.length > 0
  console.log(`${caught ? '✓' : '✗'} 注入「${relative(MP, target)} 去掉 aria-label」${caught ? '被检出' : '未检出'}`)
  if (!caught || !ok) process.exit(1)
  console.log(`✓ check:a11y-icon-buttons 自检通过（${cases.length} 个样本 + 1 个真源内存注入，不写盘）`)
}

if (process.argv.includes('--selftest')) selftest()
else {
  const hits = scan()
  if (process.argv.includes('--list') || hits.length) hits.forEach((h) => console.log('  ' + h))
  if (hits.length) {
    console.error(`✗ check:a11y-icon-buttons：高频页有 ${hits.length} 处纯图标可点元素没有 aria-label（读屏只念「按钮」）`)
    process.exit(1)
  }
  console.log(`✓ check:a11y-icon-buttons：高频页 ${SCOPE.length} 个范围内纯图标可点元素都有读屏名`)
}
