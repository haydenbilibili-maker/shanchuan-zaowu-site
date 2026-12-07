/**
 * 今日一题（2026-12-07 夜）：从这本日历里已经翻过的一页出一道三选一（温故）—— 不走 AI、不占博物君次数，同一天永远是同一题。
 * 不出当天这一页：当天的物种名、学名、节气就印在题目上方，等于把答案摆在眼前。
 * 出题页 = 当天之前的某一页（按日序散开）；1 月 1 日还没有翻过的页，就从年里挑一页当预告。
 *
 * 题型（这一天有哪些就从里面按日序轮换）：
 *   classic 典籍出处：「鸿雁于飞，肃肃其羽」出自？
 *   alias   古名 / 别名：「鸿、原鹅」是哪一种的古名？（别名里含答案的字就不出这题，免得一眼看穿）
 *   hou     候应：「雁北乡」是哪个节气里的一候？
 *   latin   学名：「Anser cygnoides」是哪一种的学名？
 * 干扰项从同类别的其它日子里取（确定性），不与答案重名；选项顺序也按日序打乱。
 */
const { DAYS } = require('../data/calendar2027')

const TERMS = ['立春', '雨水', '惊蛰', '春分', '清明', '谷雨', '立夏', '小满', '芒种', '夏至', '小暑', '大暑', '立秋', '处暑', '白露', '秋分', '寒露', '霜降', '立冬', '小雪', '大雪', '冬至', '小寒', '大寒']

function others(i, pick, n) {
  const seen = new Set([pick(DAYS[i])])
  const out = []
  for (let k = 1; out.length < n && k < DAYS.length * 2; k++) {
    const j = (i + k * 37) % DAYS.length
    const v = pick(DAYS[j], DAYS[i])
    if (v && !seen.has(v)) {
      seen.add(v)
      out.push(v)
    }
  }
  return out
}

function shuffle(arr, seed) {
  const a = arr.slice()
  for (let k = a.length - 1; k > 0; k--) {
    const r = (seed * 31 + k * 17) % (k + 1)
    const t = a[k]
    a[k] = a[r]
    a[r] = t
  }
  return a
}

/** 出题页：当天之前的某一页（确定性散开） */
function sourceOf(i) {
  if (i <= 0) return 64
  return (((i + 1) * 2654435761) % 4294967296) % i
}

/** @param {number} i 这一天在 DAYS 里的序号（0–364） */
function quizFor(i) {
  const today = DAYS[i]
  if (!today) return null
  const j = sourceOf(i)
  const d = DAYS[j]
  const md = `${Number(d.d.slice(0, 2))} 月 ${Number(d.d.slice(2))} 日`
  const sameCat = (x) => (x.c === d.c ? x.n : '')
  const aliasText = d.g ? d.g.split(' · ')[0] : ''
  const aliasOk = aliasText && ![...d.n].some((ch) => aliasText.includes(ch))
  const classic = d.dj ? d.dj.split('——') : null
  const types = []
  if (classic && classic[1]) types.push('classic')
  if (aliasOk) types.push('alias')
  // 和今天同一个节气时，候应题的答案就是页头的节气 —— 不出
  if (d.t !== today.t) types.push('hou')
  types.push('latin')
  const build = (type) => {
    let q = ''
    let answer = ''
    let wrong = []
    let explain = ''
    if (type === 'classic') {
      q = `「${classic[0].trim()}」出自？`
      answer = classic[1].trim()
      wrong = others(j, (x) => (x.dj && x.dj.split('——')[1] ? x.dj.split('——')[1].trim() : ''), 2)
      explain = `出自${answer}，写的是那一页的${d.n}。`
    } else if (type === 'alias') {
      q = `「${aliasText}」是哪一种的古名或别名？`
      answer = d.n
      wrong = others(j, sameCat, 2)
      explain = `${d.n}，古称${aliasText}。`
    } else if (type === 'hou') {
      q = `「${d.h}」是哪个节气里的一候？`
      answer = d.t
      const t = TERMS.indexOf(d.t)
      wrong = [TERMS[(t + 2) % 24], TERMS[(t + 22) % 24]]
      explain = `${d.t}${d.hi}「${d.h}」：七十二候每五天一候，一个节气三候。`
    } else {
      q = `「${d.la}」是哪一种的学名？`
      answer = d.n
      wrong = others(j, sameCat, 2)
      explain = `${d.n}的学名是 ${d.la}：前一个词是属名，后一个是种加词。`
    }
    if (wrong.length < 2) return null
    const options = shuffle([{ t: answer, ok: true }].concat(wrong.map((t) => ({ t, ok: false }))), i + 7)
    return { type, q, options, explain, src: { index: j, md } }
  }
  // 同类物种太少凑不齐干扰项时，换下一种题型
  for (let k = 0; k < types.length; k++) {
    const r = build(types[(i + j + k) % types.length])
    if (r) return r
  }
  return null
}

module.exports = { quizFor, sourceOf }
