#!/usr/bin/env node
/**
 * 巨型文件棘轮（cross 域；2026-12-05 小程序全面审计 M2 / 第三轮）
 *
 * 背景：managerPageConfig.js 12,967 行、manager/index.wxss 6,632 行、workspace/_subviews.wxml 4,519 行、
 * pages/user/index.js 3,256 行……新功能一直往这几个文件里加，改动成本与冲突率越来越高，
 * 同时它们也是 manager 分包体积的主要来源。审计后续开发守则：**新功能不再往巨型文件里加**。
 *
 * 判据（miniprogram/ 下 .js / .wxml / .wxss，不含 node_modules / scripts / docs / 第三方 mp-html）：
 *   R1 已登记的巨型文件：行数 ≤ 基线 + SLACK（给修 bug 留一点余地；新功能请拆到新模块 / 组件）
 *   R2 未登记文件：行数 ≤ LIMIT（新长出来的巨型文件即红）
 *   R3 基线条目对应的文件必须还在（删了 / 拆了就删条目，或用 --update 收紧）
 *   EXEMPT：纯数据 / 语料文件（物种目录、种子文案）随内容增长，逐条写明理由，不参与 R1/R2。
 *
 * 用法：
 *   node miniprogram/scripts/check-giant-files.mjs
 *   node miniprogram/scripts/check-giant-files.mjs --update     （只收紧：把基线压到当前行数，删除已消失的条目）
 *   node miniprogram/scripts/check-giant-files.mjs --selftest   （注入只写临时目录）
 */
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync, cpSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const argv = process.argv.slice(2)
const rootIdx = argv.indexOf('--root')
const ROOT = rootIdx >= 0 ? resolve(argv[rootIdx + 1]) : resolve(HERE, '../..')
const MP = join(ROOT, 'miniprogram')
const BASELINE_FILE = join(MP, 'scripts', 'giant-files-baseline.json')

const LIMIT = 2500
const SLACK = 30

/** 纯数据 / 语料：随内容增长，不算「逻辑巨型文件」 */
const EXEMPT = {
  'cloudfunctions/askMuseumGuide/atlasDigest.js': '图鉴语料摘要（数据）',
  'cloudfunctions/askMuseumGuide/calendarDigest.js': '博物日历物种摘要（数据，build-museum-guide-atlas.mjs 生成）',
  'cloudfunctions/seedCommunityContent/rewrite2026.js': '社区种子文案（数据）',
  'cloudfunctions/seedCategories/community/rewrite2026.js': '社区种子文案（数据，与上同源）',
  'subpackages/feature/config/atlasCatalog.js': '图鉴物种目录（数据）',
  'cloudfunctions/manageAtlas/catalog.js': '图鉴物种目录云端副本（数据）',
}

if (argv.includes('--selftest')) selftest()

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === 'scripts' || name === 'docs' || name === 'mp-html' || name.startsWith('.')) continue
    const p = join(dir, name)
    const st = statSync(p)
    if (st.isDirectory()) walk(p, out)
    else if (/\.(js|wxml|wxss)$/.test(name)) out.push(p)
  }
  return out
}

const countLines = (file) => readFileSync(file, 'utf8').split('\n').length

const baseline = existsSync(BASELINE_FILE) ? JSON.parse(readFileSync(BASELINE_FILE, 'utf8')) : { files: {} }
const current = {}
for (const f of walk(MP)) {
  const rel = relative(MP, f).replace(/\\/g, '/')
  if (EXEMPT[rel]) continue
  const n = countLines(f)
  if (n > LIMIT || baseline.files[rel] != null) current[rel] = n
}

if (argv.includes('--update')) {
  const next = {}
  for (const [rel, base] of Object.entries(baseline.files)) {
    if (current[rel] == null) continue
    next[rel] = Math.min(base, current[rel])
  }
  writeFileSync(BASELINE_FILE, JSON.stringify({ ...baseline, updatedAt: new Date().toISOString().slice(0, 10), files: next }, null, 2) + '\n')
  console.log(`已收紧基线：${Object.keys(next).length} 个文件`)
  process.exit(0)
}

const bad = []
for (const [rel, base] of Object.entries(baseline.files)) {
  if (current[rel] == null) bad.push(`R3 基线里的 ${rel} 已不存在：删条目或跑 --update`)
  else if (current[rel] > base + SLACK) bad.push(`R1 ${rel} ${current[rel]} 行 > 基线 ${base} + ${SLACK}：新功能请拆到新模块 / 组件，不要继续往巨型文件里加`)
}
for (const [rel, n] of Object.entries(current)) {
  if (baseline.files[rel] == null && n > LIMIT) bad.push(`R2 ${rel} ${n} 行 > ${LIMIT}：新长出的巨型文件，先拆分（纯数据文件可登记 EXEMPT 并写理由）`)
}
if (bad.length) {
  console.error(`✗ 巨型文件棘轮 ${bad.length} 处：`)
  bad.forEach((b) => console.error(`  ${b}`))
  process.exit(1)
}
const shrink = Object.entries(baseline.files).filter(([rel, base]) => current[rel] < base)
console.log(`✓ 巨型文件未继续长大（登记 ${Object.keys(baseline.files).length} 个 / 上限 ${LIMIT} 行 / 余地 +${SLACK}）${shrink.length ? `；${shrink.length} 个已变小，可 --update 收紧` : ''}`)

function selftest() {
  const REAL = resolve(HERE, '../..')
  const realBaseline = JSON.parse(readFileSync(join(REAL, 'miniprogram/scripts/giant-files-baseline.json'), 'utf8'))
  const [bigRel, bigBase] = Object.entries(realBaseline.files)[0]
  const lines = (n) => Array.from({ length: n }, (_, i) => `// ${i}`).join('\n')
  const CASES = [
    { name: '登记文件长过基线 + 余地', files: { [bigRel]: lines(bigBase + SLACK + 1) }, fail: true },
    { name: '新文件超过上限', files: { [bigRel]: lines(bigBase), 'pages/new/index.js': lines(LIMIT + 1) }, fail: true },
    { name: '登记文件被删（基线残留）', files: {}, fail: true },
    { name: '对照：登记文件在余地内', files: { [bigRel]: lines(bigBase + SLACK) }, fail: false },
    { name: '对照：豁免数据文件超长', files: { [bigRel]: lines(bigBase), 'subpackages/feature/config/atlasCatalog.js': lines(LIMIT * 3) }, fail: false },
  ]
  let ok = true
  for (const c of CASES) {
    const dir = mkdtempSync(join(tmpdir(), 'giant-files-selftest-'))
    try {
      const bl = join(dir, 'miniprogram/scripts/giant-files-baseline.json')
      mkdirSync(dirname(bl), { recursive: true })
      writeFileSync(bl, JSON.stringify({ files: { [bigRel]: bigBase } }))
      for (const [rel, body] of Object.entries(c.files)) {
        const p = join(dir, 'miniprogram', rel)
        mkdirSync(dirname(p), { recursive: true })
        writeFileSync(p, body)
      }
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
  if (!ok) process.exit(1)
  console.log(`✓ selftest 通过：${CASES.length} 个用例（含 2 个不误报对照），只写临时目录`)
  process.exit(0)
}
