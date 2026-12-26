/** 任意时间写法（毫秒数 / Date / {$date} / ISO 字符串）→ 毫秒；无法识别返回 0 */
export function toMs(v) {
  if (v == null || v === '') return 0
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0
  if (typeof v === 'object' && !(v instanceof Date)) {
    if (typeof v.toDate === 'function') return toMs(v.toDate())
    return '$date' in v ? toMs(v.$date) : 0
  }
  const ms = new Date(v).getTime()
  return Number.isFinite(ms) ? ms : 0
}

/** 北京时间的 YYYY-MM-DD（toISOString 是 UTC，早上 8 点前会得到昨天） */
export function beijingDate(ms = Date.now()) {
  return new Date(ms + 8 * 3600 * 1000).toISOString().slice(0, 10)
}
