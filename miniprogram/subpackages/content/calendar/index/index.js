/**
 * 山海造物 · 2027 博物日历（2026-12-06）
 *
 * 一天一张宣纸日签：日期、农历、节气与七十二候、一种动植物与一段短文。参考故宫日历的「一日一物」。
 * 联动：
 *   ① 图鉴：真实的「今天」（北京时间）打开当天日签，若当天物种在山海图鉴里，就点亮那一页（偶遇采集）。
 *      日期只由云函数判定，翻到别的日子不会点亮。
 *   ② 礼赠：「送出这一天」转发给朋友，对方打开是同一天的日签，页顶一行「有人把这一天送给你」——不带分享人信息。
 *   ③ 藏品：日签下方列出名字相同的在售藏品（manageAtlas.calendarRelated，只读）。
 * 入口：?date=YYYY-MM-DD 打开指定日；&from=gift 为礼赠打开；不带参数打开今天（2027 年前为 1 月 1 日预览）。
 */
const { todayCst, clampDate, indexOfDate, dateOfIndex, dayView, monthGrid, YEAR } = require('../utils/calendarData')
const { renderCalendarCard } = require('../utils/calendarCard')
const { shareImagePayload, BRAND_FALLBACK_IMAGE } = require('../../../../utils/brandShareCard')

const SWIPE_MIN = 60

Page({
  data: {
    day: null,
    view: 'day',
    grid: null,
    isToday: false,
    preview: false,
    gift: false,
    atlasNote: '',
    atlasLit: false,
    related: [],
    relatedLoading: false,
    notice: '',
    needAlbumAuth: false,
    saving: false
  },

  onLoad(query) {
    const today = todayCst()
    this._today = today
    const date = clampDate((query && query.date) || today)
    this.setData({
      gift: !!(query && query.from === 'gift'),
      preview: today < `${YEAR}-01-01`
    })
    this.showDate(date)
    this.collectToday()
  },

  showDate(date) {
    const day = dayView(date)
    const isToday = day.date === this._today
    this.setData({
      day,
      isToday,
      grid: this.data.view === 'month' ? monthGrid(day.month) : this.data.grid,
      atlasNote: this.atlasNoteFor(day, isToday),
      related: [],
      notice: ''
    })
    this._shareImageUrl = ''
    this.loadRelated(day)
    this.prepareShareImage(day)
    wx.setNavigationBarTitle({ title: `博物日历 · ${day.month}月${day.day}日` })
  },

  atlasNoteFor(day, isToday) {
    if (!day.atlasId) return ''
    if (isToday && this.data.atlasLit) return `今天的日签，已收进山海图鉴第 ${day.atlasId} 页`
    if (isToday) return `这一种在山海图鉴第 ${day.atlasId} 页`
    return `这一种在山海图鉴第 ${day.atlasId} 页 · 在当天打开日签可以点亮`
  },

  /** 真实的今天 → 让云函数判定并点亮；同一天只调一次 */
  collectToday() {
    const today = this._today
    if (!today || today.slice(0, 4) !== String(YEAR)) return
    const key = `calendar_lit_${today}`
    try {
      if (wx.getStorageSync(key)) {
        this.setData({ atlasLit: true, atlasNote: this.atlasNoteFor(this.data.day, this.data.isToday) })
        return
      }
    } catch (e) { /* 存储不可用则照常请求 */ }
    wx.cloud
      .callFunction({ name: 'manageAtlas', data: { action: 'collectCalendarDay' } })
      .then((res) => {
        const r = (res && res.result) || {}
        if (!r.matched) return
        try { wx.setStorageSync(key, 1) } catch (e) { /* ignore */ }
        this.setData({
          atlasLit: true,
          notice: r.first ? r.msg || '今天的日签，翻开了图鉴新的一页。' : ''
        })
        this.setData({ atlasNote: this.atlasNoteFor(this.data.day, this.data.isToday) })
      })
      .catch((e) => console.warn('[calendar] collect failed', e && e.errMsg))
  },

  loadRelated(day) {
    const seq = (this._relatedSeq = (this._relatedSeq || 0) + 1)
    this.setData({ relatedLoading: true })
    wx.cloud
      .callFunction({
        name: 'manageAtlas',
        data: { action: 'calendarRelated', names: [day.nameZh, day.nameLatin], speciesId: day.atlasId || day.speciesId }
      })
      .then((res) => {
        if (seq !== this._relatedSeq) return
        const list = (res && res.result && res.result.data && res.result.data.products) || []
        this.setData({ related: list.slice(0, 3), relatedLoading: false })
      })
      .catch(() => {
        if (seq === this._relatedSeq) this.setData({ related: [], relatedLoading: false })
      })
  },

  prepareShareImage(day) {
    const seq = (this._shareSeq = (this._shareSeq || 0) + 1)
    setTimeout(() => {
      if (seq !== this._shareSeq) return
      renderCalendarCard('#calendarCanvas', this, day, 'share').then((p) => {
        if (seq === this._shareSeq) this._shareImageUrl = p
      })
    }, 300)
  },

  step(delta) {
    const i = indexOfDate(this.data.day.date) + delta
    if (i < 0 || i > 364) return
    this.showDate(dateOfIndex(i))
  },

  onPrev() {
    this.step(-1)
  },

  onNext() {
    this.step(1)
  },

  onToday() {
    this.showDate(clampDate(this._today))
  },

  onTouchStart(e) {
    const t = e.touches && e.touches[0]
    this._touchX = t ? t.clientX : null
    this._touchY = t ? t.clientY : null
  },

  onTouchEnd(e) {
    const t = e.changedTouches && e.changedTouches[0]
    if (!t || this._touchX === null || this._touchX === undefined) return
    const dx = t.clientX - this._touchX
    const dy = t.clientY - this._touchY
    this._touchX = null
    if (Math.abs(dx) < SWIPE_MIN || Math.abs(dx) < Math.abs(dy) * 1.5) return
    this.step(dx < 0 ? 1 : -1)
  },

  onToggleView() {
    const view = this.data.view === 'day' ? 'month' : 'day'
    this.setData({ view, grid: view === 'month' ? monthGrid(this.data.day.month) : this.data.grid })
  },

  onMonthStep(e) {
    const delta = Number(e.currentTarget.dataset.delta) || 0
    const m = Math.max(1, Math.min(12, this.data.grid.month + delta))
    this.setData({ grid: monthGrid(m) })
  },

  onPickDay(e) {
    const date = e.currentTarget.dataset.date
    if (!date) return
    this.setData({ view: 'day' })
    this.showDate(date)
  },

  onOpenAtlas() {
    const id = this.data.day && this.data.day.atlasId
    if (!id) return
    wx.navigateTo({ url: `/subpackages/feature/collection/detail/index?id=${id}` })
  },

  onRelImgError(e) {
    const i = Number(e.currentTarget.dataset.index)
    if (!Number.isFinite(i) || !this.data.related[i]) return
    this.setData({ [`related[${i}].image`]: '' })
  },

  onOpenProduct(e) {
    const id = e.currentTarget.dataset.id
    if (!id) return
    wx.navigateTo({ url: `/subpackages/feature/detail/index?id=${id}` })
  },

  onSavePoster() {
    if (this.data.saving) return
    this.setData({ saving: true, notice: '', needAlbumAuth: false })
    renderCalendarCard('#posterCanvas', this, this.data.day, 'poster').then((path) => {
      if (!path) {
        this.setData({ saving: false, notice: '日签没有画出来，稍后再试一次。' })
        return
      }
      wx.saveImageToPhotosAlbum({
        filePath: path,
        success: () => this.setData({ saving: false, notice: '日签已存进相册。' }),
        fail: (err) => {
          const denied = !!(err && err.errMsg && /auth|deny/.test(err.errMsg))
          this.setData({
            saving: false,
            needAlbumAuth: denied,
            notice: denied ? '需要相册权限才能保存日签。' : '没有保存成功，可以长按预览图保存。'
          })
          if (!denied) wx.previewImage({ urls: [path], current: path })
        }
      })
    })
  },

  onOpenSetting() {
    this.setData({ needAlbumAuth: false })
    wx.openSetting({})
  },

  onShareAppMessage() {
    const d = this.data.day
    return shareImagePayload(this, {
      title: `${d.month}月${d.day}日 · ${d.term} · ${d.nameZh}｜送你一天的山海`,
      path: `/subpackages/content/calendar/index/index?date=${d.date}&from=gift`
    }, () => renderCalendarCard('#calendarCanvas', this, d, 'share'))
  },

  onShareTimeline() {
    const d = this.data.day
    return {
      title: `山海造物 · 博物日历 ${d.month}月${d.day}日 · ${d.nameZh}`,
      query: `date=${d.date}`,
      imageUrl: this._shareImageUrl || BRAND_FALLBACK_IMAGE
    }
  }
})
