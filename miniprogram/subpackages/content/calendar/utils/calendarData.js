/**
 * 博物日历 · 数据读取（2026-12-06；2026-12-07 2.0 加古名典籍 / 物候 / 标本笔记 / 关联词）
 * 数据真源：../data/calendar2027.js（365 天）；这里只做查询与展示字段的整理，不改数据。
 */
const { YEAR, DAYS } = require('../data/calendar2027')
const { sunTimes, moonPhase } = require('./sky')

const WEEK = ['日', '一', '二', '三', '四', '五', '六']
const MONTH_CN = ['一月', '二月', '三月', '四月', '五月', '六月', '七月', '八月', '九月', '十月', '十一月', '十二月']
const MONTH_EN = ['JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE', 'JULY', 'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER']

/** 门类 → 品类色令牌（VI §3.4：只做 6px 色点） */
const CATEGORY_TONE = {
  昆虫: 'insecta',
  植物: 'plantae',
  海洋: 'marine',
  鸟类: 'wood',
  兽类: 'wood',
  两栖爬行: 'plantae',
  鱼类: 'marine',
  其他: 'wood'
}

const INDEX = {}
DAYS.forEach((d, i) => {
  INDEX[d.d] = i
})

/** 公历星期（0 = 周日）；用 UTC 构造，避开时区换算 */
function weekdayOf(y, m, d) {
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay()
}

function pad2(n) {
  return (n < 10 ? '0' : '') + n
}

/** 北京时间的「今天」：YYYY-MM-DD */
function todayCst(now) {
  const d = now instanceof Date ? now : new Date()
  const cst = new Date(d.getTime() + d.getTimezoneOffset() * 60000 + 8 * 3600000)
  return `${cst.getFullYear()}-${pad2(cst.getMonth() + 1)}-${pad2(cst.getDate())}`
}

/** 2027 年内的日期原样返回；年前落到 1 月 1 日、年后落到 12 月 31 日 */
function clampDate(dateStr) {
  const s = String(dateStr || '')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return `${YEAR}-01-01`
  if (s < `${YEAR}-01-01`) return `${YEAR}-01-01`
  if (s > `${YEAR}-12-31`) return `${YEAR}-12-31`
  return INDEX[s.slice(5, 7) + s.slice(8, 10)] === undefined ? `${YEAR}-01-01` : s
}

function indexOfDate(dateStr) {
  const s = clampDate(dateStr)
  return INDEX[s.slice(5, 7) + s.slice(8, 10)]
}

function dateOfIndex(i) {
  const k = Math.max(0, Math.min(DAYS.length - 1, i))
  const d = DAYS[k].d
  return `${YEAR}-${d.slice(0, 2)}-${d.slice(2)}`
}

/** 页面展示用的一天 */
function dayView(dateStr) {
  const i = indexOfDate(dateStr)
  const raw = DAYS[i]
  const date = dateOfIndex(i)
  const month = Number(raw.d.slice(0, 2))
  const day = Number(raw.d.slice(2))
  const weekday = WEEK[weekdayOf(YEAR, month, day)]
  return {
    index: i,
    no: String(i + 1).padStart(3, '0'),
    date,
    month,
    day,
    monthCn: MONTH_CN[month - 1],
    monthEn: MONTH_EN[month - 1],
    weekday: `星期${weekday}`,
    lunar: raw.l,
    ganzhiYear: date < `${YEAR}-02-06` ? '丙午马年' : '丁未羊年',
    term: raw.t,
    hou: raw.h,
    houIdx: raw.hi,
    jieqi: raw.j || '',
    festival: raw.f || '',
    nameZh: raw.n,
    nameLatin: raw.la,
    category: raw.c,
    tone: CATEGORY_TONE[raw.c] || 'wood',
    origin: raw.o,
    habit: raw.hb,
    essay: raw.e,
    speciesId: raw.s,
    atlasId: raw.a || '',
    total: DAYS.length,
    mmdd: raw.d,
    // 2.0：古名典籍 / 物候观察 / 标本笔记 / 馆藏关联词
    alias: splitSource(raw.g, ' · '),
    classic: splitSource(raw.dj, '——'),
    observe: raw.ob || '',
    specimen: raw.bz || '',
    kin: raw.k || []
  }
}

/** 「正文 + 分隔符 + 出处」拆成两段；没有分隔符时出处为空 */
function splitSource(text, sep) {
  const t = String(text || '')
  if (!t) return null
  const i = t.lastIndexOf(sep)
  if (i < 0) return { text: t, src: '' }
  return { text: t.slice(0, i).trim(), src: t.slice(i + sep.length).trim() }
}

/** 月历格：周日起排；每格带日期、物种名与是否交节 / 节日 */
/** 节气所属季节（月历色带用）：立春起每 6 个一季；同季相邻两个节气深浅交替，看得出每段从哪天到哪天 */
const TERM_ORDER = ['立春', '雨水', '惊蛰', '春分', '清明', '谷雨', '立夏', '小满', '芒种', '夏至', '小暑', '大暑', '立秋', '处暑', '白露', '秋分', '寒露', '霜降', '立冬', '小雪', '大雪', '冬至', '小寒', '大寒']
const SEASON_KEY = ['chun', 'xia', 'qiu', 'dong']
function bandOf(term) {
  const i = TERM_ORDER.indexOf(term)
  return i < 0 ? '' : `${SEASON_KEY[Math.floor(i / 6)]} b${i % 2}`
}

/** @param {object} [notes] 本机的「我的观察」（mmdd → 文本），有笔记的格子标 ✎ */
function monthGrid(month, notes) {
  const m = Math.max(1, Math.min(12, Number(month) || 1))
  const first = weekdayOf(YEAR, m, 1)
  const cells = []
  for (let k = 0; k < first; k++) cells.push({ empty: true, key: `e${k}` })
  DAYS.forEach((d, i) => {
    if (Number(d.d.slice(0, 2)) !== m) return
    cells.push({
      key: d.d,
      date: dateOfIndex(i),
      day: Number(d.d.slice(2)),
      name: d.n,
      mark: d.j || d.f || '',
      atlas: !!d.a,
      mmdd: d.d,
      jieqi: d.j || '',
      band: bandOf(d.t),
      note: !!(notes && notes[d.d]),
      moon: (moonPhase(dateOfIndex(i)) || {}).key || ''
    })
  })
  // 本月昼长：月初 → 月末，长了还是短了
  const last = new Date(Date.UTC(YEAR, m, 0)).getUTCDate()
  const a = sunTimes(YEAR, m, 1)
  const b = sunTimes(YEAR, m, last)
  const diff = b.len - a.len
  const light = { from: a.lenText, to: b.lenText, diff: diff === 0 ? '持平' : `${diff > 0 ? '长了' : '短了'} ${Math.abs(diff)} 分钟` }
  return { month: m, monthCn: MONTH_CN[m - 1], monthEn: MONTH_EN[m - 1], cells, light }
}

/**
 * 节气 · 三候（2026-12-07 质感轮）：这一天所在节气的三候、走到第几天、离下一个节气还有几天。
 * 1 月 1–4 日属 2026-12-22 起的冬至（年初那段只剩末候）：天数补上 10 天，候名取年底冬至那段。
 */
const HOU_ORDER = ['初候', '次候', '末候']
const PREV_WINTER_DAYS = 10 // 2026-12-22 至 12-31
function termInfo(dateStr) {
  const i = indexOfDate(dateStr)
  const t = DAYS[i].t
  let a = i
  while (a > 0 && DAYS[a - 1].t === t) a--
  let b = i
  while (b < DAYS.length - 1 && DAYS[b + 1].t === t) b++
  const names = {}
  DAYS.forEach((d) => { if (d.t === t && !names[d.hi]) names[d.hi] = d.h })
  const hous = HOU_ORDER.map((hi) => {
    const own = []
    for (let k = a; k <= b; k++) if (DAYS[k].hi === hi) own.push(k)
    const fmt = (k) => `${Number(DAYS[k].d.slice(0, 2))}.${Number(DAYS[k].d.slice(2))}`
    return { hi, name: names[hi] || '', range: own.length ? `${fmt(own[0])}–${fmt(own[own.length - 1])}` : a === 0 ? '2026 年底' : '2028 年初', cur: DAYS[i].hi === hi }
  })
  let n = i + 1
  while (n < DAYS.length && !DAYS[n].j) n++
  const offset = a === 0 && !DAYS[0].j ? PREV_WINTER_DAYS : 0
  return {
    term: t,
    nth: i - a + 1 + offset,
    hous,
    next: n < DAYS.length ? { name: DAYS[n].j, inDays: n - i } : null
  }
}

/** 问博物君（日签页与博物君页共用，2026-12-07）：一句「讲讲它」+ 一句按类别的实用问题（标本怎么养护 / 去哪看） */
const ASK_BY_CAT = {
  植物: (n) => `${n}做成标本，怎么保存才不褪色？`,
  昆虫: (n) => `${n}的标本怎么防虫防潮？`,
  鸟类: (n) => `${n}在城市里什么季节最容易见到？`,
  兽类: (n) => `${n}为什么受保护？标本从哪里来才合规？`,
  海洋: (n) => `${n}的标本放在家里要注意什么？`,
  鱼类: (n) => `${n}的骨骼标本是怎么做出来的？`,
  两栖爬行: (n) => `${n}有哪些容易被误会的地方？`
}
function asksFor(day) {
  const n = day.nameZh
  const out = [`讲讲${n}：它有什么有意思的地方？`]
  const f = ASK_BY_CAT[day.category]
  if (f) out.push(f(n))
  return out
}

module.exports = {
  YEAR,
  termInfo,
  asksFor,
  DAYS,
  todayCst,
  clampDate,
  indexOfDate,
  dateOfIndex,
  dayView,
  monthGrid
}
