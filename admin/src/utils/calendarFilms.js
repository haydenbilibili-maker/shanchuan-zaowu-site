/**
 * 博物日历一分钟影片 · 批量粘贴解析（2026-12-26）
 * 一行一集：日期 + 视频 ID。日期认 0101 / 1-1 / 1.1 / 1月1日 / 2027-01-01；只写日期不写 ID = 撤下那天。
 * 权威校验在云函数 manageCalendarFilms/filmCore.js，这里只负责把粘贴的文字拆开、指出读不懂的行。
 */
const PAD = (n) => String(n).padStart(2, '0')

export function parseDay(token) {
  const s = String(token || '').trim().replace(/^2027[-/.年]/, '')
  let m = /^(\d{2})(\d{2})$/.exec(s)
  if (!m) m = /^(\d{1,2})[-/.月](\d{1,2})日?$/.exec(s)
  if (!m) return ''
  const month = Number(m[1])
  const day = Number(m[2])
  const d = new Date(Date.UTC(2027, month - 1, day))
  return d.getUTCMonth() === month - 1 && d.getUTCDate() === day ? PAD(month) + PAD(day) : ''
}

export function parseFilmLines(text) {
  const items = []
  const errors = []
  String(text || '').split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim()
    if (!line) return
    const [head, ...rest] = line.split(/[\s,，\t]+/).filter(Boolean)
    const mmdd = parseDay(head)
    if (!mmdd) errors.push(`第 ${i + 1} 行的日期读不懂：${head}`)
    else if (rest.length > 1) errors.push(`第 ${i + 1} 行多了内容，只要日期和视频 ID`)
    else items.push({ mmdd, feedId: rest[0] || '' })
  })
  return { items, errors }
}

export function dayText(mmdd) {
  return `${Number(mmdd.slice(0, 2))} 月 ${Number(mmdd.slice(2))} 日`
}
