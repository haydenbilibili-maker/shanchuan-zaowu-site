/**
 * 博物日历 · 标本师手绘（2026-12-25）
 *
 * 真源在云端 manageHandPlates.calendar：全年哪天有手绘（月历圆点），到当天才给图。
 * 本机缓存 10 分钟；读不到就当没有手绘，页面照常用刻版线描。
 */
const { cloudIdToHttps, thumbUrl } = require('../../../../utils/imageUrl')

const KEY = 'calendar_hand_plates_2027'
const TTL = 10 * 60 * 1000
const EMPTY = { days: {}, plates: {} }

/** 北京时间今天：缓存不跨天（过了零点就有新的一张） */
function dayKey() {
  return new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10)
}

function shape(data) {
  const days = {}
  const plates = {}
  ;((data && data.days) || []).forEach((d) => { days[d] = true })
  ;((data && data.plates) || []).forEach((p) => { if (p && p.mmdd && p.plate) plates[p.mmdd] = p })
  return { days, plates }
}

function loadHandPlates() {
  try {
    const c = wx.getStorageSync(KEY)
    if (c && c.day === dayKey() && Date.now() - c.at < TTL && c.at <= Date.now()) return Promise.resolve(shape(c.data))
  } catch (e) { /* 缓存不可用就直接请求 */ }
  return wx.cloud
    .callFunction({ name: 'manageHandPlates', data: { action: 'calendar' } })
    .then((res) => {
      const r = (res && res.result) || {}
      if (!r.success || !r.data) return EMPTY
      try { wx.setStorageSync(KEY, { day: dayKey(), at: Date.now(), data: r.data }) } catch (e) { /* ignore */ }
      return shape(r.data)
    })
    .catch(() => EMPTY)
}

/** 当天的手绘（没有返回 null）；big = 装裱后的成品照，没有就用手绘图 */
function handOf(all, mmdd) {
  const p = all && all.plates && all.plates[mmdd]
  if (!p) return null
  return {
    no: p.no, artist: p.artist || '标本师', framerId: p.framerId || '', memo: p.memo || '', medium: p.medium || '', sizeText: p.sizeText || '',
    state: p.state || '', productId: p.productId || '',
    fileID: p.plate, url: thumbUrl(p.plate, 900), big: cloudIdToHttps(p.work || p.plate)
  }
}

module.exports = { loadHandPlates, handOf }
