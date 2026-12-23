// 首页与内容分包共用专题目录。主包不引入整年日历、图版或手记。
const trails = [
  { id: 'wing', title: '蝶翼的伪装与光', days: ['1220', '1021', '0131', '0527'], ask: '先看翅缘，再看翅面。最先吸引你的是轮廓、颜色还是眼斑？' },
  { id: 'shell', title: '沿着螺旋去看海', days: ['0104', '0108', '0215', '1218'], ask: '沿着壳的外缘走一圈，哪里平滑，哪里有突起？' },
  { id: 'leaf', title: '一片叶的轮廓', days: ['1028', '1002', '1101', '0312'], ask: '从叶柄向外看，叶片在哪里分开？试着用手指在空中描一遍。' },
  { id: 'shore', title: '浅水边的长喙', days: ['0726', '0508', '0812', '0130'], ask: '比较喙尖的宽窄，猜猜它们会怎样在浅水里寻找食物？' },
  { id: 'fur', title: '林野里的尾巴', days: ['0103', '0222', '1111', '1216'], ask: '尾巴有多长？把它和身体的长度比一比。' },
  { id: 'pond', title: '池塘里的四双眼', days: ['0326', '0429', '0506', '0728'], ask: '眼睛长在头的哪个位置？想象它们浮在水面时能看到什么。' }
]
const READ = 'nature_read_2027'
const PREF = 'nature_interest_2027'

function record(key) {
  const value = wx.getStorageSync(key)
  if (value === '' || value == null) return {}
  if (typeof value !== 'object' || Array.isArray(value)) throw Error('invalid storage')
  return value
}

function current() {
  try {
    const marks = record(READ)
    if (Object.keys(marks).some(day => !/^\d{4}$/.test(day) ||
      !Number.isFinite(marks[day]) || marks[day] <= 0)) throw Error('invalid mark')
    return { marks, warning: '' }
  } catch (_) { return { marks: {}, warning: '本机阅读进度暂不可用，仍可浏览' } }
}

function toggle(day) {
  const state = current()
  if (state.warning) throw Error('unavailable')
  const marks = { ...state.marks }
  if (marks[day]) delete marks[day]
  else marks[day] = Date.now()
  wx.setStorageSync(READ, marks)
}

function interested() {
  try { return wx.getStorageSync(PREF) === true } catch (_) { return false }
}
function setInterest(enabled) { wx.setStorageSync(PREF, enabled === true) }

// 只看专题内日期是否存在，不读笔记正文。未完成的专题优先。
function pick() {
  const { marks } = current()
  let saved = {}, notes = {}
  if (interested()) {
    try {
      saved = record('calendar_bookmarks_2027')
      notes = record('calendar_notes_2027')
    } catch (_) { saved = {}; notes = {} }
  }
  const rotation = Math.floor((Date.now() + 28800000) / 86400000) % trails.length
  const order = trails.slice(rotation).concat(trails.slice(0, rotation))
  const open = order.filter(t => t.days.some(day => !marks[day]))
  let best, highest = -1
  for (const trail of open.length ? open : order) {
    const matches = trail.days.filter(day => Object.prototype.hasOwnProperty.call(saved, day) ||
      Object.prototype.hasOwnProperty.call(notes, day)).length
    const started = open.length && trail.days.some(day => marks[day])
    const score = matches * 2 + (started ? 1 : 0)
    if (score > highest) {
      highest = score
      best = { id: trail.id, title: trail.title, label: matches ? '兴趣推荐' : started ? '继续阅读' : '今日专题' }
    }
  }
  return best
}

module.exports = { trails, current, toggle, interested, setInterest, pick }
