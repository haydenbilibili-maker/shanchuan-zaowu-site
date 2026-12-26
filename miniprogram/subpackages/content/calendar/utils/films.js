/**
 * 博物日历 · 一分钟物种故事（2026-12-26《博物日历》视频节目接入）
 *
 * 故事文字随小程序走（data/films2027.js，由成片口播稿生成），没有网络也能读。
 * 影片在本馆视频号，云端 manageCalendarFilms.calendar 给「哪天放哪一条」：全年登记了哪些天（月历标记）、已到日子的视频号参数。
 * 本机缓存 10 分钟；读不到就当没有影片，故事照样能读。
 */
const { FILMS } = require('../data/films2027')

const KEY = 'calendar_films_2027'
const TTL = 10 * 60 * 1000
const EMPTY = { days: {}, films: {} }

/** 北京时间今天：缓存不跨天（过了零点就有新的一集） */
function dayKey() {
  return new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10)
}

function shape(data) {
  const days = {}
  const films = {}
  ;((data && data.days) || []).forEach((d) => { days[d] = true })
  ;((data && data.films) || []).forEach((f) => { if (f && f.mmdd && f.feedId && f.finder) films[f.mmdd] = f })
  return { days, films }
}

function loadFilms() {
  try {
    const c = wx.getStorageSync(KEY)
    if (c && c.day === dayKey() && Date.now() - c.at < TTL && c.at <= Date.now()) return Promise.resolve(shape(c.data))
  } catch (e) { /* 缓存不可用就直接请求 */ }
  return Promise.resolve()
    .then(() => wx.cloud.callFunction({ name: 'manageCalendarFilms', data: { action: 'calendar' } }))
    .then((res) => {
      const r = (res && res.result) || {}
      if (!r.success || !r.data) return EMPTY
      try { wx.setStorageSync(KEY, { day: dayKey(), at: Date.now(), data: r.data }) } catch (e) { /* ignore */ }
      return shape(r.data)
    })
    .catch(() => EMPTY)
}

function clock(sec) {
  const s = Math.round(Number(sec) || 0)
  return s ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : ''
}

/** 这一天的故事与影片；两样都没有返回 null（页面照旧，不留空位） */
function filmOf(all, mmdd) {
  const story = FILMS[mmdd] || null
  const v = (all && all.films && all.films[mmdd]) || null
  if (!story && !v) return null
  const st = story || {}
  return {
    mmdd,
    q: st.q || '',
    lines: st.s || [],
    a: st.a || '',
    clock: clock(st.t),
    by: (st.by || []).join('、'),
    src: st.src || [],
    nb: (st.nb || []).join('；'),
    feedId: v ? v.feedId : '',
    finder: v ? v.finder : '',
    /** 影片已登记、还没到日子 */
    soon: !v && !!(all && all.days && all.days[mmdd])
  }
}

module.exports = { loadFilms, filmOf }
