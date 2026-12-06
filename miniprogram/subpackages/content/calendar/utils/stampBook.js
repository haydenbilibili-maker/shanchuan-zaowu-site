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

module.exports = { KEY, readStamps, mergeStamps, fetchStamps, summarize }
