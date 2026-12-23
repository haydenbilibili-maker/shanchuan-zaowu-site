// 日签和观察继承原日历的本机范围。只存日期与标记时间，不复制笔记。
const { DAYS, dateOfIndex, clampDate, todayCst } = require('./calendarData')
const KEY = 'calendar_bookmarks_2027'
const LAST = 'calendar_resume_2027'
const dates = DAYS.map((d, i) => dateOfIndex(i))

function read(key) {
  const value = wx.getStorageSync(key)
  if (value === '' || value == null) return {}
  if (typeof value !== 'object' || Array.isArray(value)) throw Error('invalid calendar storage')
  return value
}

function toggle(mmdd) {
  const marks = { ...read(KEY) }
  if (marks[mmdd]) delete marks[mmdd]
  else marks[mmdd] = Date.now()
  wx.setStorageSync(KEY, marks)
  return !!marks[mmdd]
}

function state(day, remember) {
  const patch = { bookmarked: false, resume: '', journalError: '' }
  try {
    patch.bookmarked = !!read(KEY)[day.mmdd]
    if (remember) wx.setStorageSync(LAST, day.date)
    else {
      const last = wx.getStorageSync(LAST)
      if (dates.includes(last) && last !== day.date) patch.resume = last
    }
  } catch (_) { patch.journalError = '本机手记暂不可用' }
  return patch
}

function entries() {
  const notes = read('calendar_notes_2027')
  const marks = read(KEY)
  return DAYS.map((d, i) => ({
    date: dates[i], name: d.n, category: d.c,
    note: typeof notes[d.d] === 'string' ? notes[d.d].trim() : '',
    saved: Number(marks[d.d]) || 0
  })).filter(row => row.note || row.saved)
    .sort((a, b) => b.saved - a.saved || b.date.localeCompare(a.date))
}

function filter(rows, mode, keyword) {
  const query = keyword.trim().toLowerCase()
  return rows.filter(row => (mode === 'all' || row[mode]) &&
    [row.name, row.category, row.note, row.date, row.date.slice(5).replace('-', '')]
      .some(value => value.toLowerCase().includes(query)))
}

function recommendations(rows) {
  const seen = new Set(rows.map(row => row.date))
  const remaining = dates.filter(date => !seen.has(date))
  if (!rows.length) {
    const start = dates.indexOf(clampDate(todayCst()))
    return dates.slice(start).concat(dates.slice(0, start))
  }
  const category = rows[0].category
  const same = dates.filter((date, i) => !seen.has(date) && DAYS[i].c === category)
  return same.length ? same : remaining
}

// 只记录公开日期、固定动作和预览状态，不传查询、观察、问题或收藏列表。
function record(action, date, step) {
  try {
    const { trackBehavior } = require('../../../../utils/trackBehavior')
    trackBehavior(action, 'calendar', date, { step, preview: todayCst() < dates[0] })
  } catch (_) { /* 离线也能翻阅 */ }
}

module.exports = { toggle, state, entries, filter, recommendations, record }
