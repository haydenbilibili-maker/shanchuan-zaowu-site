#!/usr/bin/env node
/**
 * 云函数不得把「客户端传来的集合名」直接交给 db.collection()（cross 域；2026-12-05 小程序全面审计 S1）
 *
 * 事故：toggleWant 取 event.collection 作为集合名，对任意集合的任意文档执行 wantCount: _.inc(1)，
 * 无 openid 校验、无白名单。云函数以管理员身份写库，规则不生效 → 跨集合写口。该函数已下线。
 *
 * 判据（逐文件，miniprogram/cloudfunctions 下 .js，不含 node_modules，去注释后）：
 *   1. 污点：从 event 解构出的名字（const { collection } = event）、event.xxx 本身，
 *      以及「直接由污点赋值」的变量（const col = collection || 'products' / String(event.collection || '')）。
 *   2. 汇点：.collection(<污点>)。
 *   3. 净化：同文件内出现「名字含 allow / whitelist 的函数以该名字为参数」或 `.has(该名字)` / `.includes(该名字)`
 *      —— 即先过白名单（secureDataRead / secureDataWrite 的 policy.isAllowedCollection）。
 *   有汇点、无净化 → 红。存量白名单为空。
 *
 * 用法：
 *   node miniprogram/scripts/check-cf-client-collection.mjs
 *   node miniprogram/scripts/check-cf-client-collection.mjs --selftest   （注入只写临时目录）
 */
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const argv = process.argv.slice(2)
const rootIdx = argv.indexOf('--root')
const ROOT = rootIdx >= 0 ? resolve(argv[rootIdx + 1]) : resolve(HERE, '../..')
const FN_DIR = join(ROOT, 'miniprogram/cloudfunctions')

if (argv.includes('--selftest')) selftest()

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name.startsWith('.')) continue
    const p = join(dir, name)
    const st = statSync(p)
    if (st.isDirectory()) walk(p, out)
    else if (name.endsWith('.js')) out.push(p)
  }
  return out
}

const stripComments = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:\\'"])\/\/.*$/gm, '$1')
const esc = (s) => s.replace(/[$]/g, '\\$')

export function scan(code) {
  const tainted = new Set()
  for (const m of code.matchAll(/(?:const|let|var)\s*\{([^}]*)\}\s*=\s*(?:event|evt)\b/g)) {
    for (const part of m[1].split(',')) {
      const name = part.split(':').pop().split('=')[0].trim()
      if (/^[\w$]+$/.test(name)) tainted.add(name)
    }
  }
  let grew = true
  while (grew) {
    grew = false
    for (const m of code.matchAll(/(?:const|let|var)\s+([\w$]+)\s*=\s*([^;\n]+)/g)) {
      const [, name, rhs] = m
      if (tainted.has(name)) continue
      const fromEvent = /^\s*(?:String\(\s*)?(?:event|evt)\.[\w$]+/.test(rhs)
      const fromTaint = [...tainted].some((t) =>
        new RegExp(`^\\s*(?:String\\(\\s*)?${esc(t)}\\b\\s*(?:\\|\\||\\?\\?|\\)|\\.trim|$)`).test(rhs)
      )
      if (fromEvent || fromTaint) {
        tainted.add(name)
        grew = true
      }
    }
  }
  const hits = []
  code.split('\n').forEach((line, i) => {
    for (const m of line.matchAll(/\.collection\(\s*((?:event|evt)\.[\w$]+|[\w$]+)\s*\)/g)) {
      const arg = m[1]
      const isEvent = /^(?:event|evt)\./.test(arg)
      if (!isEvent && !tainted.has(arg)) continue
      const base = esc(arg.replace(/^(?:event|evt)\./, ''))
      const sanitized =
        new RegExp(`\\b\\w*(?:[Aa]llow|ALLOW|[Ww]hitelist|WHITELIST)\\w*\\(\\s*(?:(?:event|evt)\\.)?${base}\\b`).test(code) ||
        new RegExp(`\\.(?:has|includes)\\(\\s*(?:(?:event|evt)\\.)?${base}\\s*\\)`).test(code)
      if (!sanitized) hits.push({ line: i + 1, arg, text: line.trim().slice(0, 110) })
    }
  })
  return hits
}

const bad = []
for (const file of walk(FN_DIR)) {
  const code = stripComments(readFileSync(file, 'utf8'))
  for (const h of scan(code)) bad.push(`${relative(FN_DIR, file)}:${h.line}  「${h.arg}」  ${h.text}`)
}
if (bad.length) {
  console.error(`✗ 云函数把客户端可控的集合名直接交给 db.collection() 共 ${bad.length} 处（云函数以管理员身份读写，规则不生效 → 跨集合读写口）：`)
  bad.forEach((b) => console.error(`  ${b}`))
  console.error('  修法：写死集合名，或先过集合白名单（如 policy.isAllowedCollection(collection) / ALLOWED.has(collection)）。')
  process.exit(1)
}
console.log('✓ 云函数无「客户端指定集合名」直通 db.collection()')

function selftest() {
  const REAL = resolve(HERE, '../..')
  const SRC_REL = 'miniprogram/cloudfunctions/getArticles/index.js'
  const SRC = join(REAL, SRC_REL)
  const base = readFileSync(SRC, 'utf8')
  const wrap = (body) => `\nexports.__probe = async (event) => {\n${body}\n}\n`
  const CASES = [
    {
      name: '解构 event.collection 直通（toggleWant 原样）',
      inject: wrap("  const { productId, collection } = event\n  const targetCollection = collection || 'products'\n  await db.collection(targetCollection).doc(productId).update({ data: {} })"),
      fail: true
    },
    { name: 'event.collection 直接作参数', inject: wrap('  return db.collection(event.collection).get()'), fail: true },
    {
      name: 'String(event.xxx) 包一层',
      inject: wrap("  const col = String(event.target || '').trim()\n  return db.collection(col).count()"),
      fail: true
    },
    {
      name: '解构重命名 { collection: c }',
      inject: wrap('  const { collection: c } = event\n  return db.collection(c).get()'),
      fail: true
    },
    {
      name: '对照：先过白名单 isAllowedCollection',
      inject: wrap("  const col = String(event.collection || '')\n  if (!policy.isAllowedCollection(col)) return\n  return db.collection(col).get()"),
      fail: false
    },
    {
      name: '对照：ALLOWED.has 白名单',
      inject: wrap("  const { kind } = event\n  if (!ALLOWED.has(kind)) return\n  return db.collection(kind).get()"),
      fail: false
    },
    {
      name: '对照：只在注释里出现',
      inject: '\n// const { collection } = event; db.collection(collection)\n',
      fail: false
    }
  ]
  let ok = true
  for (const c of CASES) {
    const dir = mkdtempSync(join(tmpdir(), 'cf-client-collection-selftest-'))
    try {
      const target = join(dir, SRC_REL)
      mkdirSync(dirname(target), { recursive: true })
      writeFileSync(target, base + c.inject)
      const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url), '--root', dir], { encoding: 'utf8' })
      const failed = r.status !== 0
      if (failed === c.fail) console.log(`  ✓ ${c.fail ? '注入' : '对照'}「${c.name}」${c.fail ? '被检出' : '未误报'}`)
      else {
        ok = false
        console.error(`  ✗ 「${c.name}」期望${c.fail ? '失败' : '通过'}，实际${failed ? '失败' : '通过'}\n${r.stdout}${r.stderr}`)
      }
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  }
  if (readFileSync(SRC, 'utf8') !== base) {
    console.error('✗ 自检改动了真源码')
    process.exit(1)
  }
  if (!ok) process.exit(1)
  console.log(`✓ selftest 通过：${CASES.length} 个用例（含 3 个不误报对照）；真源码未被改动`)
  process.exit(0)
}
