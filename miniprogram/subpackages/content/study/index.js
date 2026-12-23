const { fetchContentDisplayFlags } = require('../../../utils/contentDisplayFlags')
const { plateUri } = require('../calendar/plates/index')
const { findDay, search } = require('../nature/model')
const study = require('./model')
const LIMIT = 8
const tabs = [{ id: 'pair', name: '对照研读' }, { id: 'notes', name: '手记整理' }, { id: 'year', name: '年度报告' }]

Page({
  data: {
    loading: true, ready: false, error: '', notice: '', tabs, tab: 'pair', slot: '', query: '',
    angle: study.angles[0], angles: study.angles, filters: study.filters, filter: '全部',
    feedback: '', detail: null, month: 0, group: '', quiz: null
  },
  onLoad(options = {}) {
    wx.hideShareMenu()
    this._limit = LIMIT
    this._pair = study.topics[0].days
    if (findDay(options.day)) this._pair = this.pairFor(options.day, options.other)
    if (tabs.some(t => t.id === options.tab)) this.setData({ tab: options.tab })
  },
  pairFor(day, other) {
    if (findDay(other) && other !== day) return [day, other]
    const task = study.topics.find(t => t.days.includes(day))
    if (task) return [day, task.days.find(d => d !== day)]
    const peer = search(findDay(day).category, '', {}, false).find(row => row.day !== day)
    return [day, peer ? peer.day : study.topics[0].days.find(d => d !== day)]
  },
  onUnload() { this._request = null; this._notes = [] },
  async onShow() {
    const request = this._request = {}
    this.setData({ ready: false, loading: true, error: '', guide: false, notice: '' })
    try {
      const { flags } = await fetchContentDisplayFlags()
      if (request !== this._request) return
      if (flags.showNatureCalendar === false) {
        this._notes = []
        this.setData({ loading: false, detail: null, notes: [], report: null, error: '博物研习室暂未开放' })
        return
      }
      this.refresh()
      this.setData({ guide: flags.museumGuideOpen === true, ready: true, loading: false })
    } catch (_) {
      if (request === this._request) this.setData({ loading: false, error: '研习室暂时无法打开' })
    }
  },
  refresh() {
    const { notes, report, ...state } = study.snapshot()
    this._notes = notes
    const { pages, ...summary } = report || {}
    this._pages = pages || []
    const group = report && report.groups.some(g => g.name === this.data.group) ? this.data.group : ''
    this.setData({ ...state, group, report: report ? summary : null, noteCount: notes.length, slot: '', query: '' })
    this.render()
  },
  render() {
    if (this.data.tab === 'notes') this.listNotes()
    else if (this.data.tab === 'year') this.listYear()
    else this.compare()
  },
  select(e) { this.switchTo(e.currentTarget.dataset.tab) },
  switchTo(tab) {
    if (!this.data.ready || !tabs.some(t => t.id === tab)) return
    this._limit = LIMIT
    this.setData({ tab, slot: '', query: '', notice: '', feedback: '', detail: null, notes: [] })
    this.render()
    wx.pageScrollTo({ scrollTop: 0, duration: 0 })
  },
  compare() {
    const cards = this._pair.map(day => ({ ...study.specimen(day), plate: plateUri(day) }))
    const quiz = this.data.tasks.find(t => this._pair.every(day => t.days.includes(day))) || null
    this.setData({ cards, quiz, question: study.question(this._pair, this.data.angle) })
  },
  change(e) {
    const slot = e.currentTarget.dataset.slot
    if (!['left', 'right', ''].includes(slot)) return
    this._limit = LIMIT
    this.setData({ slot, query: '', notice: '' })
    if (slot) this.matches()
    wx.pageScrollTo({ scrollTop: 0, duration: 0 })
  },
  input(e) {
    this._limit = LIMIT
    this.setData({ query: e.detail.value.slice(0, 60) })
    this.matches()
  },
  matches() {
    const keep = this._pair[this.data.slot === 'left' ? 1 : 0]
    const rows = search('全部', this.data.query, {}, false).filter(row => row.day !== keep)
    this.setData({ total: rows.length, matches: rows.slice(0, this._limit).map(({ day, name, category }) =>
      ({ day, name, category })) })
  },
  choose(e) {
    const day = e.currentTarget.dataset.day
    const i = this.data.slot === 'left' ? 0 : 1
    if (!this.data.slot || !findDay(day) || day === this._pair[1 - i]) return
    this._pair = this._pair.map((d, index) => i === index ? day : d)
    this.switchTo('pair')
  },
  topic(e) {
    const task = study.topics.find(t => t.id === e.currentTarget.dataset.id)
    if (!task) return
    this._pair = task.days
    this.switchTo('pair')
  },
  resume() {
    const next = this.data.tasks.find(t => !t.done)
    if (next) this._pair = next.days
    this.switchTo('pair')
  },
  studyNote(e) {
    const day = e.currentTarget.dataset.day
    if (!this._notes.some(r => r.day === day)) return
    this._pair = this.pairFor(day)
    this.switchTo('pair')
  },
  angle(e) {
    const angle = e.currentTarget.dataset.angle
    if (study.angles.includes(angle)) this.setData({ angle, question: study.question(this._pair, angle) })
  },
  ask() {
    if (!this.data.ready || !this.data.guide || this.data.slot || this.data.tab !== 'pair') return
    const text = study.question(this._pair, this.data.angle)
    if (!text) return
    wx.navigateTo({ url: '/subpackages/feature/museum-guide/index?from=notes&q=' + encodeURIComponent(text),
      fail: () => this.setData({ notice: '馆员暂时无法接待，请稍后再试' }) })
  },
  answer(e) {
    if (!this.data.ready || !this.data.quiz || this.data.slot || this.data.tab !== 'pair') return
    const result = study.answer(this.data.quiz.id, e.currentTarget.dataset.day)
    if (!result) return
    if (result.correct) this.refresh()
    this.setData({ feedback: result.message })
  },
  noPicture(e) {
    const day = e.currentTarget.dataset.day
    this.setData({ cards: this.data.cards.map(c => c.day === day ? { ...c, plate: '' } : c) })
  },
  filter(e) {
    const filter = e.currentTarget.dataset.filter
    if (!study.filters.includes(filter)) return
    this._limit = LIMIT
    this.setData({ filter, detail: null })
    this.listNotes()
  },
  listNotes() {
    const rows = this._notes.filter(n => this.data.filter === '全部' || n.tags.includes(this.data.filter))
    const visible = rows.slice(0, this._limit)
    const detail = this.data.detail && visible.find(r => r.day === this.data.detail.day)
    this.setData({ total: rows.length, detail: detail || null,
      notes: visible.map(({ day, name, date, tags }) => ({ day, name, date, tags: tags.join(' · ') })) })
  },
  expand(e) {
    const day = e.currentTarget.dataset.day
    const detail = this.data.detail && this.data.detail.day === day ? null : this._notes.find(n => n.day === day)
    this.setData({ detail: detail || null })
  },
  narrow(e) {
    const { month, group } = e.currentTarget.dataset
    if (!this.data.report) return
    this._limit = LIMIT
    this.setData({
      month: this.data.report.months.some(m => m.month === Number(month)) ? Number(month) : 0,
      group: this.data.report.groups.some(g => g.name === group) ? group : ''
    })
    this.listYear()
  },
  listYear() {
    const { month, group } = this.data
    const rows = this._pages.filter(p => (!month || p.month === month) && (!group || group === p.category))
    this.setData({ total: rows.length, pages: rows.slice(0, this._limit) })
  },
  questions() {
    this.setData({ filter: '有疑问' })
    this.switchTo('notes')
  },
  more() {
    this._limit += LIMIT
    if (this.data.slot) this.matches()
    else this.render()
  }
})
