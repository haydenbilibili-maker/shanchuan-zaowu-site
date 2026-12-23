// 单日共用一个通用提醒。不向系统日历写入账号、订单、藏品或检查详情。
function eventFor(date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null
  const ms = Date.parse(date + 'T10:00:00+08:00')
  if (!Number.isFinite(ms) || ms <= Date.now() || new Date(ms).toISOString().slice(0, 10) !== date) return null
  return {
    title: '山海造物 · 检查藏品',
    description: '打开山海造物小程序，在养护记录中查看今天的计划。',
    startTime: Math.floor(ms / 1000),
    alarm: true,
    alarmOffset: 0
  }
}

function key(owner) { return 'care_calendar_days_v1_' + owner }

function addedDates(owner) {
  const days = wx.getStorageSync(key(owner))
  if (days == null || days === '') return []
  if (!Array.isArray(days)) throw Error('invalid calendar cache')
  return days
}

function remember(owner, date, today) {
  const days = addedDates(owner).filter(d => d >= today && d !== date)
  wx.setStorageSync(key(owner), [...days, date])
}

module.exports = { eventFor, addedDates, remember }
