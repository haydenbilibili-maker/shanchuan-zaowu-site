/**
 * 博物日历一分钟影片 · 规则（2026-12-26）
 *
 * 集合 calendar_films：一天一份，_id = mmdd，{ feedId, finder, updatedAt, updatedBy }。
 * 视频本身在本馆视频号（与小程序同主体，可直接内嵌）；这里只记「哪天放哪一条」。
 * 顾客端：days = 已登记的日子（月历标记），films = 已到日子（北京时间）的视频号参数；没到的不给参数。
 */
const COLLECTION = 'calendar_films'
const YEAR = 2027
/** 本馆视频号，与 manageProducts/externalVideos.js 的 STORE_FINDERS 同一个 */
const STORE_FINDER = 'sphbtKfDFOzLQXM'
const FEED_RE = /^[A-Za-z0-9_=+/-]{6,300}$/
const MAX_BATCH = 366

class FilmError extends Error {}

function isMmdd(v) {
  const s = String(v || '')
  if (!/^\d{4}$/.test(s)) return false
  const d = new Date(Date.UTC(YEAR, Number(s.slice(0, 2)) - 1, Number(s.slice(2))))
  return `${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}` === s
}

/** 北京时间今天能放到哪一天：2027 年前一天都不放，2027 年后全放 */
function openUntil(now) {
  const t = new Date(now + 8 * 3600 * 1000)
  const y = t.getUTCFullYear()
  if (y < YEAR) return ''
  if (y > YEAR) return '1231'
  return `${String(t.getUTCMonth() + 1).padStart(2, '0')}${String(t.getUTCDate()).padStart(2, '0')}`
}

function publicFilms(rows, now) {
  const until = openUntil(now)
  const ok = (rows || []).filter((r) => r && isMmdd(r._id) && FEED_RE.test(r.feedId || '')).sort((a, b) => (a._id < b._id ? -1 : 1))
  return {
    days: ok.map((r) => r._id),
    films: ok.filter((r) => r._id <= until).map((r) => ({ mmdd: r._id, feedId: r.feedId, finder: r.finder || STORE_FINDER }))
  }
}

/**
 * 保存前核对：整批有一处不对就整批不存，说清是哪天。
 * items: [{ mmdd, feedId }]；feedId 留空 = 撤下这一天。
 */
function cleanItems(items) {
  if (!Array.isArray(items) || !items.length) throw new FilmError('没有要保存的内容')
  if (items.length > MAX_BATCH) throw new FilmError('一次最多保存 366 天')
  const seenDay = {}
  const seenFeed = {}
  return items.map((it) => {
    const mmdd = String((it && it.mmdd) || '').trim()
    const feedId = String((it && it.feedId) || '').trim()
    if (!isMmdd(mmdd)) throw new FilmError(`日期「${mmdd || '空'}」不对，应写成 0101 这样的四位数`)
    if (seenDay[mmdd]) throw new FilmError(`${mmdd} 写了两次`)
    seenDay[mmdd] = true
    if (feedId && !FEED_RE.test(feedId)) throw new FilmError(`${mmdd} 的视频 ID 格式不对，请到视频号助手重新复制`)
    if (feedId && seenFeed[feedId]) throw new FilmError(`${mmdd} 和 ${seenFeed[feedId]} 填了同一条视频`)
    if (feedId) seenFeed[feedId] = mmdd
    return { mmdd, feedId }
  })
}

/** 与已登记的合起来看：同一条视频不能挂在两天上 */
function assertNoClash(items, rows) {
  const after = {}
  ;(rows || []).forEach((r) => { if (r && r.feedId) after[r._id] = r.feedId })
  items.forEach((it) => { if (it.feedId) after[it.mmdd] = it.feedId; else delete after[it.mmdd] })
  const at = {}
  Object.keys(after).sort().forEach((d) => {
    if (at[after[d]]) throw new FilmError(`${d} 和 ${at[after[d]]} 填了同一条视频`)
    at[after[d]] = d
  })
}

module.exports = { COLLECTION, STORE_FINDER, FilmError, isMmdd, openUntil, publicFilms, cleanItems, assertNoClash }
