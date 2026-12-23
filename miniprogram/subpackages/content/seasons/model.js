const { DAYS, dateOfIndex, todayCst } = require('../calendar/utils/calendarData')
const { entries } = require('../calendar/utils/journal')

// 按节气归属，冬季包含同一公历年首尾两段冬至。每个节气只计一次。
const seasons = [
  { name: '春', title: '寻春', theme: '看新叶怎样舒展，记一笔花开的先后。', start: '立春' },
  { name: '夏', title: '听夏', theme: '在晨昏听一阵虫鸣，分辨声音的节奏。', start: '立夏' },
  { name: '秋', title: '拾秋', theme: '留心果实与种子的形状，想想它们怎样远行。', start: '立秋' },
  { name: '冬', title: '读冬', theme: '从枝头、羽色与足迹里寻找越冬的线索。', start: '立冬' }
]
const terms = DAYS.filter(d => d.j).map(d => d.j)
const dates = DAYS.map((day, i) => ({ date: dateOfIndex(i), day }))
const byDay = {}
dates.forEach(entry => { byDay[entry.date] = entry.day })

function fieldBook() {
  const rows = entries()
  const byDate = {}
  const groups = {}
  rows.forEach(row => {
    byDate[row.date] = row
    groups[row.category] = (groups[row.category] || 0) + 1
  })
  const now = todayCst()
  const current = dates.find(d => d.date.slice(5) === now.slice(5)) || dates[0]
  const tracks = seasons.map((s, index) => {
    const start = terms.indexOf(s.start)
    const tasks = []
    for (let offset = 0; offset < 6; offset++) {
      const term = terms[(start + offset) % terms.length]
      const days = dates.filter(d => d.day.t === term)
      const anchor = days.find(d => d.day.j === term)
      const noted = days.filter(d => byDate[d.date] && byDate[d.date].note)
      const saved = days.filter(d => byDate[d.date] && byDate[d.date].saved)
      const selected = noted[0] || saved[0] || anchor
      const label = anchor.day.d.slice(0, 2) + ' / ' + anchor.day.d.slice(2)
      tasks.push({ term, label, date: selected.date, mmdd: selected.day.d, name: selected.day.n,
        category: selected.day.c, prompt: selected.day.ob || selected.day.hb,
        done: noted.length > 0, count: noted.length, isAnchor: selected === anchor })

    }
    const count = tasks.filter(task => task.done).length
    return { ...s, index, tasks, count, complete: count === 6 }
  })
  const categories = Object.keys(groups).sort((a, b) => groups[b] - groups[a])
  const preferred = categories[0]
  const covers = rows.map(row => {
    const day = byDay[row.date]
    return { name: day.n, mmdd: day.d, term: day.t, latin: day.la, category: day.c }
  })
  covers.sort((a, b) => Number(b.category === preferred) - Number(a.category === preferred))
  return {
    tracks, covers, currentTerm: current.day.t, active: tracks.findIndex(s => s.tasks.some(t => t.term === current.day.t)),
    summary: {
      total: rows.length, notes: rows.filter(r => r.note).length, classes: categories.length,
      favorite: preferred || '', progress: tracks.reduce((sum, s) => sum + s.count, 0),
      badges: tracks.filter(s => s.complete).map(s => s.title), preview: now < '2027-01-01'
    }
  }
}

module.exports = { fieldBook }
