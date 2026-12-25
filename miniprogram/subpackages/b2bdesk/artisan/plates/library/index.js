/**
 * 标本师工作台 · 手绘图库（2026-12-25）：终审通过的全部手绘（派单的 + 标本师自己上传的）。
 * 只看不改；不带原图与参考来源（服务端就不给）。排期、下线在超管的审核页。
 */
const { guardArtisanWorkspace } = require('../../../utils/staffAuth')
const { call, dayText } = require('../../../utils/plateApi')

const KINDS = [
  { key: 'all', label: '全部' },
  { key: 'live', label: '已上日历' },
  { key: 'free', label: '还没上' }
]

Page({
  data: { ready: false, loading: false, failed: false, paging: false, more: false, asked: false, kinds: KINDS, kind: 'all', keyword: '', list: [], toast: { show: false, title: '' } },

  async onLoad() {
    const role = await guardArtisanWorkspace()
    if (!role) return
    this.setData({ ready: true })
    this.refresh()
  },

  onUnload() {
    clearTimeout(this._t)
  },

  onPullDownRefresh() {
    this.refresh().finally(() => wx.stopPullDownRefresh())
  },

  onReachBottom() {
    if (this.data.more && !this.data.paging && !this.data.loading) this.load(this.data.list.length)
  },

  refresh() {
    this.setData({ loading: !this.data.list.length, failed: false })
    return this.load(0)
  },

  /** 换筛选、改名字后，晚回来的旧结果不要 */
  async load(skip) {
    const seq = (this._seq = (this._seq || 0) + 1)
    const keyword = String(this.data.keyword || '').trim()
    if (skip) this.setData({ paging: true })
    try {
      const { list, more } = await call('library', { kind: this.data.kind, keyword, skip })
      if (seq !== this._seq) return
      const rows = (list || []).map((r) => Object.assign({}, r, { day: dayText(r.mmdd) }))
      const old = skip ? this.data.list : []
      this.setData({ list: old.concat(rows.filter((r) => !old.some((x) => x.no === r.no))), more: !!more, loading: false, paging: false, failed: false, asked: !!keyword })
    } catch (e) {
      if (seq !== this._seq) return
      this.setData({ loading: false, paging: false, failed: !this.data.list.length })
      if (this.data.list.length) this.toast(e.message)
    }
  },

  onKind(e) {
    const kind = e.currentTarget.dataset.key
    if (kind === this.data.kind) return
    this.setData({ kind, list: [] })
    this.refresh()
  },

  onKeyword(e) {
    this.data.keyword = e.detail.value
    clearTimeout(this._t)
    this._t = setTimeout(() => this.onSearch(), 400)
  },

  onSearch() {
    clearTimeout(this._t)
    this.setData({ list: [] })
    this.refresh()
  },

  onOpen(e) {
    const r = this.data.list[Number(e.currentTarget.dataset.i)]
    const urls = r ? ['plate', 'work'].map((k) => r[k] && r[k].url).filter(Boolean) : []
    if (urls.length) wx.previewImage({ urls, current: urls[0] })
  },

  onImgError(e) {
    this.setData({ [`list[${Number(e.currentTarget.dataset.i)}].bad`]: true })
  },

  toast(title) {
    this.setData({ toast: { show: true, title } })
  },

  onToastClose() {
    this.setData({ 'toast.show': false })
  }
})
