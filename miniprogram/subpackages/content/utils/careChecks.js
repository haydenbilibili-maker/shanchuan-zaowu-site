// 检查记录和单次计划共用同一份本机数据。账号和藏品由持有人列表确定。
const { isLocalLoggedOut } = require('../../../utils/userSession')

function account() {
  return isLocalLoggedOut() ? '' : (getApp().globalData || {}).openid || ''
}

function today(offset = 0) {
  return new Date(Date.now() + 28800000 + offset * 86400000).toISOString().slice(0, 10)
}

function read(owner) {
  if (!owner || owner !== account()) throw Error('session changed')
  const value = wx.getStorageSync('care_checks_v1_' + owner)
  if (value === '' || value == null) return {}
  if (typeof value !== 'object' || Array.isArray(value)) throw Error('invalid care log')
  return value
}

function status(record, date) {
  const last = record && record.last || ''
  const next = record && record.next > last ? record.next : ''
  return { last, next, due: !!next && next <= date, done: last === date }
}

function update(owner, key, action, value) {
  const history = read(owner)
  const record = { ...history[key] }
  const date = today()
  if (action === 'plan') {
    if (value && (!/^\d{4}-\d\d-\d\d$/.test(value) || value <= date ||
      new Date(value + 'T00:00:00Z').toISOString().slice(0, 10) !== value)) throw Error('invalid date')
    record.next = value
  } else if (action === 'check') {
    if (value !== date) throw Error('date changed')
    if (record.last === date) {
      record.last = record.previous || ''
      delete record.previous
    } else {
      record.previous = record.last || ''
      record.last = date
    }
  } else throw Error('unknown action')
  if (record.last || record.next) history[key] = record
  else delete history[key]
  wx.setStorageSync('care_checks_v1_' + owner, history)
}

module.exports = { account, read, update, status, today }
