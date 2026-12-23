const { DAYS, dateOfIndex } = require('../calendar/utils/calendarData')
const { entries } = require('../calendar/utils/journal')
const checks = require('../utils/careChecks')

// 年鉴按日签的公历日期归档。一页即使既有收藏又有笔记也只占一格。
function yearbook(stamps, today) {
  const months = Array.from({ length: 12 }, (_, i) => ({
    month: i + 1, notes: 0, saved: 0, stamps: 0, rows: [], categories: {}
  }))
  const local = {}
  entries().forEach(row => { local[row.date] = row })
  DAYS.forEach((day, i) => {
    const date = dateOfIndex(i)
    const m = months[Number(day.d.slice(0, 2)) - 1]
    const row = local[date]
    const stamped = !!(stamps && stamps[day.d] && date <= today)
    if (stamped) m.stamps++
    if (!row) return
    if (row.note) m.notes++
    if (row.saved) m.saved++
    m.categories[day.c] = (m.categories[day.c] || 0) + 1
    m.rows.push({ date, name: day.n, category: day.c, mmdd: day.d,
      label: day.d.slice(0, 2) + ' / ' + day.d.slice(2),
      saved: !!row.saved, noted: !!row.note, stamped })
  })
  const peak = Math.max(1, ...months.map(m => m.rows.length))
  const bars = months.map(m => ({ month: m.month, count: m.rows.length,
    height: Math.round(100 * m.rows.length / peak) }))
  return { months, bars, pages: localCount(months, 'rows'), notes: localCount(months, 'notes'),
    saved: localCount(months, 'saved'), stamps: localCount(months, 'stamps') }
}

function localCount(months, key) {
  return months.reduce((sum, m) => sum + (key === 'rows' ? m.rows.length : m[key]), 0)
}

function monthView(book, month) {
  const m = book.months[month - 1]
  const categories = Object.keys(m.categories).sort((a, b) => m.categories[b] - m.categories[a])
  const groups = categories.map(name => ({ name, count: m.categories[name] }))
  const focus = m.rows.find(row => row.category === categories[0])
  return { month, groups, focus, rows: m.rows, notes: m.notes, saved: m.saved, stamps: m.stamps }
}

function chooseMonth(book, today) {
  const current = Number(today.slice(5, 7))
  if (today.startsWith('2027-') && book.months[current - 1].rows.length) return current
  const active = book.bars.filter(b => b.count > 0).sort((a, b) => b.count - a.count)
  return active.length ? active[0].month : today.startsWith('2027-') ? current : 1
}

function dateLabel(ms) {
  return Number.isFinite(ms) && ms > 0 && ms < 8640000000000000 - 28800000 ?
    new Date(ms + 28800000).toISOString().slice(0, 10) : ''
}

function timeline(logs, recent) {
  const rows = []
  logs.forEach((log, index) => {
    if (!log || !log.speciesId || log.wild) return
    const source = log.source === 'spot' && log.method === 'discover' ? 'shop' : 'atlas'
    const time = Number(log.createdAt)
    rows.push({ key: 'a' + index, source, title: log.speciesName || '图鉴记录',
      type: source === 'shop' ? '展柜采集' : log.source === 'calendar' ? '日签点亮' : '图鉴采集',
      time: time || 0, date: dateLabel(time), id: log.speciesId })
  })
  recent.forEach((item, index) => {
    if (!item || !item._id) return
    const time = Number(item.created_at)
    rows.push({ key: 'i' + index, source: 'identify', title: item.species_info && item.species_info.species_name_zh || '未定物种',
      type: '鉴定参考', time: time || 0, date: dateLabel(time), id: item._id })
  })
  return rows.sort((a, b) => b.time - a.time)
}

// 只统计本次服务端返回的持有清单，绝不枚举本机历史推断所有权。
function careSummary(owner, items) {
  const date = checks.today()
  const history = checks.read(owner)
  const rows = items.filter(item => item && item.key && item.orderId)
    .map(item => checks.status(history[item.key], date))
  const due = rows.filter(row => row.due).length
  const next = rows.map(row => row.next).filter(Boolean).sort()[0] || ''
  return { total: rows.length, due, next }
}

module.exports = { yearbook, monthView, chooseMonth, timeline, careSummary }
