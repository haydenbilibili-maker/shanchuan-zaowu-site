#!/usr/bin/env node
/**
 * WXS 语法体检守卫（2026-12-25）
 *
 * 起因：`utils/swipeTabs.wxs:71:48: Unexpected token }` —— WXS 的解析器比 JS 严格：
 * 同一行里 `{ s.on = false; return }` 这种**无返回值 return 紧贴 }** 的写法会让整包编译失败
 * （真机/开发者工具整屏报「编译 .wxml 文件错误」）。同批 `pageTurn.wxs` 有同一行。
 * 仓库原来只管 WXSS（check:wxss-syntax）与 WXML 处理函数（check:wxml-handlers），没人管 WXS。
 *
 * 判据（不跑编译器，静态可判，且只判 WXS 语言**明确不支持**的语法）：
 *   ① 单行 `return` 紧跟 `}`（WXS 解析器报 Unexpected token }）—— 要么写成 `return 值`，要么换行；
 *   ② ES6：`let` / `const` / 箭头函数 / 模板字符串 / class / 展开符 / 可选链 / `new`；
 *   ③ `<wxs src="...">` 引用的文件必须存在（相对 wxml 解析）。
 *
 * 用法：
 *   node miniprogram/scripts/check-wxs-syntax.mjs
 *   node miniprogram/scripts/check-wxs-syntax.mjs --selftest
 */
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs'
import { dirname, join, resolve, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const MP = resolve(HERE, '..')
const SKIP = new Set(['node_modules', '.git', 'dist', 'miniprogram_npm', '.tmp'])

function walk(dir, suffix, out = []) {
  for (const name of readdirSync(dir)) {
    if (SKIP.has(name) || name.startsWith('.')) continue
    const p = join(dir, name)
    const st = statSync(p)
    if (st.isDirectory()) walk(p, suffix, out)
    else if (name.endsWith(suffix)) out.push(p)
  }
  return out
}

/** 剥掉注释（WXS 支持 // 与 /* *\/），避免把注释里的示例当代码 */
function stripComments(src) {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split('\n')
    .map((l) => l.replace(/\/\/.*$/, ''))
    .join('\n')
}

const RULES = [
  ['单行 `return }`（WXS 解析器报 Unexpected token }）', /\breturn\s*\}/],
  ['ES6 let/const', /\b(?:let|const)\s+[A-Za-z_$]/],
  ['箭头函数 =>', /=>/],
  ['模板字符串', /`/],
  ['class 声明', /\bclass\s+[A-Za-z_$]/],
  ['展开符 ...', /\.\.\./],
  ['可选链 ?.', /\?\./],
  ['new 表达式', /\bnew\s+[A-Za-z_$]/]
]

/** 返回 { file: [问题...] }；files: Map<absPath, src> 允许自检注入内存副本 */
export function checkFiles(files) {
  const errs = []
  for (const [file, raw] of Object.entries(files)) {
    const code = stripComments(raw)
    const lines = code.split('\n')
    lines.forEach((line, i) => {
      for (const [label, re] of RULES) {
        if (re.test(line)) errs.push(`${relative(MP, file)}:${i + 1} ${label}`)
      }
    })
  }
  return errs
}

/** <wxs src="..."> 引用必须落到真实文件 */
export function checkWxsRefs() {
  const errs = []
  const wxmls = walk(MP, '.wxml')
  for (const f of wxmls) {
    const src = readFileSync(f, 'utf8')
    const re = /<wxs[^>]*\bsrc="([^"]+)"/g
    let m
    while ((m = re.exec(src))) {
      const ref = m[1].trim()
      if (!ref || /^(?:https?:)?\/\//.test(ref) || ref.startsWith('data:')) continue
      const abs = ref.startsWith('/') ? join(MP, ref) : join(dirname(f), ref)
      if (!existsSync(abs)) errs.push(`${relative(MP, f)} 引用不存在的 wxs：${ref}`)
    }
  }
  return errs
}

function collect() {
  const files = {}
  for (const f of walk(MP, '.wxs')) files[f] = readFileSync(f, 'utf8')
  return files
}

const SRC = collect()

function run() {
  const errs = checkFiles(SRC).concat(checkWxsRefs())
  if (errs.length) {
    console.error(`✗ WXS 语法体检失败（${errs.length} 处）：\n  - ` + errs.slice(0, 40).join('\n  - '))
    process.exit(1)
  }
  const names = Object.keys(SRC).map((f) => relative(MP, f)).sort().join('、')
  console.log(`✓ WXS 语法体检通过（${Object.keys(SRC).length} 个文件：${names}；无 ES6 / 无单行 return } / wxs 引用齐全）`)
}

function selftest() {
  const base = checkFiles(SRC)
  if (base.length) {
    console.error('✗ 自检前提失败：真源本身不通过\n  - ' + base.join('\n  - '))
    process.exit(1)
  }
  const key = join(MP, 'utils/__selftest__.wxs')
  const cases = [
    ['单行 return }', 'function f(s) {\n  if (!s) { s = 1; return }\n}\n'],
    ['ES6 const', 'const a = 1\n'],
    ['箭头函数', 'var f = function () { return 1 }\nvar g = () => 1\n'],
    ['模板字符串', 'var s = `x`\n'],
    ['可选链', 'var x = a?.b\n'],
    ['new 表达式', 'var d = new Date()\n']
  ]
  let bad = 0
  for (const [name, code] of cases) {
    const errs = checkFiles({ [key]: code })
    if (errs.length) console.log(`  ✓ 注入「${name}」被检出`)
    else { bad++; console.error(`  ✗ 注入「${name}」未检出`) }
  }
  // 不误报对照：注释里的示例、正常 return 值、换行 return
  const ok = checkFiles({
    [key]: '// const a = 1 / => / `x` / return }\n/* new Date() */\nfunction f(s) {\n  if (!s) return true\n  if (!s) {\n    s = 1\n    return\n  }\n  return 0\n}\n'
  })
  if (!ok.length) console.log('  ✓ 不误报对照（注释 / return 值 / 换行 return）通过')
  else { bad++; console.error('  ✗ 不误报对照被误判：' + ok.join(' | ')) }
  if (bad) process.exit(1)
  console.log('✓ WXS 语法体检自检通过（单向注入全部检出 + 不误报对照）')
}

if (process.argv.includes('--selftest')) selftest()
else run()
