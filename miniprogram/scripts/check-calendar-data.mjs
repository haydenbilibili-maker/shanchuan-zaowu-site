#!/usr/bin/env node
/**
 * check:calendar-data —— 2027 博物日历数据与联动（2026-12-06）
 *
 *  K1 365 天，0101–1231 连续不缺不重；必填字段齐全；短文 20–140 字且不含「治愈 / 神奇」（图鉴文案守则）
 *  K2 一天一种：物种编号、中文名、学名全年不重复
 *  K3 图鉴物种（a 字段）恰为 165 种：编号在图鉴目录里存在，中文名 / 学名与目录一致；新写物种编号 C001–C200 连续
 *  K4 云端副本 cloudfunctions/manageAtlas/calendarDays.js 与数据逐日一致（只认图鉴日）
 *  K5 节气交节日与香港天文台 2027 表一致；每天的「所在节气 / 候应」按交节日每 5 天一候重算一致
 *  K6 农历节日抽验：春节 / 元宵 / 端午 / 七夕 / 中秋 / 重阳落在正确的农历日
 *  K7 点亮图鉴只认服务端日期：manageAtlas 的 collectCalendarDay 调用不带客户端参数
 *
 * 用法：node miniprogram/scripts/check-calendar-data.mjs [--selftest]
 */
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'

const MP = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const P = {
  data: 'subpackages/content/calendar/data/calendar2027.js',
  cloud: 'cloudfunctions/manageAtlas/calendarDays.js',
  atlas: 'subpackages/feature/config/atlasCatalog.js',
  index: 'cloudfunctions/manageAtlas/index.js'
}

function loadCjs(rel) {
  const m = { exports: {} }
  const src = readFileSync(join(MP, rel), 'utf8')
  vm.runInThisContext(`(function (module, exports, require) {\n${src}\n})`, { filename: rel })(m, m.exports, () => ({}))
  return m.exports
}

// 香港天文台《2027 公历与农历日期对照表》节气日（北京时间）
const JIEQI = {
  '0105': '小寒', '0120': '大寒', '0204': '立春', '0219': '雨水', '0306': '惊蛰', '0321': '春分',
  '0405': '清明', '0420': '谷雨', '0506': '立夏', '0521': '小满', '0606': '芒种', '0621': '夏至',
  '0707': '小暑', '0723': '大暑', '0808': '立秋', '0823': '处暑', '0908': '白露', '0923': '秋分',
  '1008': '寒露', '1023': '霜降', '1107': '立冬', '1122': '小雪', '1207': '大雪', '1222': '冬至'
}
const HOU = {
  立春: '东风解冻 蛰虫始振 鱼陟负冰', 雨水: '獭祭鱼 候雁北 草木萌动', 惊蛰: '桃始华 仓庚鸣 鹰化为鸠',
  春分: '玄鸟至 雷乃发声 始电', 清明: '桐始华 田鼠化为鴽 虹始见', 谷雨: '萍始生 鸣鸠拂其羽 戴胜降于桑',
  立夏: '蝼蝈鸣 蚯蚓出 王瓜生', 小满: '苦菜秀 靡草死 麦秋至', 芒种: '螳螂生 鵙始鸣 反舌无声',
  夏至: '鹿角解 蝉始鸣 半夏生', 小暑: '温风至 蟋蟀居宇 鹰始鸷', 大暑: '腐草为萤 土润溽暑 大雨时行',
  立秋: '凉风至 白露降 寒蝉鸣', 处暑: '鹰乃祭鸟 天地始肃 禾乃登', 白露: '鸿雁来 玄鸟归 群鸟养羞',
  秋分: '雷始收声 蛰虫坯户 水始涸', 寒露: '鸿雁来宾 雀入大水为蛤 菊有黄华', 霜降: '豺乃祭兽 草木黄落 蛰虫咸俯',
  立冬: '水始冰 地始冻 雉入大水为蜃', 小雪: '虹藏不见 天气上升地气下降 闭塞而成冬', 大雪: '鹖鴠不鸣 虎始交 荔挺出',
  冬至: '蚯蚓结 麋角解 水泉动', 小寒: '雁北乡 鹊始巢 雉始雊', 大寒: '鸡始乳 征鸟厉疾 水泽腹坚'
}
const LUNAR_FEST = { '0206': '正月初一', '0220': '正月十五', '0609': '五月初五', '0808': '七月初七', '0915': '八月十五', '1008': '九月初九' }
const REQUIRED = ['d', 'l', 't', 'h', 'hi', 'n', 'la', 'c', 'o', 'hb', 'e', 's']

function expectedHou() {
  const day0 = Date.UTC(2027, 0, 1)
  const toIdx = (mmdd) => (Date.UTC(2027, Number(mmdd.slice(0, 2)) - 1, Number(mmdd.slice(2))) - day0) / 86400000
  const marks = [[-10, '冬至']].concat(Object.entries(JIEQI).map(([k, v]) => [toIdx(k), v])).sort((a, b) => a[0] - b[0]) // 2026-12-22 冬至 = 第 -10 天；键 1008 等是整数键会被排到前面，故排序
  const out = []
  for (let i = 0; i < 365; i++) {
    let mk = marks[0]
    for (const m of marks) if (m[0] <= i) mk = m
    const k = Math.min(2, Math.floor((i - mk[0]) / 5))
    out.push({ t: mk[1], h: HOU[mk[1]].split(' ')[k], hi: ['初候', '次候', '末候'][k] })
  }
  return out
}

function check(S) {
  const e = []
  const days = S.data.DAYS || []
  // K1
  if (days.length !== 365) e.push(`K1 天数 ${days.length} ≠ 365`)
  const d0 = Date.UTC(2027, 0, 1)
  days.forEach((x, i) => {
    const dt = new Date(d0 + i * 86400000)
    const want = String(dt.getUTCMonth() + 1).padStart(2, '0') + String(dt.getUTCDate()).padStart(2, '0')
    if (x.d !== want) e.push(`K1 第 ${i + 1} 天日期 ${x.d} ≠ ${want}`)
    REQUIRED.forEach((k) => { if (!String(x[k] || '').trim()) e.push(`K1 ${x.d} 缺字段 ${k}`) })
    const len = [...String(x.e || '')].length
    if (len < 20 || len > 140) e.push(`K1 ${x.d} 短文 ${len} 字（应 20–140）`)
    if (/治愈|神奇/.test(x.e || '')) e.push(`K1 ${x.d} 短文含浮词`)
  })
  // K2
  for (const k of ['s', 'n', 'la']) {
    const seen = {}
    days.forEach((x) => {
      if (seen[x[k]]) e.push(`K2 ${k}=${x[k]} 重复（${seen[x[k]]} / ${x.d}）`)
      seen[x[k]] = x.d
    })
  }
  // K3
  const cat = {}
  ;(S.atlas.ATLAS_SPECIES || []).forEach((s) => { cat[s.id] = s })
  const atlasDays = days.filter((x) => x.a)
  if (atlasDays.length !== 165) e.push(`K3 图鉴日 ${atlasDays.length} ≠ 165`)
  atlasDays.forEach((x) => {
    const s = cat[x.a]
    if (!s) return e.push(`K3 ${x.d} 图鉴编号 ${x.a} 不存在`)
    if (s.nameZh !== x.n || s.nameLatin !== x.la) e.push(`K3 ${x.d} 与图鉴第 ${x.a} 页名字不一致`)
    if (x.s !== x.a) e.push(`K3 ${x.d} 图鉴物种的 s 应等于 a`)
  })
  const newIds = days.filter((x) => !x.a).map((x) => x.s).sort()
  const wantIds = Array.from({ length: 200 }, (_, i) => `C${String(i + 1).padStart(3, '0')}`)
  if (newIds.join() !== wantIds.join()) e.push('K3 新写物种编号不是 C001–C200 连续')
  // K4
  const cloud = S.cloud.CALENDAR_ATLAS_DAYS || {}
  const want = {}
  atlasDays.forEach((x) => { want[x.d] = x.a })
  const keys = new Set(Object.keys(cloud).concat(Object.keys(want)))
  keys.forEach((k) => { if (cloud[k] !== want[k]) e.push(`K4 云端副本 ${k}：${cloud[k] || '无'} ≠ ${want[k] || '无'}`) })
  // K5
  const exp = expectedHou()
  days.forEach((x, i) => {
    if ((x.j || '') !== (JIEQI[x.d] || '')) e.push(`K5 ${x.d} 交节 ${x.j || '无'} ≠ ${JIEQI[x.d] || '无'}`)
    const w = exp[i]
    if (w && (x.t !== w.t || x.h !== w.h || x.hi !== w.hi)) e.push(`K5 ${x.d} 候应 ${x.t}${x.hi}${x.h} ≠ ${w.t}${w.hi}${w.h}`)
  })
  // K6
  Object.entries(LUNAR_FEST).forEach(([d, l]) => {
    const x = days.find((y) => y.d === d)
    if (!x || x.l !== l) e.push(`K6 ${d} 农历应为 ${l}，实为 ${x ? x.l : '无'}`)
  })
  // K7
  if (!/action === 'collectCalendarDay'[\s\S]{0,80}collectCalendarDay\(db, openid\)/.test(S.indexSrc)) e.push('K7 collectCalendarDay 必须只传 (db, openid)，日期由服务端判定')
  return e
}

const S = {
  data: loadCjs(P.data),
  cloud: loadCjs(P.cloud),
  atlas: loadCjs(P.atlas),
  indexSrc: readFileSync(join(MP, P.index), 'utf8')
}

if (process.argv.includes('--selftest')) {
  const base = check(S)
  if (base.length) { console.error('✗ 自检前提失败\n  - ' + base.slice(0, 10).join('\n  - ')); process.exit(1) }
  const clone = () => JSON.parse(JSON.stringify(S.data.DAYS))
  const withDays = (fn) => { const d = clone(); fn(d); return { ...S, data: { DAYS: d } } }
  const cases = [
    ['少一天', withDays((d) => d.pop())],
    ['日期错位', withDays((d) => { d[40].d = '0211x' })],
    ['短文含浮词', withDays((d) => { d[5].e = d[5].e.slice(0, 40) + '，很治愈。' })],
    ['同一物种出现两天', withDays((d) => { d[10].n = d[11].n })],
    ['图鉴编号写错', withDays((d) => { const x = d.find((y) => y.a); x.a = '999'; x.s = '999' })],
    ['图鉴物种改了名字', withDays((d) => { const x = d.find((y) => y.a); x.n = x.n + '甲' })],
    ['云端副本漂移', { ...S, cloud: { CALENDAR_ATLAS_DAYS: { ...S.cloud.CALENDAR_ATLAS_DAYS, '0101': '001' } } }],
    ['交节日写错', withDays((d) => { const x = d.find((y) => y.d === '0321'); delete x.j })],
    ['候应错一天', withDays((d) => { d[80].h = '始电' })],
    ['端午农历错', withDays((d) => { d.find((y) => y.d === '0609').l = '五月初四' })],
    ['点亮改成信任客户端日期', { ...S, indexSrc: S.indexSrc.replace('collectCalendarDay(db, openid)', 'collectCalendarDay(db, openid, event.date)') }]
  ]
  let ok = true
  for (const [name, st] of cases) {
    const r = check(st)
    if (r.length) console.log(`  ✓ 检出注入：${name}`)
    else { ok = false; console.error(`  ✗ 漏检：${name}`) }
  }
  if (!ok) process.exit(1)
  console.log(`✓ 自检通过：${cases.length} 条注入全部检出（只改内存副本）`)
  process.exit(0)
}

const errs = check(S)
if (errs.length) {
  console.error(`✗ 博物日历数据 ${errs.length} 处问题：\n  - ` + errs.slice(0, 40).join('\n  - '))
  process.exit(1)
}
console.log('✓ 博物日历：365 天连续、一天一种不重复、图鉴 165 日与云端副本一致、节气候应与农历节日核对通过')
