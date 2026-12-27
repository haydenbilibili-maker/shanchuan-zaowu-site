/**
 * 营收「较上月同期」（Hayden 2026-12-27 定：本月至今不再对比上月整月）。
 *
 * 两边都算到昨天为止：今天还没过完，门店日报也多在打烊后才录，算进来白天总会偏低。
 * 上月没有对应日期时算到上月最后一天（3 月 31 日对 2 月全月）；1 号还没有完整的一天，不比。
 */
const pad2 = (n) => String(n).padStart(2, '0')
const dayKey = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`

/** @returns {null | {ym, end, todayStartMs, prevYm, prevEnd, prevStartMs, prevEndMs}} 1 号返回 null */
function samePeriod(now) {
  const y = now.getFullYear()
  const m = now.getMonth()
  const days = now.getDate() - 1
  if (days < 1) return null
  const prevStart = new Date(y, m - 1, 1)
  const prevDays = Math.min(days, new Date(y, m, 0).getDate())
  const prevEnd = new Date(y, m - 1, prevDays)
  return {
    ym: `${y}-${pad2(m + 1)}`,
    end: dayKey(new Date(y, m, days)),
    todayStartMs: new Date(y, m, now.getDate()).getTime(),
    prevYm: dayKey(prevStart).slice(0, 7),
    prevEnd: dayKey(prevEnd),
    prevStartMs: prevStart.getTime(),
    prevEndMs: new Date(y, m - 1, prevDays + 1).getTime() - 1
  }
}

/** 任一边没取到（null）就不比 */
function compareLabel(current, previous) {
  if (current == null || previous == null) return { momLabel: '—', momClass: 'flat' }
  if (previous > 0) {
    const pct = Math.round(((current - previous) / previous) * 1000) / 10
    return {
      momLabel: `${pct > 0 ? '+' : ''}${pct}%`,
      momClass: pct > 0.5 ? 'up' : (pct < -0.5 ? 'down' : 'flat')
    }
  }
  return current > 0 ? { momLabel: '新', momClass: 'up' } : { momLabel: '—', momClass: 'flat' }
}

/** 本月订单里今天之前的合计 */
function sumBefore(rows, beforeMs, amountOf) {
  return (rows || []).reduce((sum, o) => {
    const t = new Date(o && o.createTime).getTime()
    return t < beforeMs ? sum + amountOf(o) : sum
  }, 0)
}

module.exports = { samePeriod, compareLabel, sumBefore }
