#!/usr/bin/env node
/**
 * 博物君 · 馆方资料摘要生成（2026-11-23；2026-12-27 加博物日历与养护指南）
 * 云函数之间不能互相 require，也够不到小程序分包 → 从真源生成副本：
 *   manageAtlas/catalog.js                          → askMuseumGuide/atlasDigest.js     图鉴物种
 *   subpackages/content/calendar/data/calendar2027  → askMuseumGuide/calendarDigest.js  365 天物种
 *   getCareGuides/defaults.js                       → askMuseumGuide/careDigest.js      养护指南
 *
 *   node miniprogram/scripts/build-museum-guide-atlas.mjs          写产物
 *   node miniprogram/scripts/build-museum-guide-atlas.mjs --check  只比对（test:museum-guide 也会比对）
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const MP = join(dirname(fileURLToPath(import.meta.url)), '..')
const SRC = join(MP, 'cloudfunctions/manageAtlas/catalog.js')
export const OUT = join(MP, 'cloudfunctions/askMuseumGuide/atlasDigest.js')

const CAL_SRC = join(MP, 'subpackages/content/calendar/data/calendar2027.js')
const CARE_SRC = join(MP, 'cloudfunctions/getCareGuides/defaults.js')
export const CAL_OUT = join(MP, 'cloudfunctions/askMuseumGuide/calendarDigest.js')
export const CARE_OUT = join(MP, 'cloudfunctions/askMuseumGuide/careDigest.js')

const BINOMIAL = /^[A-Z][a-z]+ (× )?[a-z-]+/

/** 去掉工艺后缀，得到物种本名：银杏押花 → 银杏 */
export const baseName = (zh) => String(zh || '').replace(/(叶押花|押花|枝叶标本|标本|松塔|叶脉|壳)$/, '')

/**
 * 图鉴别名里不能当成「就是这一种」的（2026-12-27 审计）。
 * 图鉴的别名原本给「在馆里翻页」用，宽一点无妨；讲解时宽了就会张冠李戴。
 *   GROUP：一类东西的统称 —— 只提示「馆里这一类有哪几种」，不拿某一种的特征当整类讲；
 *   DROP ：在中文里更常指另一种（花蛤 = 菲律宾蛤仔、九孔 = 杂色鲍、百日红 = 紫薇、天蓝石 = lazulite、
 *          蜈蚣草 = 凤尾蕨属、鹦鹉螺化石 ≠ 菊石、沙漠玫瑰多为石膏），或是会误中日常用语的词（小黄 / 带子 / Idea）。
 * 其余由规则判：几种共用、单独一个属名、或是别的物种名字的一部分 → 都算统称。
 */
const GROUP = ['鸟翼蝶', '押花', '干花', '苔藓', '松塔', '果松', '石英', '水晶', '陨石', '鲍鱼', '海胆', '砗磲', '车渠', '海星', '扇贝', '芋螺', '骨螺', '凤螺', '宝螺', '蚬蝶', '红蜻蜓', '大蜻蜓', '月神蛾', '月亮蛾', '树蕨', '晶洞', '铜矿石', '珍珠贝', '心形贝', '锹形虫', '燕蛾', '伟蜓', '黄蝶', '蜣螂', '屎壳郎', '尤加利', '海扇']
const DROP = ['花蛤', '九孔', '百日红', '天蓝石', '蜈蚣草', '小黄', '带子', '蓝蝴蝶', 'Idea', 'Spangle', '鹦鹉螺化石', '沙漠玫瑰', '莲瓣']

function loadSrc(file) {
  const m = { exports: {} }
  new Function('module', 'exports', 'require', readFileSync(file, 'utf8'))(m, m.exports, () => ({}))
  return m.exports
}

const emit = (head, data) => `/**\n * ${head}\n * 由 miniprogram/scripts/build-museum-guide-atlas.mjs 生成，勿手改；源改了重跑生成脚本，test:museum-guide 会比对是否过期。\n */\nmodule.exports = ${JSON.stringify(data, null, 2)}\n`

export function buildAtlasDigest() {
  const c = loadSrc(SRC)
  const seriesName = new Map(c.ATLAS_SERIES.map((s) => [s.id, s.name]))
  const calNames = loadSrc(CAL_SRC).DAYS.map((d) => d.n)
  const owners = {}
  c.ATLAS_SPECIES.forEach((s) => new Set(s.aliases || []).forEach((a) => { owners[a] = (owners[a] || 0) + 1 }))
  const isGroup = (a, s) => {
    if (GROUP.includes(a) || owners[a] > 1) return true
    if (/^[A-Za-z]+$/.test(a)) return BINOMIAL.test(s.nameLatin) && s.nameLatin.split(' ')[0] === a
    const own = baseName(s.nameZh)
    return c.ATLAS_SPECIES.some((o) => o !== s && o.nameZh.includes(a)) || calNames.some((n) => n !== own && n !== s.nameZh && n.includes(a))
  }
  const species = c.ATLAS_SPECIES.map((s) => {
    const own = [s.nameZh, baseName(s.nameZh), s.nameLatin]
    const extra = (s.aliases || []).filter((a) => a && String(a).length >= 2 && !DROP.includes(a) && !own.includes(a))
    return {
      no: s.no,
      zh: s.nameZh,
      latin: s.nameLatin,
      category: s.category,
      origin: s.origin || '',
      habit: s.habit || '',
      essay: s.essay || '',
      series: (s.seriesIds || []).map((id) => seriesName.get(id)).filter(Boolean),
      aliases: Array.from(new Set(own.concat(extra.filter((a) => !isGroup(a, s))))).filter((a) => a.length >= 2),
      groups: Array.from(new Set(extra.filter((a) => isGroup(a, s))))
    }
  })
  const series = c.ATLAS_SERIES.map((s) => ({ name: s.name, count: s.speciesIds.length, blurb: s.blurb || '' }))
  return emit('博物君 · 山海图鉴摘要（源 manageAtlas/catalog.js）。aliases = 就是这一种；groups = 一类的统称', { series, species })
}

/** 博物日历 365 天的物种：产地 / 习性 / 正文 / 观察 / 标本与保护说明 */
export function buildCalendarDigest() {
  const { YEAR, DAYS } = loadSrc(CAL_SRC)
  return emit('博物君 · 博物日历物种摘要（源 calendar2027.js）', DAYS.map((d) => ({
    date: `${YEAR}-${d.d.slice(0, 2)}-${d.d.slice(2)}`, zh: d.n, latin: d.la, category: d.c, origin: d.o, habit: d.hb, essay: d.e, watch: d.ob || '', specimen: d.bz || ''
  })))
}

export function buildCareDigest() {
  const { GUIDES } = loadSrc(CARE_SRC)
  return emit('博物君 · 养护指南摘要（源 getCareGuides/defaults.js）', Object.keys(GUIDES).map((k) => ({
    category: k, title: GUIDES[k].title, sections: GUIDES[k].sections.map((s) => ({ title: s.title, body: s.body, tips: s.tips || [] }))
  })))
}

export const OUTPUTS = [[OUT, buildAtlasDigest], [CAL_OUT, buildCalendarDigest], [CARE_OUT, buildCareDigest]]

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]
if (isMain) {
  let stale = 0
  for (const [out, build] of OUTPUTS) {
    const next = build()
    if (process.argv.includes('--check')) {
      if ((existsSync(out) ? readFileSync(out, 'utf8') : '') !== next) { stale++; console.error(`✗ ${out} 已过期：重跑 node miniprogram/scripts/build-museum-guide-atlas.mjs`) }
    } else {
      writeFileSync(out, next)
      console.log('✓ 已写 ' + out)
    }
  }
  if (stale) process.exit(1)
  if (process.argv.includes('--check')) console.log('✓ 博物君资料摘要与真源一致')
}
