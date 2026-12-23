const { DAYS, dateOfIndex } = require('../calendar/utils/calendarData')
const { trails } = require('../../../utils/natureTrails')

const categories = ['全部', ...new Set(DAYS.map(day => day.c))]
const book = DAYS.map((d, index) => ({
  day: d.d, name: d.n, latin: d.la, category: d.c, term: d.t, date: dateOfIndex(index),
  key: [d.n, d.la, d.g, d.c, d.t, d.d, dateOfIndex(index), ...(d.k || [])].join(' ').toLowerCase()
}))
const findTrail = day => trails.find(t => t.days.includes(day))
const findDay = day => book.find(row => row.day === day)

function search(category, value, marks, readOnly) {
  const query = value.trim().toLowerCase()
  return book.filter(row => (!readOnly || marks[row.day]) &&
    (category === '全部' || row.category === category) && row.key.includes(query))
}

function growth(marks) {
  const read = book.filter(row => marks[row.day])
  const kinds = new Set(read.map(row => row.category)).size
  const chapters = trails.map(t => ({ ...t, count: t.days.filter(day => marks[day]).length }))
  const finished = chapters.filter(t => t.count === t.days.length).length
  const awards = [
    { title: '初翻一页', count: read.length, goal: 1, unit: '页' },
    { title: '跨类观察', count: kinds, goal: 4, unit: '类' },
    { title: '专题行家', count: finished, goal: trails.length, unit: '辑' },
    { title: '百页博物志', count: read.length, goal: 100, unit: '页' }
  ].map(item => ({ ...item, earned: item.count >= item.goal }))
  return { count: read.length, kinds, finished, chapters, awards, total: book.length,
    earned: awards.filter(item => item.earned).length }
}

function line(row, marks) {
  return { day: row.day, name: row.name, category: row.category, term: row.term,
    read: !!marks[row.day], label: row.date.slice(5).replace('-', ' / ') }
}

function detail(day, marks) {
  const row = findDay(day)
  const d = DAYS[book.indexOf(row)]
  const trail = findTrail(day)
  return { ...line(row, marks), date: row.date, latin: row.latin, essay: d.e, origin: d.o || '',
    habit: d.hb || '', atlasId: d.a || '', title: trail ? trail.title : '物种索引',
    ask: trail ? trail.ask : '看一看它的轮廓，哪一处细节让你记住了它？',
    siblings: trail ? trail.days.map(key => line(findDay(key), marks)) : [] }
}

function mission(speciesId) {
  if (!speciesId) return null
  const day = DAYS.find(row => row.a === speciesId)
  const trail = day && findTrail(day.d)
  if (trail) return { day: day.d, title: trail.title, ask: trail.ask }
  if (speciesId === '041') return { day: '', title: '矿石的光泽', ask: '隔着展柜慢慢改变视角，哪个晶面最先亮起来？' }
  return null
}

module.exports = { categories, findDay, search, growth, detail, line, mission }
