const { fetchContentDisplayFlags } = require('../../../../utils/contentDisplayFlags')
const { dayView } = require('../utils/calendarData')
const { plateUri } = require('../plates/index')
const journal = require('../utils/journal')
const PAGE_SIZE = 12

Page({
  data: { ready: false, error: '', warning: '', mode: 'all', keyword: '', rows: [], pick: null },

  onLoad() { wx.hideShareMenu() },
  onUnload() { this._request++ },

  async onShow() {
    const request = this._request = (this._request || 0) + 1
    this.setData({ error: '', warning: '', ready: false, guideOpen: false })
    try {
      const { flags } = await fetchContentDisplayFlags()
      if (this._request !== request) return
      if (flags.showNatureCalendar === false) {
        this.setData({ error: '博物日历暂未开放' })
        return
      }
      this._entries = journal.entries()
      this._dates = journal.recommendations(this._entries)
      this._pos = Math.max(0, this._dates.indexOf(this.data.pick && this.data.pick.date))
      this.setData({
        ready: true, guideOpen: flags.museumGuideOpen === true,
        saved: this._entries.filter(row => row.saved).length,
        notes: this._entries.filter(row => row.note).length,
        total: this._entries.length, canChange: this._dates.length > 1
      })
      this.refreshList(Math.max(this.data.rows.length, PAGE_SIZE))
      this.renderPick()
    } catch (_) {
      if (this._request === request) this.setData({ error: '暂时无法读取手记，请检查网络与本机存储后重试' })
    }
  },

  renderPick() {
    const date = this._dates[this._pos]
    if (!date) return this.setData({ pick: null })
    const d = dayView(date)
    const seed = this._entries[0]
    const source = seed && seed.category === d.category ? seed.name : ''
    this.setData({
      pick: { date, source, name: d.nameZh, category: d.category, no: d.no,
        latin: d.nameLatin, plate: plateUri(d.mmdd), detail: d.observe || d.habit },
      question: source ? source + '和' + d.nameZh + '有哪些能用肉眼观察到的区别？' :
        '观察' + d.nameZh + '时，哪些特征最值得留意？'
    })
  },

  noPlate() { this.setData({ 'pick.plate': '' }) },
  changePick() {
    this._pos = (this._pos + 1) % this._dates.length
    this.renderPick()
  },

  refreshList(limit = PAGE_SIZE) {
    const matches = journal.filter(this._entries, this.data.mode, this.data.keyword)
    this.setData({ rows: matches.slice(0, limit), count: matches.length })
  },
  more() { this.refreshList(this.data.rows.length + PAGE_SIZE) },
  search(e) {
    this.setData({ keyword: e.detail.value })
    this.refreshList()
  },
  selectMode(e) {
    this.setData({ mode: e.currentTarget.dataset.mode })
    this.refreshList()
  },
  reset() {
    this.setData({ mode: 'all', keyword: '' })
    this.refreshList()
  },

  openYear() {
    const pages = getCurrentPages()
    const prev = pages[pages.length - 2]
    if (prev && prev.route === 'subpackages/content/archive/index') {
      wx.navigateBack({ success: () => prev.selectYear() })
      return
    }
    wx.navigateTo({ url: '/subpackages/content/archive/index?tab=year',
      fail: () => this.setData({ warning: '年鉴暂时打不开，请重试' }) })
  },

  openDate(e) {
    const date = e.currentTarget.dataset.date
    journal.record('calendar_action', date, 'journal_read')
    const pages = getCurrentPages()
    const prev = pages[pages.length - 2]
    const fail = () => this.setData({ warning: '日签暂时打不开，请再试一次' })
    if (prev && prev.selectFromJournal) {
      wx.navigateBack({ success: () => prev.selectFromJournal(date), fail })
    } else {
      wx.navigateTo({ url: '/subpackages/content/calendar/index/index?date=' + date, fail })
    }
  },

  ask() {
    if (!this.data.ready || !this.data.guideOpen || !this.data.pick) return
    journal.record('calendar_action', this.data.pick.date, 'question_draft')
    wx.navigateTo({
      url: '/subpackages/feature/museum-guide/index?from=notes&q=' + encodeURIComponent(this.data.question),
      fail: () => this.setData({ warning: '博物君暂时不在，请稍后再试' })
    })
  }
})
