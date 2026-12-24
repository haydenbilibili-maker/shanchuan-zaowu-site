/**
 * 超管 · 手绘图版审核（2026-12-25）：派单、核对草图、终审、关联商品、排进日历。
 * 页面放在 b2bdesk 分包（manager 分包已接近体积上限），入口在超管工作台「标本师」。
 * 门禁：磁贴仅超管可见 → 本页 guardStaffPage('super_admin') → 云函数逐动作再判；执笔人不能审自己的画由服务端拦。
 */
const { guardStaffPage } = require('../../../utils/staffAuth')
const { call, dayText } = require('../../../utils/plateApi')

const TABS = [
  { key: 'todo', label: '待处理', has: ['sketchReview', 'plateReview', 'finished'] },
  { key: 'doing', label: '进行中', has: ['sketch', 'paint', 'mount'] },
  { key: 'live', label: '已上线', has: ['live'] }
]
const WAIT = { sketch: '等标本师交草图', paint: '等标本师拍手绘', mount: '等标本师装裱、拍成品' }
const kb = (n) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.round((n || 0) / 1024)} KB`)

Page({
  data: {
    ready: false, loading: false, failed: false, tabs: TABS, tab: 'todo', counts: {}, all: [], list: [], busy: false,
    reason: { open: false, kind: '', no: '', title: '', text: '' },
    assign: { open: false, date: '2027-02-04', day: '', species: null, sourceChecked: false, artists: [], artistIndex: -1, brief: '' },
    link: { open: false, no: '', keyword: '', products: [], searched: false },
    toast: { show: false, title: '' }
  },

  async onLoad() {
    const role = await guardStaffPage('super_admin')
    if (!role) return
    this.setData({ ready: true })
    this.refresh()
  },

  onPullDownRefresh() {
    this.refresh().finally(() => wx.stopPullDownRefresh())
  },

  async refresh() {
    this._imgHinted = false
    this.setData({ loading: !this.data.all.length, failed: false })
    try {
      const { list } = await call('list')
      const all = (list || []).map((r) => Object.assign({}, r, {
        day: dayText(r.mmdd),
        wait: WAIT[r.status] || '',
        originalText: r.original ? `${r.from === 'scan' ? '扫描件' : '手机拍摄'} · ${r.original.width} × ${r.original.height} · ${kb(r.original.bytes)}` : ''
      }))
      this.setData({ all, loading: false })
      this.pick(this.data.tab)
    } catch (e) {
      this.setData({ loading: false, failed: !this.data.all.length })
      if (this.data.all.length) this.toast(e.message)
    }
  },

  pick(tab) {
    const all = this.data.all
    const counts = {}
    TABS.forEach((t) => { counts[t.key] = all.filter((r) => t.has.indexOf(r.status) !== -1).length })
    const has = TABS.find((t) => t.key === tab).has
    const list = all.filter((r) => has.indexOf(r.status) !== -1).sort((a, b) => (a.mmdd < b.mmdd ? -1 : 1))
    this.setData({ tab, counts, list })
  },

  onTab(e) {
    this.pick(e.currentTarget.dataset.key)
  },

  onPreview(e) {
    const { url, no } = e.currentTarget.dataset
    const row = this.data.all.find((r) => r.no === no)
    if (!url || !row) return
    const urls = ['original', 'plate', 'work', 'sketch'].map((k) => row[k] && row[k].url).filter(Boolean)
    wx.previewImage({ urls, current: url })
  },

  /** 临时链接过期会加载失败：提示下拉刷新换新链接，同一轮只提示一次 */
  onImgError() {
    if (this._imgHinted) return
    this._imgHinted = true
    this.toast('有图片没加载出来，下拉刷新一下')
  },

  async run(action, data, done) {
    if (this.data.busy) return false
    this.setData({ busy: true })
    try {
      await call(action, data)
      this.toast(done)
      await this.refresh()
      return true
    } catch (e) {
      this.toast(e.message)
      return false
    } finally {
      this.setData({ busy: false })
    }
  },

  onPass(e) {
    const { no, kind } = e.currentTarget.dataset
    if (kind === 'sketchReview') this.run('reviewSketch', { no, pass: true }, '草图通过，可以上色了')
    else this.run('reviewPlate', { no, pass: true }, '终审通过，可以装裱了')
  },

  onPublish(e) {
    this.run('publish', { no: e.currentTarget.dataset.no }, '已排进日历，到当天显示')
  },

  onUnpublish(e) {
    this.run('unpublish', { no: e.currentTarget.dataset.no }, '已从日历下线，改回线描')
  },

  // ———— 退回 / 作废：都要写原因 ————

  onAskReason(e) {
    const { no, kind } = e.currentTarget.dataset
    const title = { sketchReview: '退回草图', plateReview: '退回手绘', discard: '作废这件' }[kind]
    this.setData({ reason: { open: true, kind, no, title, text: '' } })
  },

  onReasonInput(e) {
    this.data.reason.text = e.detail.value
  },

  async onReasonOk() {
    const r = this.data.reason
    if (String(r.text).trim().length < 2) return this.toast('请写明原因')
    const action = { sketchReview: 'reviewSketch', plateReview: 'reviewPlate', discard: 'discard' }[r.kind]
    const ok = await this.run(action, { no: r.no, pass: false, reason: r.text }, r.kind === 'discard' ? '已作废' : '已退回给标本师')
    if (ok) this.setData({ 'reason.open': false })
  },

  onReasonClose() {
    this.setData({ 'reason.open': false })
  },

  // ———— 派单 ————

  async onAssignOpen() {
    this.setData({ 'assign.open': true })
    this.loadDay()
    if (this.data.assign.artists.length) return
    try {
      const { artists } = await call('options')
      this.setData({ 'assign.artists': (artists || []).map((a) => Object.assign({}, a, { label: a.bound ? a.name : `${a.name}（未绑定账号）` })) })
    } catch (e) {
      this.toast(e.message)
    }
  },

  onAssignClose() {
    this.setData({ 'assign.open': false })
  },

  onDate(e) {
    this.setData({ 'assign.date': e.detail.value, 'assign.sourceChecked': false })
    this.loadDay()
  },

  async loadDay() {
    const date = this.data.assign.date
    const mmdd = date.slice(5, 7) + date.slice(8, 10)
    this.setData({ 'assign.day': dayText(mmdd), 'assign.species': null })
    try {
      const { species } = await call('dayInfo', { mmdd })
      if (this.data.assign.date === date) this.setData({ 'assign.species': species })
    } catch (e) {
      this.toast(e.message)
    }
  },

  onArtist(e) {
    this.setData({ 'assign.artistIndex': Number(e.detail.value) })
  },

  onBrief(e) {
    this.data.assign.brief = e.detail.value
  },

  onSource() {
    this.setData({ 'assign.sourceChecked': !this.data.assign.sourceChecked })
  },

  async onAssignOk() {
    const a = this.data.assign
    const artist = a.artists[a.artistIndex]
    if (!a.species) return this.toast('请选日历上的一天')
    if (!artist) return this.toast('请选标本师')
    if (a.species.guarded && !a.sourceChecked) return this.toast('请先核对标本来源')
    const ok = await this.run('assign', {
      mmdd: a.species.mmdd, framerId: artist.id, brief: a.brief, sourceChecked: a.sourceChecked
    }, `已派给${artist.name}`)
    if (ok) {
      this.setData({ 'assign.open': false, 'assign.brief': '', 'assign.sourceChecked': false })
      this.pick('doing')
    }
  },

  // ———— 关联商品 ————

  onLinkOpen(e) {
    this.setData({ link: { open: true, no: e.currentTarget.dataset.no, keyword: e.currentTarget.dataset.name || '', products: [], searched: false } })
    this.onLinkSearch()
  },

  onLinkInput(e) {
    this.setData({ 'link.keyword': e.detail.value })
  },

  async onLinkSearch() {
    try {
      const { products } = await call('searchProducts', { keyword: this.data.link.keyword })
      this.setData({ 'link.products': products || [], 'link.searched': true })
    } catch (e) {
      this.toast(e.message)
    }
  },

  async onLinkPick(e) {
    const ok = await this.run('linkProduct', { no: this.data.link.no, productId: e.currentTarget.dataset.id || '' }, e.currentTarget.dataset.id ? '已关联商品' : '已取消关联')
    if (ok) this.setData({ 'link.open': false })
  },

  onLinkClose() {
    this.setData({ 'link.open': false })
  },

  toast(title) {
    this.setData({ toast: { show: true, title } })
  },

  onToastClose() {
    this.setData({ 'toast.show': false })
  },

  noop() {}
})
