const { mission } = require('../nature/model')
const { isLocalLoggedOut } = require('../../../utils/userSession')

function owner() {
  return isLocalLoggedOut() ? '' : (getApp().globalData || {}).openid || ''
}

// 只记录此设备通过扫码且云端确认的点位。缓存不参与签到、图鉴解锁或核销。
function read(ownerId, storeId) {
  if (!ownerId) return { marks: {}, key: '', warning: '未登录，仅显示本次进度' }
  const key = 'gallery_trail_v1_' + ownerId + '_' + storeId
  try {
    const marks = wx.getStorageSync(key)
    if (marks === '' || marks == null) return { marks: {}, key }
    if (Array.isArray(marks) || typeof marks !== 'object') throw Error('invalid cache')
    return { marks, key }
  } catch (_) { return { marks: {}, key: '', warning: '本机进度读取失败，仅显示本次进度' } }
}

function confirm(progress, spot) {
  progress.marks[spot.id] = spot.speciesId
  if (!progress.key) return
  try {
    wx.setStorageSync(progress.key, progress.marks)
    progress.warning = ''
  } catch (_) { progress.warning = '云端已确认，本机进度暂未保存' }
}

function view(progress, spots) {
  const clues = spots.map((spot, index) => ({
    no: String(index + 1).padStart(2, '0'), hint: spot.hint || '询问馆员',
    hasTask: !!spot.speciesId && progress.marks[spot.id] === spot.speciesId && !!mission(spot.speciesId),
    done: !!spot.speciesId && progress.marks[spot.id] === spot.speciesId
  }))
  const found = clues.filter(clue => clue.done).length
  const next = clues.find(clue => !clue.done)
  return { clues, found, remaining: clues.length - found, next: next ? next.no : '', warning: progress.warning || '' }
}

module.exports = { owner, read, confirm, view }
