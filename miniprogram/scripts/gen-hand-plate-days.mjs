#!/usr/bin/env node
/**
 * 由博物日历真源生成 manageHandPlates/calendarSpecies.js（MMDD → [中文名, 学名, 类别, 是否提示保护]）。
 * 云函数部署包只含本目录，不能跨目录 require，故留一份只读副本；check:hand-plates 保证两边一致。
 * 用法：node miniprogram/scripts/gen-hand-plate-days.mjs [--check]
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const MP = join(dirname(fileURLToPath(import.meta.url)), '..')
const OUT = join(MP, 'cloudfunctions/manageHandPlates/calendarSpecies.js')
/** 标本笔记没写、但野生种在国家重点保护野生植物名录里的：派单时同样要提示 */
const EXTRA_PROTECTED = ['银杏', '水杉', '鹿角蕨', '红松']

export function build() {
  // 小程序真源是 CommonJS，仓库根是 ESM，故包一层函数执行
  const mod = { exports: {} }
  new Function('module', 'exports', readFileSync(join(MP, 'subpackages/content/calendar/data/calendar2027.js'), 'utf8'))(mod, mod.exports)
  const { DAYS } = mod.exports
  const rows = DAYS.map((d) => {
    const guard = /保护|CITES|违法|不可采/.test(d.bz || '') || EXTRA_PROTECTED.some((n) => d.n.indexOf(n) === 0)
    return `  '${d.d}': ${JSON.stringify([d.n, d.la, d.c, guard ? 1 : 0])}`
  })
  return `/**
 * 2027 博物日历一天一种：MMDD → [中文名, 学名, 类别, 是否提示保护]（只读副本，勿手改）
 * 真源：subpackages/content/calendar/data/calendar2027.js；生成：node miniprogram/scripts/gen-hand-plate-days.mjs
 */
const CALENDAR_SPECIES = {
${rows.join(',\n')}
}

module.exports = { CALENDAR_SPECIES }
`
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const want = build()
  if (process.argv.includes('--check')) {
    const same = readFileSync(OUT, 'utf8') === want
    console.log(same ? '✓ 物种表与日历一致' : '✗ 物种表与日历不一致，请重新生成')
    process.exit(same ? 0 : 1)
  }
  writeFileSync(OUT, want)
  console.log('已生成', OUT)
}
