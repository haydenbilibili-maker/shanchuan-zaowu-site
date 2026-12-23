const { fieldBook } = require('./model')
const { plateUri } = require('../calendar/plates/index')
const { renderCalendarCard } = require('../calendar/utils/calendarCard')
const { fetchContentDisplayFlags } = require('../../../utils/contentDisplayFlags')

Page({
  data: { ready: false, error: '', notice: '', menu: [], season: null, active: null,
    summary: null, cover: null, plate: '', drawing: false, poster: '' },
  onLoad() { wx.hideShareMenu() },
  onUnload() { this._token = null },

  async onShow() {
    const token = this._token = {}
    this.setData({ ready: false, error: '', notice: '', drawing: false })
    try {
      const { flags } = await fetchContentDisplayFlags()
      if (this._token !== token) return
      if (flags.showNatureCalendar === false) {
        this.setData({ error: '博物日历暂未开放', poster: '' })
        return
      }
      const book = this._book = fieldBook()
      const menu = book.tracks.map(({ name, title, index, complete }) => ({ name, title, index, complete }))
      const last = this.data.cover
      const pos = book.covers.findIndex(c => last && c.mmdd === last.mmdd)
      this._coverIndex = Math.max(pos, 0)
      const cover = book.covers[this._coverIndex] || null
      const same = JSON.stringify(this.data.summary) === JSON.stringify(book.summary) && pos >= 0
      this.setData({ ready: true, menu, summary: book.summary, cover, poster: same ? this.data.poster : '' })
      this.select(this.data.season ? this.data.season.index : book.active, this._term || book.currentTerm)
    } catch (_) {
      if (this._token === token) this.setData({ error: '暂时无法整理观察，请检查网络和本机存储', poster: '' })
    }
  },

  select(index, term) {
    const season = this._book.tracks[index]
    const active = season.tasks.find(t => t.term === term) || season.tasks.find(t => !t.done) || season.tasks[0]
    this._term = active.term
    this.setData({ season, active, plate: plateUri(active.mmdd), notice: '' })
  },
  chooseSeason(e) { this.select(e.currentTarget.dataset.index) },
  chooseTerm(e) { this.select(this.data.season.index, e.currentTarget.dataset.term) },
  noPlate() { this.setData({ plate: '' }) },
  openDay() {
    if (!this.data.ready) return
    wx.navigateTo({ url: '/subpackages/content/calendar/index/index?date=' + this.data.active.date,
      fail: () => this.setData({ notice: '日签暂时打不开，请稍后重试' }) })
  },
  changeCover() {
    if (this.data.drawing || !this.data.cover) return
    this._coverIndex = (this._coverIndex + 1) % this._book.covers.length
    this.setData({ cover: this._book.covers[this._coverIndex], poster: '', notice: '' })
  },
  async draw() {
    if (this.data.drawing || !this.data.cover || !this.data.ready) return
    const token = this._token
    this.setData({ drawing: true, notice: '' })
    const { total, classes, progress, preview } = this.data.summary
    const path = await renderCalendarCard('#yearCanvas', this, this.data.cover, 'year',
      { total, classes, progress, preview })
    if (token !== this._token) return
    this.setData({ poster: path, drawing: false, notice: path ? '' : '卡片没有画出来，请再试一次' })
  },
  preview() {
    const path = this.data.poster
    if (path) wx.previewImage({ urls: [path], current: path,
      fail: () => this.setData({ poster: '', notice: '图片已失效，请重新生成' }) })
  },
  share() {
    const path = this.data.poster
    if (!path) return
    if (!wx.showShareImageMenu) return this.preview()
    wx.showShareImageMenu({ path, fail: err => {
      if (!/cancel/i.test(err.errMsg || '')) this.preview()
    } })
  },
  posterError() { this.setData({ poster: '', notice: '图片已失效，请重新生成' }) }
})
