const { fetchContentDisplayFlags } = require('../../../utils/contentDisplayFlags')
const nature = require('../../../utils/natureTrails')
const { plateUri } = require('../calendar/plates/index')
const journal = require('../calendar/utils/journal')
const model = require('./model')
const PAGE = 12

Page({
  data: {
    loading: true, enabled: false, error: '', notice: '', tab: 'topics', focus: null,
    categories: model.categories, category: '全部', query: '', readOnly: false,
    tabs: [{ id: 'topics', label: '专题路线' }, { id: 'index', label: '物种索引' }, { id: 'growth', label: '阅读足迹' }]
  },
  onLoad(options) {
    wx.hideShareMenu()
    this._limit = PAGE
    this._start = options || {}
  },
  onUnload() { this._token = null },
  async onShow() {
    const token = this._token = {}
    this.setData({ enabled: false, loading: true, error: '' })
    try {
      const { flags } = await fetchContentDisplayFlags()
      if (token !== this._token) return
      if (flags.showNatureCalendar === false) {
        this.setData({ loading: false, error: '自然博物志暂未开放' })
        return
      }
      this.setData({ atlas: flags.showAtlas !== false,
        guide: flags.museumGuideOpen === true })
      const start = this._start
      this._start = null
      if (start) {
        const topic = nature.trails.find(t => t.id === start.topic)
        this.setData({ tab: this.data.tabs.some(t => t.id === start.tab) ? start.tab : 'topics' })
        if (model.findDay(start.day)) this._day = start.day
        else if (topic) this._day = this.startDay(topic)
      }
      this.refresh()
      this.setData({ enabled: true, loading: false })
    } catch (_) {
      if (token === this._token) this.setData({ loading: false, enabled: false, error: '暂时无法翻阅，请重试' })
    }
  },

  startDay(topic, marks = nature.current().marks) {
    return topic.days.find(day => !marks[day]) || topic.days[0]
  },
  refresh() {
    const { marks, warning } = nature.current()
    const patch = { warning, notice: '', interested: nature.interested(), stats: model.growth(marks), focus: null }
    if (!this._day && this.data.tab === 'topics') {
      const pick = nature.pick()
      const lead = patch.stats.chapters.find(t => t.id === pick.id)
      const first = this.startDay(lead, marks)
      patch.lead = { ...lead, label: pick.label, name: model.findDay(first).name }
      patch.plate = plateUri(first)
      patch.others = patch.stats.chapters.filter(t => t.id !== lead.id)
    }
    if (this._day) {
      const focus = model.detail(this._day, marks)
      const state = journal.state({ mmdd: this._day }, false)
      patch.focus = focus
      patch.plate = plateUri(this._day)
      patch.saved = state.bookmarked
      patch.notice = state.journalError
      patch.guideUrl = '/subpackages/feature/museum-guide/index?from=daily&q=' + encodeURIComponent('观察' + focus.name + '时，可以留意哪些形态特征？')
    }
    this.setData(patch)
    if (!this._day && this.data.tab === 'index') this.list()
  },
  list() {
    const { category, query, readOnly } = this.data
    const { marks } = nature.current()
    const rows = model.search(category, query, marks, readOnly)
    this.setData({ total: rows.length, rows: rows.slice(0, this._limit).map(row => model.line(row, marks)) })
  },
  filter(patch) {
    this._limit = PAGE
    this.setData(patch)
    this.list()
  },
  input(e) { this.filter({ query: e.detail.value.slice(0, 60) }) },
  category(e) {
    const category = e.currentTarget.dataset.category
    if (model.categories.includes(category)) this.filter({ category })
  },
  onlyRead() { this.filter({ readOnly: !this.data.readOnly }) },
  clear() { this.filter({ category: '全部', query: '', readOnly: false }) },
  more() { this._limit += PAGE; this.list() },
  history(e) {
    this._limit = PAGE
    this.setData({ category: '全部', query: '', readOnly: !!this.data.stats.count })
    this.select(e)
  },
  select(e) {
    const tab = e.currentTarget.dataset.tab
    if (!this.data.tabs.some(t => t.id === tab)) return
    this._day = ''
    this.setData({ tab })
    this.refresh()
    wx.pageScrollTo({ scrollTop: 0, duration: 0 })
  },
  topic(e) {
    const trail = nature.trails.find(t => t.id === e.currentTarget.dataset.id)
    if (trail) this.showDay(this.startDay(trail))
  },
  open(e) { this.showDay(e.currentTarget.dataset.day) },
  showDay(day) {
    if (!this.data.enabled || !model.findDay(day)) return
    this._day = day
    this.refresh()
    wx.pageScrollTo({ scrollTop: 0, duration: 0 })
  },
  mark() {
    if (!this.data.enabled || !this._day || this.data.warning) return
    try {
      nature.toggle(this._day)
      this.refresh()
    } catch (_) { this.setData({ notice: '阅读进度未保存，请稍后重试' }) }
  },
  bookmark() {
    if (!this.data.enabled || !this._day) return
    try {
      this.setData({ saved: journal.toggle(this._day), notice: '' })
    } catch (_) { this.setData({ notice: '收藏未保存，请稍后重试' }) }
  },
  personalize() {
    if (!this.data.enabled) return
    try {
      nature.setInterest(!this.data.interested)
      this.refresh()
    } catch (_) { this.setData({ notice: '偏好未保存，请稍后重试' }) }
  },
  noPicture() { this.setData({ plate: '' }) }
})
