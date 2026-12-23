const { DAYS, dateOfIndex } = require('../calendar/utils/calendarData')
const { entries } = require('../calendar/utils/journal')
const { trails, current } = require('../../../utils/natureTrails')
const { findDay, growth } = require('../nature/model')

const KEY = 'study_quiz_2027_v1'
// 题目只取材于同辑的两张日签。答案用日期标识，调整展示次序不会交换答案。
const questions = {
  wing: ['停栖时，哪一种合起翅膀像带有叶脉的枯叶？', '1021'],
  shell: ['哪一种会借助壳里的气室调节浮力？', '0104'],
  leaf: ['哪一张押花的叶片呈扇形？', '1028'],
  shore: ['哪一种用勺子形的嘴在浅水里左右扫动？', '0508'],
  fur: ['哪一种的耳尖有簇毛，秋天会储藏松子？', '0103'],
  pond: ['哪一种春季下山产卵，秋季又回到山上？', '0429']
}
const topics = trails.map(t => ({
  id: t.id, title: t.title, days: t.days.slice(0, 2), quiz: questions[t.id][0]
}))
const angles = ['外形辨识', '生活环境', '观察方法']
const prompts = ['指出容易混淆的特征和肉眼可见的区别', '比较分布和生境，说明各自适应环境的方式',
  '分别给出一条不打扰生物的观察建议，以及一个可验证的问题']

function specimen(day) {
  const row = findDay(day)
  if (!row) return null
  const d = DAYS.find(item => item.d === day)
  return { day, date: row.date, name: row.name, latin: row.latin, category: row.category,
    origin: d.o || '暂无记载', habit: d.hb || '暂无记载', feature: d.ob || d.e }
}

function question(pair, angle) {
  if (pair.length !== 2 || pair[0] === pair[1] || !pair.every(findDay) || !angles.includes(angle)) return ''
  return '请对照' + pair.map(day => findDay(day).name).join('和') + '，' +
    prompts[angles.indexOf(angle)] + '。资料不足时请说明。'
}

function scores() {
  const value = wx.getStorageSync(KEY)
  if (value == null || value === '') return {}
  if (typeof value !== 'object' || Array.isArray(value) ||
    Object.keys(value).some(id => !topics.some(t => t.id === id) || value[id] !== questions[id][1])) {
    throw Error('bad scores')
  }
  return value
}

function answer(topic, day) {
  const task = topics.find(t => t.id === topic)
  if (!task || !task.days.includes(day)) return null
  if (questions[topic][1] !== day) return { correct: false, message: '再看看两页的习性与观察线索，换一个答案试试。' }
  const card = specimen(day)
  let message = '答对了。' + card.name + ' · ' + card.habit
  try {
    const before = scores()
    if (!before[topic]) wx.setStorageSync(KEY, { ...before, [topic]: day })
  } catch (_) { message += '。本机未能保存答题进度，可稍后重试。' }
  return { correct: true, message }
}

const cues = [
  ['形态', /形|轮廓|边缘|纹|斑|翅|羽|叶|鳞|壳|尾|触角|喙/],
  ['色彩', /颜色|色|蓝|绿|橙|黑|白|红|黄|紫|褐|银|金/],
  ['行为', /飞|游|跳|跑|停|吃|食|捕|爬|鸣|睡|活动|迁徙/],
  ['生境', /林|水|海|岸|山|溪|河|草地|湿地|沙地|公园|树上/]
]
const filters = ['全部', '有疑问', ...cues.map(c => c[0]), '其他']
function organize(note) {
  const parts = note.match(/[^。！？!?\n]+[。！？!?]*/g) || []
  const asks = parts.map(s => s.trim()).filter(s => /[?？]|为何|为什么|怎么|是否|如何|能否/.test(s))
  const tags = cues.filter(c => c[1].test(note)).map(c => c[0])
  if (!tags.length) tags.push('其他')
  if (asks.length) tags.unshift('有疑问')
  return { tags, asks: asks.join(' ') }
}

function snapshot() {
  let solved = {}, rows = [], notesOk = true, scoresOk = true
  const warnings = []
  try { solved = scores() } catch (_) { scoresOk = false; warnings.push('答题进度读取失败') }
  const state = current()
  if (state.warning) warnings.push(state.warning)
  try { rows = entries() } catch (_) { notesOk = false; warnings.push('本机手记读取失败') }
  const notes = rows.filter(r => r.note).map(r => ({
    day: r.date.slice(5).replace('-', ''), name: r.name, date: r.date, note: r.note, ...organize(r.note)
  })).sort((a, b) => b.day.localeCompare(a.day))
  const tasks = topics.map(t => ({ ...t, done: !!solved[t.id] }))
  const done = tasks.filter(t => t.done).length
  const report = notesOk && !state.warning && scoresOk ? year(rows, notes, state.marks, done) : null
  return { report, tasks, notes, notesOk, scoresOk, done, warning: warnings.join('。') }
}

// 按日签在 2027 卷中的位置统计，不将收藏时间当成实际观察日期。
function year(rows, notes, marks, done) {
  const journal = new Set(rows.map(r => r.date))
  const months = Array.from({ length: 12 }, (_, i) => ({ month: i + 1, count: 0 }))
  const counts = {}
  const pages = []
  DAYS.forEach((d, i) => {
    if (!marks[d.d] && !journal.has(dateOfIndex(i))) return
    const month = Number(d.d.slice(0, 2))
    months[month - 1].count++
    counts[d.c] = (counts[d.c] || 0) + 1
    pages.push({ day: d.d, name: d.n, month, category: d.c, date: dateOfIndex(i) })
  })
  const groups = Object.keys(counts).map(name => ({ name, count: counts[name] })).sort((a, b) => b.count - a.count)
  const top = groups.filter(g => g.count === groups[0].count).map(g => g.name).join('、')
  const peak = Math.max(1, ...months.map(m => m.count))
  const reading = growth(marks)
  return {
    pages, total: pages.length, groups, top, done, read: reading.count, chapters: reading.finished,
    notes: notes.length, saved: rows.filter(r => r.saved).length, pending: notes.filter(r => r.asks).length,
    months: months.map(m => ({ ...m, height: Math.round(m.count * 100 / peak) }))
  }
}

module.exports = { topics, angles, filters, specimen, question, answer, organize, snapshot }
