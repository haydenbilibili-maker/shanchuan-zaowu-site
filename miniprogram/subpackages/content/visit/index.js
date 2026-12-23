const { fetchContentDisplayFlags } = require('../../../utils/contentDisplayFlags')
const progress = require('./progress')
const { mission } = require('../nature/model')
const { findStore } = require('../../../utils/storeHelper')
const { trackBehavior } = require('../../../utils/trackBehavior')
const { DAYS, dateOfIndex } = require('../calendar/utils/calendarData')

// 只解析印记和本小程序图鉴路径，不跟随二维码里的链接。
function spotId(scan) {
  let value = String(scan.path || scan.result || '').trim()
  const path = value.match(/^\/?subpackages\/feature\/collection\/index\?(?:spot|scene)=([^&]+)$/)
  if (path) {
    try { value = decodeURIComponent(path[1]) } catch (_) { return '' }
    value = value.replace(/^spot=/, '')
  }
  const match = value.match(/^(?:atlas[:/_-]?|a[_-]?)?(s[1-9]\d*)$/i)
  return match ? match[1].toLowerCase() : ''
}

Page({
  data: { loading: true, error: '', message: '', clues: [], busy: false, result: null },

  onLoad(options) {
    wx.hideShareMenu()
    const pages = getCurrentPages()
    const prev = pages[pages.length - 2]
    const active = prev && prev.route === 'subpackages/business/store/index' && prev.data.store
    const store = active && active.storeId === options.storeId ? active : findStore(options.storeId)
    if (store && store.storeId === options.storeId) this._store = store
    this.loadClues()
  },
  onShow() {
    if (this._spots && this._owner !== progress.owner()) this.restoreTrail()
  },
  restoreTrail() {
    this._owner = progress.owner()
    this._trail = progress.read(this._owner, this._store.storeId)
    this.setData({ ...progress.view(this._trail, this._spots), result: null, message: '', busy: false, onlyMissing: false })
  },
  toggleMissing() { this.setData({ onlyMissing: !this.data.onlyMissing }) },
  onUnload() { this._disposed = true },

  async loadClues() {
    if (!this._store) {
      this.setData({ loading: false, error: '请从当前门店重新进入' })
      return
    }
    this.setData({ loading: true, error: '', storeName: this._store.name })
    try {
      const { flags } = await fetchContentDisplayFlags()
      if (this._disposed) return
      if (!flags.showStore || flags.showAtlas === false) {
        this.setData({ loading: false, error: '本店暂未开放图鉴采集' })
        return
      }
      const { result } = await wx.cloud.callFunction({ name: 'manageAtlas', data: { action: 'spotsMeta' } })
      if (this._disposed) return
      if (!result || !result.success || !result.data || !Array.isArray(result.data.spots)) throw Error('no clues')
      this._spots = result.data.spots.filter(s => s.storeId === this._store.storeId)
      this.restoreTrail()
      this.setData({
        loading: false, booking: flags.showBookingEntry !== false, calendar: flags.showNatureCalendar !== false
      })
    } catch (_) {
      if (!this._disposed) this.setData({ loading: false, error: '线索还没取到，请检查网络后重试' })
    }
  },

  scan() {
    if (this.data.busy || !this._spots || !this._spots.length) return
    if (this._owner !== progress.owner()) this.restoreTrail()
    const trail = this._trail
    this.setData({ busy: true, message: '' })
    wx.scanCode({
      onlyFromCamera: true, scanType: ['qrCode'],
      success: scan => this.collect(scan, trail),
      fail: err => {
        if (!this._disposed && this._trail === trail) this.setData({ busy: false, message: /cancel/i.test(err.errMsg || '') ?
          '' : '未能扫码，请检查相机权限后再试' })
      }
    })
  },

  async collect(scan, trail) {
    if (this._disposed || trail !== this._trail) return
    if (this._owner !== progress.owner()) return this.restoreTrail()
    const id = spotId(scan)
    const spot = id && this._spots.find(s => s.id === id)
    if (!spot) {
      this.setData({ busy: false, message: '没有认出本店的印记，请核对门店与展柜码' })
      return
    }
    try {
      const { result } = await wx.cloud.callFunction({ name: 'manageAtlas',
        data: { action: 'collect', method: 'discover', code: 'ATLAS:' + id } })
      if (this._disposed || trail !== this._trail) return
      if (this._owner !== progress.owner()) return this.restoreTrail()
      const species = result && result.species
      if (!result || !result.success || !(result.first || result.already) || !species ||
        !species.id || species.id !== spot.speciesId) throw Error('not confirmed')
      const index = DAYS.findIndex(day => day.a === species.id)
      progress.confirm(trail, spot)
      const patch = progress.view(trail, this._spots)
      this.setData({ ...patch, onlyMissing: !!patch.remaining && this.data.onlyMissing, busy: false, result: {
        id: species.id, name: species.nameZh, first: !!result.first,
        task: this.data.calendar ? mission(species.id) : null,
        date: index >= 0 && this.data.calendar ? dateOfIndex(index) : ''
      } })
      try {
        trackBehavior('atlas_collect', 'atlas', species.id, { method: 'discover', first: !!result.first })
      } catch (_) { /* 埋点不改变采集结果 */ }
    } catch (_) {
      if (!this._disposed && this._trail === trail) this.setData({ busy: false, message: '还未确认采集结果，请联网后重新扫码' })
    }
  },

  revisit(e) {
    if (!this.data.calendar || this.data.busy || !this._spots) return
    if (this._owner !== progress.owner()) return this.restoreTrail()
    const index = this.data.clues.findIndex(row => row.done && row.no === e.currentTarget.dataset.no)
    if (index < 0) return
    const id = this._spots[index].speciesId
    const task = mission(id)
    if (!task) return
    const day = DAYS.find(row => row.d === task.day)
    this.setData({ message: '', result: { id, task, recalled: true, name: day ? day.n : task.title } })
    wx.pageScrollTo({ selector: '.paper', duration: 180 })
  },

  backToStore() {
    const pages = getCurrentPages()
    const prev = pages[pages.length - 2]
    if (prev && prev.route === 'subpackages/business/store/index') wx.navigateBack()
    else wx.redirectTo({ url: '/subpackages/business/store/index?storeId=' + encodeURIComponent(this._store.storeId) })
  }
})
