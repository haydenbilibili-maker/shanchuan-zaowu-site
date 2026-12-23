const { fetchContentDisplayFlags } = require('../../../utils/contentDisplayFlags')
const { account, today } = require('../utils/careChecks')
const nature = require('../../../utils/natureTrails')
const { growth } = require('../nature/model')
const { plateUri } = require('../calendar/plates/index')
const model = require('./model')

const paths = {
  atlas: '/subpackages/feature/collection/index',
  identify: '/subpackages/feature/identify/index',
  journal: '/subpackages/content/calendar/journal/index',
  stamps: '/subpackages/content/calendar/stamps/index',
  care: '/subpackages/extra/user/care-log/index',
  certificates: '/subpackages/extra/user/certificates/index',
  store: '/subpackages/business/store/index'
}
const LIMIT = 10
const initial = () => ({
  ready: false, failed: false, notice: '', signed: false, calendar: false, atlas: false,
  identify: false, guide: false, store: false, state: {}, atlasStats: null, care: null,
  recent: [], count: 0, year: null, issue: null, compare: [], cover: '', localError: false
})

async function query(name, data) {
  const { result } = await wx.cloud.callFunction({ name, data })
  if (!result || !result.success || !result.data) throw Error('unavailable')
  return result.data
}

Page({
  data: { ...initial(), tab: 'home', filter: 'all', month: 0 },

  onLoad(options) {
    wx.hideShareMenu()
    if (options && options.tab === 'year') this.setData({ tab: 'year' })
  },
  onHide() { this.release() },
  onUnload() { this.release() },
  release() {
    this._token = null
    this._book = null
    this._timeline = []
    this._selected = []
    this._owner = ''
  },
  async onShow() {
    this.release()
    const token = this._token = {}
    this.setData(initial())
    let flags
    try {
      flags = (await fetchContentDisplayFlags()).flags
      if (!flags) throw Error('no flags')
    } catch (_) {
      if (this._token === token) this.setData({ failed: true })
      return
    }
    if (this._token !== token) return
    const owner = this._owner = account()
    const date = today()
    const atlas = flags.showAtlas !== false
    const calendar = flags.showNatureCalendar !== false
    const identify = flags.showAiIdentify === true
    const preview = date < '2027-01-01'
    const state = {}
    if (owner) {
      if (atlas) state.atlas = 'loading'
      if (identify) state.identify = 'loading'
      if (calendar && !preview) state.stamps = 'loading'
      state.care = 'loading'
    }
    this.setData({ ready: true, signed: !!owner, calendar, atlas, identify, preview, state,
      store: flags.showStore !== false, guide: flags.museumGuideOpen === true,
      tab: calendar ? this.data.tab : 'home', filter: 'all' })
    this._logs = []
    this._identifications = []
    if (calendar) {
      const { marks, warning } = nature.current()
      const { count, earned } = growth(marks)
      this.setData({ reading: warning || ('读过 ' + count + ' 页 · 达成 ' + earned + ' 项') })
      this.buildYear({}, date)
    }
    if (!owner) return

    const run = async (key, name, data, apply) => {
      try {
        const payload = await query(name, data)
        if (token !== this._token) return
        if (owner !== account()) return this.onShow()
        apply(payload)
        state[key] = 'ok'
      } catch (_) {
        if (token !== this._token) return
        if (owner !== account()) return this.onShow()
        state[key] = 'error'
      }
      this.setData({ state: { ...state }, failed: Object.keys(state).some(k => state[k] === 'error') })
    }
    const tasks = []
    if (atlas) tasks.push(run('atlas', 'manageAtlas', { action: 'logs', limit: 30 }, data => {
      if (!data.stats || !Array.isArray(data.logs) || !Number.isFinite(data.stats.unlocked) ||
        !Number.isFinite(data.stats.total)) throw Error('invalid atlas')
      this._logs = data.logs
      this.setData({ atlasStats: { unlocked: data.stats.unlocked, total: data.stats.total } })
      this.refreshTimeline()
    }))
    if (identify) tasks.push(run('identify', 'identifySpecimen', { action: 'list_recent', limit: 10 }, data => {
      if (!Array.isArray(data)) throw Error('invalid records')
      this._identifications = data
      this.refreshTimeline()
    }))
    if (state.stamps) tasks.push(run('stamps', 'manageAtlas', { action: 'calendarStamps' }, data => {
      if (data.skipped || !data.days || typeof data.days !== 'object' || Array.isArray(data.days)) throw Error('no stamps')
      this.buildYear(data.days, date)
    }))
    tasks.push(run('care', 'getCareSpecimens', { action: 'list', limit: 50 }, data => {
      if (!Array.isArray(data)) throw Error('invalid holdings')
      this.setData({ care: model.careSummary(owner, data) })
    }))
    await Promise.all(tasks)
  },

  buildYear(stamps, date) {
    try {
      const book = this._book = model.yearbook(stamps, date)
      const { pages, saved, notes, bars, stamps: count } = book
      this.setData({ year: { pages, notes, saved, bars, stamps: count }, localError: false })
      this.issue(this.data.month || model.chooseMonth(book, date))
    } catch (_) {
      this._book = null
      this.setData({ localError: true, year: null, issue: null })
    }
  },
  issue(month) {
    if (!this._book || !this._book.months[month - 1]) return
    const issue = model.monthView(this._book, month)
    const cover = issue.focus ? plateUri(issue.focus.mmdd) : ''
    issue.focus = issue.focus || null
    this.setData({ month, issue, cover })
    this.markSelections()
  },
  pickMonth(e) { this.issue(Number(e.currentTarget.dataset.month)) },
  noPicture() { this.setData({ cover: '' }) },
  selectYear() { this.setData({ tab: 'year', notice: '' }) },
  selectHome() { this.setData({ tab: 'home', notice: '' }) },

  refreshTimeline(limit = LIMIT) {
    const filter = this.data.filter
    const rows = model.timeline(this._logs, this._identifications)
      .filter(row => filter === 'all' || row.source === filter)
    this._timeline = rows
    this.setData({ count: rows.length, recent: rows.slice(0, limit).map(({ key, title, type, date }) =>
      ({ key, title, type, date })) })
  },
  filter(e) {
    this.setData({ filter: e.currentTarget.dataset.filter })
    this.refreshTimeline()
  },
  more() { this.refreshTimeline(this.data.recent.length + LIMIT) },
  openRecent(e) {
    if (!this._owner || this._owner !== account()) return this.onShow()
    const row = this._timeline.find(item => item.key === e.currentTarget.dataset.key)
    if (!row) return
    const url = row.source === 'identify' ? '/subpackages/feature/identify/result/index?record_id=' :
      '/subpackages/feature/collection/detail/index?id='
    this.go(url + encodeURIComponent(row.id))
  },

  markSelections() {
    const rows = this.data.issue.rows.map(r => ({ ...r, chosen: this._selected.some(s => s.date === r.date) }))
    this.setData({ issue: { ...this.data.issue, rows }, compare: this._selected.map(s => s.name) })
  },
  toggleChoice(e) {
    if (!this.data.calendar || !this.data.issue) return
    const row = this.data.issue.rows.find(r => r.date === e.currentTarget.dataset.date)
    if (!row) return
    if (row.chosen) this._selected = this._selected.filter(s => s.date !== row.date)
    else if (this._selected.length < 2) this._selected.push({ date: row.date, name: row.name })
    else return this.setData({ notice: '已选两种，请先取消一项或清空选择' })
    this.setData({ notice: '' })
    this.markSelections()
  },
  resetChoice() {
    this._selected = []
    this.setData({ notice: '' })
    this.markSelections()
  },
  studyPair() {
    if (!this.data.calendar || this._selected.length !== 2) return
    const keys = this._selected.map(r => r.date.slice(5).replace('-', ''))
    this.go('/subpackages/content/study/index?day=' + keys[0] + '&other=' + keys[1])
  },
  ask() {
    if (!this.data.guide || this._selected.length !== 2) return
    const names = this._selected.map(row => row.name)
    const question = '请比较' + names.join('和') + '的形态与生活环境，各给一个适合自然观察的辨识要点。'
    this.go('/subpackages/feature/museum-guide/index?from=notes&q=' + encodeURIComponent(question))
  },

  openDay(e) {
    if (this.data.calendar) this.go('/subpackages/content/calendar/index/index?date=' + e.currentTarget.dataset.date)
  },
  open(e) {
    const target = e.currentTarget.dataset.target
    if (!paths[target]) return
    if (['atlas', 'store', 'identify'].includes(target) && !this.data[target]) return
    if (['journal', 'stamps'].includes(target) && !this.data.calendar) return
    if (['care', 'certificates'].includes(target) && (!this._owner || this._owner !== account())) return this.onShow()
    const pages = getCurrentPages()
    const prev = pages[pages.length - 2]
    if (prev && '/' + prev.route === paths[target]) return wx.navigateBack()
    this.go(paths[target] + (target === 'stamps' ? '?month=' + this.data.month : ''))
  },
  resetNotice() { this.setData({ notice: '' }) },
  go(url) {
    wx.navigateTo({ url, fail: () => this.setData({ notice: '页面暂时打不开，请稍后再试' }) })
  }
})
