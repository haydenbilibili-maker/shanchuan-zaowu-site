/**
 * 待核销预约队列：店员工作台的「今日 N 位」与现场服务的列表共用这一份口径（2026-12-27）。
 *
 * 口径：status 为 confirmed / pending、日期从 7 天前到以后；没有写门店的旧预约各店都看得到。
 * 角标只数今天 —— 以前把没来的、下个月的都算进去，数字永远降不下来。
 */
const { pagedGet } = require('../../../../utils/pagedGet')

const LOOKBACK_DAYS = 7
const MAX_ROWS = 200

function dayKey(d) {
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

function shiftDay(now, days) {
  return dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() + days))
}

/** 今天在前（按时段），其次以后，最后是已过日子还没核销的（近的在前） */
function arrange(rows, storeId, now) {
  const today = dayKey(now)
  const tomorrow = shiftDay(now, 1)
  const rank = (d) => (d === today ? 0 : d > today ? 1 : 2)
  const list = (rows || [])
    .filter((r) => r && (!storeId || !r.storeId || r.storeId === storeId))
    .map((r) => {
      const date = String(r.date || '')
      const k = rank(date)
      const short = date.length >= 10 ? date.slice(5, 10) : date
      return {
        ...r,
        isPast: k === 2,
        dayText: k === 0 ? '今天' : date === tomorrow ? '明天' : k === 2 ? `${short} 未到店` : short
      }
    })
    .sort((a, b) => {
      const ka = rank(String(a.date || ''))
      const kb = rank(String(b.date || ''))
      if (ka !== kb) return ka - kb
      const x = `${a.date || ''} ${a.time || ''}`
      const y = `${b.date || ''} ${b.time || ''}`
      const c = x < y ? -1 : x > y ? 1 : 0
      return ka === 2 ? -c : c
    })
  return { list, todayCount: list.filter((r) => String(r.date || '') === today).length }
}

/** 读不到就抛错，由页面决定怎么说；不拿空列表冒充「没有预约」 */
async function loadBookingQueue(db, storeId, { todayOnly = false } = {}) {
  const now = new Date()
  const _ = db.command
  const rows = await pagedGet(() => db.collection('bookings')
    .where({
      status: _.in(['confirmed', 'pending']),
      date: todayOnly ? dayKey(now) : _.gte(shiftDay(now, -LOOKBACK_DAYS))
    })
    .orderBy('date', 'asc'), MAX_ROWS)
  return arrange(rows, storeId, now)
}

module.exports = { arrange, dayKey, loadBookingQueue }
