/**
 * 标本师工作台 · 手绘图版（2026-12-25）：派给我的、我自己上传的手绘，一件一张卡，只给当下该做的那一步。
 * 原作会出售：终审通过、出现「可以装裱」之后才装标本。
 */
const { guardArtisanWorkspace } = require('../../utils/staffAuth')
const { call, uploadRaw, pickPhoto, dayText } = require('../../utils/plateApi')

const NEXT = {
  sketch: { tip: '先画铅笔草图，随手拍一张交上来核对', btn: '拍草图' },
  sketchReview: { tip: '草图核对中，通过后再上色' },
  paint: { tip: '上色、签名、干透后再拍；先别装标本', btn: '拍手绘并处理' },
  plateReview: { tip: '终审中，先别装标本' },
  mount: { tip: '可以装裱了。装好拍一张正面成品照', btn: '拍成品照' },
  finished: { tip: '已收齐，等排进日历', btn: '重拍成品照', quiet: true },
  live: { tip: '到当天会出现在博物日历' },
  library: { tip: '已收进手绘图库', btn: '补一张成品照', quiet: true }
}
/** 自己上传的没有草图这一步，拍的时候的提醒也不一样 */
const NEXT_SELF = {
  paint: { tip: '画干透、签好名再拍；先别装标本', btn: '拍手绘并处理' }
}
const EMPTY_NEW = { open: false, nameZh: '', nameLatin: '', species: [], hit: null, asked: false, busy: false }

const editUrl = (row) => `/subpackages/b2bdesk/artisan/plates/edit/index?self=${row.self ? 1 : ''}&` +
  ['no', 'mmdd', 'nameZh', 'artist', 'medium', 'sizeText', 'memo', 'source'].map((k) => `${k}=${encodeURIComponent(row[k] || '')}`).join('&')

Page({
  data: { ready: false, loading: false, failed: false, list: [], busyNo: '', progress: 0, fresh: EMPTY_NEW, drop: { open: false, no: '', name: '', busy: false }, toast: { show: false, title: '' } },

  async onLoad() {
    const role = await guardArtisanWorkspace()
    if (!role) return
    this.setData({ ready: true })
    this.refresh()
  },

  onShow() {
    if (this.data.ready) this.refresh()
  },

  onPullDownRefresh() {
    this.refresh().finally(() => wx.stopPullDownRefresh())
  },

  async refresh() {
    if (this._loading) return
    this._loading = true
    this.setData({ loading: !this.data.list.length, failed: false })
    try {
      const { list } = await call('mine')
      const order = ['mount', 'paint', 'sketch', 'finished', 'plateReview', 'sketchReview', 'library', 'live']
      const rows = (list || []).map((r) => Object.assign({}, r, {
        day: dayText(r.mmdd),
        next: (r.self && NEXT_SELF[r.status]) || NEXT[r.status] || {},
        thumb: (r.plate && r.plate.url) || (r.sketch && r.sketch.url) || ''
      }))
      rows.sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status) || (a.mmdd < b.mmdd ? -1 : 1))
      this.setData({ list: rows, loading: false })
    } catch (e) {
      this.setData({ loading: false, failed: !this.data.list.length })
      if (this.data.list.length) this.toast(e.message)
    } finally {
      this._loading = false
    }
  },

  onAct(e) {
    const row = this.data.list[Number(e.currentTarget.dataset.i)]
    if (!row || this.data.busyNo) return
    if (row.status === 'paint') {
      wx.navigateTo({ url: editUrl(row) })
      return
    }
    if (row.status === 'sketch') this.sendPhoto(row, 'sketch', 'submitSketch', '草图已交，等核对')
    else if (row.status === 'mount' || row.status === 'finished' || row.status === 'library') this.sendPhoto(row, 'work', 'submitWork', '成品照已收到')
  },

  goLibrary() {
    wx.navigateTo({ url: '/subpackages/b2bdesk/artisan/plates/library/index' })
  },

  // ———— 自主上传 ————

  onNewOpen() {
    this.setData({ fresh: Object.assign({}, EMPTY_NEW, { open: true }) })
  },

  onNewClose() {
    if (this.data.fresh.busy) return
    clearTimeout(this._t)
    this.setData({ 'fresh.open': false })
  },

  onNewInput(e) {
    const k = e.currentTarget.dataset.k
    this.setData({ [`fresh.${k}`]: e.detail.value, 'fresh.hit': null, 'fresh.asked': false })
    clearTimeout(this._t)
    this._t = setTimeout(() => this.lookUp(), 300)
  },

  /** 边打字边和日历对；晚回来的旧结果不要 */
  async lookUp() {
    const ask = String(this.data.fresh.nameZh || '').trim()
    const latin = String(this.data.fresh.nameLatin || '').trim()
    if (!ask) return this.setData({ 'fresh.species': [] })
    const seq = (this._seq = (this._seq || 0) + 1)
    try {
      const { species, exact } = await call('match', { keyword: ask, nameLatin: latin })
      if (seq !== this._seq || !this.data.fresh.open) return
      const named = (s) => Object.assign({}, s, { day: dayText(s.mmdd) })
      this.setData({ 'fresh.species': (species || []).map(named), 'fresh.hit': exact ? named(exact) : null, 'fresh.asked': true })
    } catch (e) { /* 对不上不耽误上传，交上去服务端还会再对一次 */ }
  },

  onNewPick(e) {
    const s = this.data.fresh.species[Number(e.currentTarget.dataset.i)]
    if (s) this.setData({ 'fresh.nameZh': s.nameZh, 'fresh.nameLatin': s.nameLatin, 'fresh.hit': s })
  },

  async onNewOk() {
    const f = this.data.fresh
    if (f.busy) return
    if (!String(f.nameZh).trim()) return this.toast('请填画的是什么')
    clearTimeout(this._t)
    this.setData({ 'fresh.busy': true })
    try {
      const row = await call('createSelf', { nameZh: f.nameZh, nameLatin: f.nameLatin })
      this.setData({ fresh: EMPTY_NEW })
      wx.navigateTo({ url: editUrl(Object.assign({ self: true }, row)) })
    } catch (e) {
      this.setData({ 'fresh.busy': false })
      this.toast(e.message)
    }
  },

  onDropAsk(e) {
    const { no, name } = e.currentTarget.dataset
    this.setData({ drop: { open: true, no, name, busy: false } })
  },

  onDropClose() {
    this.setData({ 'drop.open': false })
  },

  async onDropOk() {
    if (this.data.drop.busy) return
    this.setData({ 'drop.busy': true })
    try {
      await call('withdraw', { no: this.data.drop.no })
      this.setData({ 'drop.open': false })
      this.toast('已撤掉')
      await this.refresh()
    } catch (e) {
      this.setData({ 'drop.busy': false })
      this.toast(e.message)
    }
  },

  noop() {},

  async sendPhoto(row, kind, action, done) {
    const f = await pickPhoto()
    if (!f) return
    this.setData({ busyNo: row.no, progress: 0 })
    try {
      const fileID = await uploadRaw(row.no, kind, f.path, (p) => this.setData({ progress: p }))
      await call(action, { no: row.no, fileID })
      this.toast(done)
      await this.refresh()
    } catch (e) {
      this.toast(e.message)
    } finally {
      this.setData({ busyNo: '' })
    }
  },

  onPreview(e) {
    const url = e.currentTarget.dataset.url
    if (url) wx.previewImage({ urls: [url], current: url })
  },

  onThumbError(e) {
    this.setData({ [`list[${Number(e.currentTarget.dataset.i)}].thumb`]: '' })
  },

  toast(title) {
    this.setData({ toast: { show: true, title } })
  },

  onToastClose() {
    this.setData({ 'toast.show': false })
  }
})
