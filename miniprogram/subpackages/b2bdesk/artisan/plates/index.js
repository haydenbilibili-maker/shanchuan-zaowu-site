/**
 * 标本师工作台 · 手绘图版（2026-12-25）：派给我的手绘，一件一张卡，只给当下该做的那一步。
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
  live: { tip: '到当天会出现在博物日历' }
}

Page({
  data: { ready: false, loading: false, failed: false, list: [], busyNo: '', progress: 0, toast: { show: false, title: '' } },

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
      const order = ['mount', 'paint', 'sketch', 'finished', 'plateReview', 'sketchReview', 'live']
      const rows = (list || []).map((r) => Object.assign({}, r, {
        day: dayText(r.mmdd),
        next: NEXT[r.status] || {},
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
      const q = ['no', 'mmdd', 'nameZh', 'artist', 'medium', 'sizeText', 'memo', 'source'].map((k) => `${k}=${encodeURIComponent(row[k] || '')}`).join('&')
      wx.navigateTo({ url: `/subpackages/b2bdesk/artisan/plates/edit/index?${q}` })
      return
    }
    if (row.status === 'sketch') this.sendPhoto(row, 'sketch', 'submitSketch', '草图已交，等核对')
    else if (row.status === 'mount' || row.status === 'finished') this.sendPhoto(row, 'work', 'submitWork', '成品照已收到')
  },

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
