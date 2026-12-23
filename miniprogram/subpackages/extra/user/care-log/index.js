// 列表以云端当前持有人为准。检查日期只记本机，不改变订单或证书状态。
const { account, today, read, status, update } = require('../../utils/careChecks')

const reminder = require('./reminder')

Page({
  data: { loading: true, rows: [], dueOnly: false, adding: '', calendarError: false, error: '', warning: '', pending: false },
  onLoad() { wx.hideShareMenu() },
  onHide() { this.clear() },
  onUnload() { this._disposed = true; this.clear() },
  clear() {
    this._request = null
    this._items = []
    this._owner = ''
  },
  async onShow() {
    const owner = account()
    const request = this._request = {}
    this._owner = owner
    this._items = []
    this.setData({ loading: !!owner, error: owner ? '' : '请先登录后查看养护记录', warning: '', rows: [], total: 0 })
    if (!owner) return
    try {
      const { result } = await wx.cloud.callFunction({ name: 'getCareSpecimens', data: { action: 'list', limit: 50 } })
      if (request !== this._request) return
      if (account() !== owner || !result || !result.success || !Array.isArray(result.data)) throw Error('unavailable')
      this._items = result.data.filter(item => item && item.key && item.orderId)
      this.renderList()
    } catch (_) {
      if (request === this._request) this.setData({ loading: false, error: '暂时无法读取藏品，请检查登录和网络' })
    }
  },

  renderList() {
    if (!this._owner || this._owner !== account()) return this.onShow()
    let history
    try { history = read(this._owner) } catch (_) {
      this.setData({ error: '无法读取本机记录，请检查存储后重试', loading: false, rows: [] })
      return
    }
    const date = today()
    let added = []
    let calendarError = false
    try { added = reminder.addedDates(this._owner) } catch (_) { calendarError = true }
    const rows = this._items.map((item, index) => {
      const current = status(history[item.key], date)
      return { index, title: item.title, category: item.categoryLabel, summary: item.careSummary,
        ...current, added: added.includes(current.next) }
    })
    rows.sort((a, b) => (a.next || '9999-12-31').localeCompare(b.next || '9999-12-31') || a.index - b.index)
    const pending = rows.filter(row => !row.done)
    const due = pending.filter(row => row.due)
    this.setData({ rows: this.data.dueOnly ? due : this.data.pending ? pending : rows,
      checked: rows.length - pending.length, calendarError, canAdd: typeof wx.addPhoneCalendar === 'function',
      total: rows.length, loading: false, date, tomorrow: today(1), due: due.length })
  },
  filter() {
    this.setData({ pending: !this.data.pending, dueOnly: false })
    this.renderList()
  },

  filterDue() {
    this.setData({ pending: false, dueOnly: !this.data.dueOnly })
    this.renderList()
  },

  dismiss() { this.setData({ warning: '' }) },

  addCalendar(e) {
    const index = Number(e.currentTarget.dataset.index)
    const owner = account()
    if (!owner || this._owner !== owner) return this.onShow()
    if (this.data.adding || !this.data.canAdd) return
    const row = this.data.rows.find(item => item.index === index)
    if (!row || !row.next || row.added || row.due || row.next <= today()) return this.renderList()
    const event = reminder.eventFor(row.next)
    if (!event) return this.renderList()
    try {
      const history = read(owner)
      const key = this._items[index].key
      if (status(history[key], today()).next !== row.next || reminder.addedDates(owner).includes(row.next)) {
        return this.renderList()
      }
    } catch (_) {
      this.setData({ warning: '本机记录暂时无法核对，请稍后重试' })
      return
    }
    this.setData({ adding: row.next, warning: '' })
    const finish = message => {
      if (this._disposed) return
      this.setData({ adding: '', warning: account() === owner ? message : '' })
      if (this._owner === owner && account() === owner) this.renderList()
    }
    try {
      wx.addPhoneCalendar({
        ...event,
        success: () => {
          try {
            reminder.remember(owner, row.next, today())
            finish('已添加到手机日历。同日藏品共用这条提醒。')
          } catch (_) { finish('系统日历已添加，本机标记未保存，请勿重复添加') }
        },
        fail: err => finish(/cancel/i.test(err.errMsg || '') ? '' : '未添加提醒，请检查日历权限。本机计划仍保留。')
      })
    } catch (_) { finish('设备暂不支持添加日历，请手动设置提醒') }
  },

  plan(e) {
    const item = this._items[e.currentTarget.dataset.index]
    if (!item || !this._owner || this._owner !== account()) return this.onShow()
    const value = e.currentTarget.dataset.clear ? '' : e.detail.value
    try {
      const old = this.data.rows.find(row => row.index === Number(e.currentTarget.dataset.index))
      update(this._owner, item.key, 'plan', value)
      this.setData({ warning: old && old.added && old.next !== value ? '本机计划已更新。原手机日历提醒请在系统日历中调整。' : '' })
      this.renderList()
    } catch (_) {
      this.setData({ warning: '计划未保存，请选择未来日期并检查本机存储' })
      this.renderList()
    }
  },

  check(e) {
    const item = this._items[e.currentTarget.dataset.index]
    if (!item || !this._owner || this._owner !== account()) return this.onShow()
    const date = today()
    if (this.data.date !== date) {
      this.renderList()
      this.setData({ warning: '日期已更新，请重新确认检查' })
      return
    }
    try {
      update(this._owner, item.key, 'check', date)
      this.setData({ warning: '' })
      this.renderList()
    } catch (_) {
      this.setData({ warning: '记录未保存，请检查本机存储后重试' })
    }
  },

  open(e) {
    const item = this._items[e.currentTarget.dataset.index]
    if (!item || !this._owner || this._owner !== account()) return this.onShow()
    const order = '&orderId=' + encodeURIComponent(item.orderId)
    const repair = e.currentTarget.dataset.repair
    const url = repair ?
      '/subpackages/extra/user/support/index?topic=specimen_care&intent=repair' + order +
        '&productId=' + encodeURIComponent(item.productId || '') + '&productName=' + encodeURIComponent(item.title || '') :
      e.currentTarget.dataset.support ?
      '/subpackages/extra/user/support/index?topic=specimen_care' + order :
      '/subpackages/feature/care/guide/index?from=my' + order +
        '&category=' + encodeURIComponent(item.category || 'GENERAL') +
        '&productId=' + encodeURIComponent(item.productId || '')
    wx.navigateTo({ url, fail: () => this.setData({ warning: '暂时打不开，请稍后再试' }) })
  }
})
