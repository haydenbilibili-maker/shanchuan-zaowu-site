#!/usr/bin/env node
/**
 * 《博物日历》视频节目 → 小程序日历里的一分钟物种故事（2026-12-26）
 *
 * 从成片目录读每集的 _口播稿.txt 与 _来源清单.txt，写进 subpackages/content/calendar/data/films2027.js。
 * 按日期合并：目录里有的那几天覆盖，其余月份保留。物种名对不上日历就停下，不写文件。
 * 用法：node miniprogram/scripts/gen-calendar-films.mjs --dir <成片目录> [--dry]
 */
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const MP = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const OUT = join(MP, 'subpackages/content/calendar/data/films2027.js')
const DAYS = join(MP, 'subpackages/content/calendar/data/calendar2027.js')
const SIGN_OFF = '明天，再翻一页。'

function loadCjs(file) {
  const m = { exports: {} }
  new Function('module', 'exports', 'require', readFileSync(file, 'utf8'))(m, m.exports, () => ({}))
  return m.exports
}

/** 第一句是问题，片尾揭晓那一句是答案，中间是故事 */
export function parseScript(text) {
  const sec = Number((/全长\s*(\d+)\s*秒/.exec(text) || [])[1])
  const lines = text.split(/\r?\n/).map((l) => (/^\[\s*[\d.]+\s*-\s*[\d.]+\s*秒\]\s*(.+)$/.exec(l) || [])[1]).filter(Boolean).map((l) => l.trim())
  if (lines[lines.length - 1] === SIGN_OFF) lines.pop()
  if (!sec || lines.length < 5) throw new Error('口播稿读不出时长或句子')
  return { t: sec, q: lines[0], s: lines.slice(1, -1), a: lines[lines.length - 1] }
}

/** by：需要署名的作者（去重）；src：资料出处；nb：没有出处的说明 */
export function parseSources(text) {
  const by = []
  const src = []
  const nb = []
  const add = (list, v) => { if (v && !list.includes(v)) list.push(v) }
  text.split(/\r?\n/).forEach((l) => {
    const c = l.split('　')
    if (c[0] === '照片' || c[0] === '视频') {
      if (/^Pexels/.test(c[1] || '')) add(by, 'Pexels')
      else add(by, `${c[1]}（${c[2]}）`)
    } else if (c[0] === '依据') {
      const t = c.slice(1).join(' ')
      const i = t.indexOf('：')
      if (i < 0) add(nb, t)
      else if (!/^(同上|同类史料|小程序博物日历)/.test(t.slice(i + 1).trim())) add(src, t.slice(i + 1).trim())
    }
  })
  // 有的清单把说明和出处写在同一行、没有冒号；一条出处都没认出来时，用第一条依据全文当出处
  if (!src.length && nb.length) src.push(nb.shift())
  return { by, src, nb }
}

function main() {
  const i = process.argv.indexOf('--dir')
  const dir = i > 0 ? process.argv[i + 1] : ''
  if (!dir || !existsSync(dir)) { console.error('✗ 请用 --dir 指定成片目录'); process.exit(1) }
  const nameOf = {}
  loadCjs(DAYS).DAYS.forEach((d) => { nameOf[d.d] = d.n })
  const films = existsSync(OUT) ? loadCjs(OUT).FILMS : {}
  const bad = []
  let n = 0
  readdirSync(dir).filter((f) => /_口播稿\.txt$/.test(f)).sort().forEach((f) => {
    const [, mmdd, species] = /_(\d{4})_(.+)_口播稿\.txt$/.exec(f) || []
    if (!mmdd || !nameOf[mmdd]) return bad.push(`${f}：日期认不出`)
    // 日历里有「卷柏标本」「山茶押花」这样的叫法，视频只叫物种名
    if (nameOf[mmdd].replace(/(标本|押花)$/, '') !== species) return bad.push(`${mmdd}：视频是「${species}」，日历是「${nameOf[mmdd]}」`)
    const srcFile = join(dir, f.replace('_口播稿', '_来源清单'))
    try {
      if (!existsSync(srcFile)) throw new Error('缺来源清单')
      films[mmdd] = Object.assign(parseScript(readFileSync(join(dir, f), 'utf8')), parseSources(readFileSync(srcFile, 'utf8')))
      n += 1
    } catch (e) { bad.push(`${mmdd}：${e.message}`) }
  })
  if (bad.length || !n) { console.error('✗ 没有写入：\n  - ' + (bad.join('\n  - ') || '目录里没有口播稿')); process.exit(1) }
  const rows = Object.keys(films).sort().map((k) => `  '${k}': ${JSON.stringify(films[k])}`)
  const out = `/**
 * 《博物日历》一分钟物种故事（由 scripts/gen-calendar-films.mjs 从成片的口播稿与来源清单生成，不要手改）
 * t 片长（秒） q 开场的问题 s 故事 a 片尾的答案 by 影像署名 src 资料出处 nb 画面说明
 */
const FILMS = {
${rows.join(',\n')}
}

module.exports = { FILMS }
`
  if (!process.argv.includes('--dry')) writeFileSync(OUT, out)
  console.log(`✓ 写入 ${n} 集，共 ${rows.length} 集，${(Buffer.byteLength(out) / 1024).toFixed(1)} KiB`)
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main()
