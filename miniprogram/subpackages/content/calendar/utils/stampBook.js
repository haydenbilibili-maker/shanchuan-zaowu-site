/**
 * 博物日历 · 集章册数据（2026-12-07）
 *
 * 真源在云端 calendar_stamps（manageAtlas：collectCalendarDay 盖戳 / calendarStamps 读本人）。
 * 本地只做缓存（MMDD → 时间），让日签与集章册离线也能先画出来；云端回来后取并集，绝不在本地「补盖」。
 */
const { DAYS } = require('../data/calendar2027')
const { TERM_SEALS, FEST_STAMPS } = require('../data/almanacConfig')

const KEY = 'calendar_stamps_2027'

function readStamps() {
  try {
    const v = wx.getStorageSync(KEY)
    return v && typeof v === 'object' ? v : {}
  } catch (e) {
    return {}
  }
}

function mergeStamps(more) {
  const cur = readStamps()
  Object.keys(more || {}).forEach((k) => {
    if (/^\d{4}$/.test(k) && more[k]) cur[k] = cur[k] || more[k]
  })
  try { wx.setStorageSync(KEY, cur) } catch (e) { /* 存储满时只放内存 */ }
  return cur
}

function fetchStamps() {
  return wx.cloud
    .callFunction({ name: 'manageAtlas', data: { action: 'calendarStamps' } })
    .then((res) => {
      const days = (res && res.result && res.result.data && res.result.data.days) || {}
      return mergeStamps(days)
    })
    .catch(() => readStamps())
}

/** 集章册统计：日戳 / 节气印 / 纪念邮票 / 满月 */
function summarize(stamps) {
  const s = stamps || {}
  let days = 0
  let terms = 0
  let fests = 0
  const monthFull = []
  const monthCount = Array(12).fill(0)
  const monthTotal = Array(12).fill(0)
  DAYS.forEach((d) => {
    const m = Number(d.d.slice(0, 2)) - 1
    monthTotal[m] += 1
    if (!s[d.d]) return
    days += 1
    monthCount[m] += 1
    if (d.j && TERM_SEALS[d.j]) terms += 1
    if (FEST_STAMPS[d.d]) fests += 1
  })
  monthCount.forEach((c, i) => { if (c && c === monthTotal[i]) monthFull.push(i + 1) })
  return {
    days,
    terms,
    fests,
    totalDays: DAYS.length,
    totalTerms: Object.keys(TERM_SEALS).length,
    totalFests: Object.keys(FEST_STAMPS).length,
    monthCount,
    monthTotal,
    monthFull
  }
}

/**
 * 连续盖戳：today 为北京时间 YYYY-MM-DD。
 * current 今天盖了从今天往回数，今天还没盖从昨天往回数（今天还有机会，不算断）；best 全年最长一段。
 */
function streaks(stamps, today) {
  const s = stamps || {}
  const keys = DAYS.map((d) => d.d)
  let best = 0
  let run = 0
  keys.forEach((k) => {
    run = s[k] ? run + 1 : 0
    if (run > best) best = run
  })
  const t = today && today.slice(0, 4) === '2027' ? today.slice(5, 7) + today.slice(8, 10) : ''
  let i = t ? keys.indexOf(t) : -1
  if (i >= 0 && !s[keys[i]]) i -= 1
  let current = 0
  while (i >= 0 && s[keys[i]]) { current += 1; i -= 1 }
  return { current, best, today: t ? !!s[t] : false }
}

/** 章谱：12 枚里程碑章。need 为门槛，have 为当前进度；got 即已得（只增不减：日戳不会被撤） */
const SEASON_TERMS = { 春: 0, 夏: 6, 秋: 12, 冬: 18 }
function badges(stamps, today) {
  const s = stamps || {}
  const sum = summarize(s)
  const st = streaks(s, today)
  const seasonGot = {}
  Object.keys(SEASON_TERMS).forEach((k) => { seasonGot[k] = 0 })
  DAYS.forEach((d) => {
    const t = d.j && TERM_SEALS[d.j]
    if (t && s[d.d]) seasonGot[t.season] = (seasonGot[t.season] || 0) + 1
  })
  const B = [
    ['first', '初章', '盖下第一枚日戳', sum.days, 1],
    ['week', '七连', '连续七天不落', st.best, 7],
    ['moon', '卅连', '连续三十天不落', st.best, 30],
    ['full', '月满', '任意一个月一天不落', sum.monthFull.length, 1],
    ['spring', '春印', '春季六个节气印齐', seasonGot.春, 6],
    ['summer', '夏印', '夏季六个节气印齐', seasonGot.夏, 6],
    ['autumn', '秋印', '秋季六个节气印齐', seasonGot.秋, 6],
    ['winter', '冬印', '冬季六个节气印齐', seasonGot.冬, 6],
    ['ten', '十票', '集到十枚纪念邮票', sum.fests, 10],
    ['hundred', '百日', '集满一百枚日戳', sum.days, 100],
    ['half', '半程', '集满一百八十三枚日戳', sum.days, 183],
    ['year', '全年', '三百六十五天一天不落', sum.days, sum.totalDays]
  ]
  return B.map(([id, name, rule, have, need]) => ({ id, name, rule, have: Math.min(have, need), need, got: have >= need }))
}

/** 本次盖戳新得的章（盖之前 / 之后各算一次） */
function newBadges(before, after, today) {
  const was = {}
  badges(before, today).forEach((b) => { was[b.id] = b.got })
  return badges(after, today).filter((b) => b.got && !was[b.id])
}

module.exports = { KEY, readStamps, mergeStamps, fetchStamps, summarize, streaks, badges, newBadges }
