/**
 * 山海造物 · 2027 博物日历（2026-12-06；2026-12-07 博物日历 2.0）
 *
 * 一天一张宣纸日签：日期、农历、节气与七十二候、一种动植物、一幅刻版线描与一段短文。参考故宫日历的「一日一物」。
 * 2.0 新增：
 *   · 刻版线描：365 天一天一幅（plates/，与山海图鉴同一笔法），分享卡 / 海报同一份图。
 *   · 戳印系统：当天打开日签盖「日戳」（服务端判日期，进集章册）；交节日钤「节气印」；节日与自然纪念日发「纪念邮票」。
 *   · 内容深度：古名与典籍、物候与观察、标本笔记。
 *   · 馆藏关联：同种 → 同类（关联词）找在售藏品并照实标注；交节日有「节气礼盒」礼赠位（走既有礼赠编排页）；月历有「当月藏品」。
 * 联动：
 *   ① 图鉴：真实的「今天」（北京时间）打开当天日签，若当天物种在山海图鉴里，就点亮那一页（偶遇采集）。日期只由云函数判定。
 *   ② 礼赠：「送出这一天」转发给朋友，对方打开是同一天的日签，页顶一行「有人把这一天送给你」——不带分享人信息。
 * 质感轮（2026-12-07 晚）：
 *   · 撕页手感：翻日时旧页像撕页历一样掀走（方向随前后），轻触感；盖下日戳重触感
 *   · 纸本厚度：日签下面叠着还没撕的页，越往年底越薄（剩余天数分 0–3 层）；顶边一排撕线孔
 *   · 节气 · 三候：这一节气的三候与日期、今天走到第几天、离下一个节气还有几天
 *   · 天象（2026-12-07 夜）：北京日出日落、昼长、当天月相（utils/sky，纯计算）；月历按节气着季节色带、标朔望、报本月昼长变化
 *   · 今日一题（2026-12-07 夜）：用这一天自己的数据出一道三选一（utils/dayQuiz），答过记在本机，不走 AI
 *   · 我的观察：每天一条私人物候笔记（≤ 120 字），只存本机；月历格上一枚 ✎
 *   · 问博物君：两句与当天物种相关的问题，点了带着问题打开博物君（只填进输入框，不自动发；闭馆时不出）
 * 入口：?date=YYYY-MM-DD 打开指定日；&from=gift 为礼赠打开；不带参数打开今天（2027 年前为 1 月 1 日预览）。
 */
const { todayCst, clampDate, indexOfDate, dateOfIndex, dayView, monthGrid, termInfo, asksFor, YEAR } = require('../utils/calendarData')
const { renderCalendarCard } = require('../utils/calendarCard')
const { postmarkView, termSealView, festStampView } = require('../utils/stamps')
const { plateUri } = require('../plates/index')
const { MONTH_PICKS, TERM_GIFTS } = require('../data/almanacConfig')
const { readStamps, mergeStamps, streaks, newBadges } = require('../utils/stampBook')
const { sunTimes, moonPhase, moonSvg } = require('../utils/sky')
const journal = require('../utils/journal')
const { quizFor } = require('../utils/dayQuiz')

/** 今日一题与我的观察：只存本机（观察是私人笔记，不上云、不进分享图） */
const QUIZ_KEY = 'calendar_quiz_2027'
const NOTE_KEY = 'calendar_notes_2027'
const NOTE_MAX = 120
function readMap(key) {
  try { return wx.getStorageSync(key) || {} } catch (e) { return {} }
}
function writeMap(key, map) {
  try { wx.setStorageSync(key, map) } catch (e) { /* 存不下就只在本次显示 */ }
}
const { shareImagePayload, BRAND_FALLBACK_IMAGE } = require('../../../../utils/brandShareCard')

/** 触感：light 翻页 / heavy 盖戳；不支持的机型静默 */
function buzz(type) {
  try { wx.vibrateShort({ type, fail: () => {} }) } catch (e) { /* ignore */ }
}

const SWIPE_MIN = 60

Page({
  data: {
    day: null,
    plate: '',
    postmark: null,
    stamped: false,
    stampFresh: false,
    termSeal: null,
    fest: null,
    view: 'day',
    grid: null,
    monthPick: null,
    monthPicks: [],
    monthPicksLoading: false,
    isToday: false,
    preview: false,
    gift: false,
    atlasNote: '',
    atlasLit: false,
    related: [],
    relatedLoading: false,
    termGift: null,
    notice: '',
    newBadge: '',
    sheet: { open: false, path: '', saved: false, busy: false, err: '' },
    flip: '',
    sky: null,
    quiz: null,
    note: '',
    noteEditing: false,
    noteDraft: '',
    noteMax: NOTE_MAX,
    pad: 0,
    term: null,
    asks: [],
    guideOpen: false,
    needAlbumAuth: false,
    saving: false,
    atlasOpen: true,
    syncError: '',
    stampCount: 0
  },

  onLoad(query) {
    const today = todayCst()
    this._followToday = !(query && query.date)
    this._today = today
    this._drafts = {}
    this._stamps = readStamps()
    const date = clampDate((query && query.date) || today)
    this.setData({
      gift: !!(query && query.from === 'gift'),
      preview: today < `${YEAR}-01-01`,
      stampCount: Object.keys(this._stamps).length
    })
    // 2026-12-07：内容开关新增「博物日历」——关掉后深链也不可达（入口已隐藏）
    this.guardOpen().then((ok) => {
      if (!ok || this._disposed) return
      this.showDate(this._followToday ? clampDate(this._today) : date, this._followToday)
      if (!this._hidden) this.refreshToday()
    })
  },

  /** 开关关闭时直接回首页（不弹原生框；首页日签也已隐藏，不会形成循环） */
  async guardOpen() {
    try {
      const { fetchContentDisplayFlags } = require('../../../../utils/contentDisplayFlags')
      const { flags } = await fetchContentDisplayFlags()
      this.setData({ atlasOpen: flags.showAtlas !== false, guideOpen: !!(flags && flags.museumGuideOpen === true) })
      if (flags && flags.showNatureCalendar === false) {
        wx.switchTab({
          url: '/pages/index/index',
          fail: () => wx.navigateBack({ fail: () => {} })
        })
        return false
      }
    } catch (e) { /* 开关读不到：按开（与 C 端缺字段口径一致） */ }
    return true
  },

  onShow() {
    this._hidden = false
    if (this.data.day) this.refreshToday()
  },

  onHide() {
    this._hidden = true
    clearTimeout(this._midnight)
  },

  refreshToday() {
    clearTimeout(this._midnight)
    const today = todayCst()
    const switched = today !== this._today
    this._today = today
    this._stamps = { ...this._stamps, ...readStamps() }
    this.setData({ stampCount: Object.keys(this._stamps).length })
    if (switched) {
      this.setData({ preview: today < YEAR + '-01-01', atlasLit: false, newBadge: '', syncError: '' })
      this.showDate(this._followToday ? clampDate(today) : this.data.day.date, this._followToday)
    } else {
      const day = this.data.day
      const stamped = !!this._stamps[day.mmdd]
      if (stamped !== this.data.stamped) {
        this.setData({ stamped, postmark: stamped ? postmarkView(day, 200) : null })
        this._shareImageUrl = ''
        this.prepareShareImage(day)
      }
    }
    // 下一次北京时间零点。后台恢复直接重算，避免依赖暂停期间的计时器。
    const ms = 86400000 - (Date.now() + 28800000) % 86400000
    this._midnight = setTimeout(() => this.refreshToday(), ms + 100)
    this.collectToday()
  },

  showDate(date, followToday = false) {
    this._followToday = followToday
    if (this.data.day && this.data.noteEditing) this._drafts[this.data.day.mmdd] = this.data.noteDraft
    const day = dayView(date)
    const left = 364 - day.index
    const isToday = day.date === this._today
    const stamped = !!this._stamps[day.mmdd]
    const plate = plateUri(day.mmdd)
    const sun = sunTimes(YEAR, day.month, day.day)
    const moon = moonPhase(day.lunar)
    if (!this.data.day || this.data.day.date !== day.date) {
      journal.record('calendar_day_view', day.date, followToday ? 'today' : 'date')
    }
    this.setData({
      ...journal.state(day, !followToday && !this.data.gift),
      sky: { rise: sun.rise, set: sun.set, len: sun.lenText, moon: moon ? moon.name : '', moonImg: moon ? moonSvg(moon, '#FFFCF2', 'rgba(90,68,38,0.42)') : '' },
      term: termInfo(date),
      quiz: this.quizView(day),
      noteError: '',
      note: readMap(NOTE_KEY)[day.mmdd] || '',
      noteEditing: Object.prototype.hasOwnProperty.call(this._drafts, day.mmdd),
      noteDraft: this._drafts[day.mmdd] || '',
      pad: left > 240 ? 3 : left > 120 ? 2 : left > 0 ? 1 : 0,
      asks: asksFor(day),
      day,
      plate,
      isToday,
      stamped,
      stampFresh: false,
      postmark: stamped ? postmarkView(day, 200) : null,
      termSeal: day.jieqi ? termSealView(day.jieqi, true) : null,
      fest: festStampView(day, plate),
      termGift: day.jieqi && TERM_GIFTS[day.jieqi] ? Object.assign({ term: day.jieqi }, TERM_GIFTS[day.jieqi], { product: null }) : null,
      grid: this.data.view === 'month' ? monthGrid(day.month, readMap(NOTE_KEY)) : this.data.grid,
      atlasNote: this.atlasNoteFor(day, isToday),
      related: [],
      notice: ''
    })
    this._shareImageUrl = ''
    this.loadRelated(day)
    if (day.jieqi) this.loadTermGift(day)
    this.prepareShareImage(day)
    wx.setNavigationBarTitle({ title: `博物日历 · ${day.month}月${day.day}日` })
  },

  atlasNoteFor(day, isToday) {
    if (!day.atlasId) return ''
    if (isToday && this.data.atlasLit) return `今天的日签，已收进山海图鉴第 ${day.atlasId} 页`
    if (isToday) return `这一种在山海图鉴第 ${day.atlasId} 页`
    return `这一种在山海图鉴第 ${day.atlasId} 页 · 在当天打开日签可以点亮`
  },

  /** 日戳和图鉴可以独立成功。只信服务端日期，失败时允许同日重试。 */
  collectToday() {
    const today = this._today
    if (!today || today.slice(0, 4) !== String(YEAR) || this._collecting === today) return
    const mmdd = today.slice(5, 7) + today.slice(8, 10)
    const needsAtlas = !!dayView(today).atlasId
    const key = 'calendar_lit_' + today
    let lit = this._litDate === today
    try { lit = lit || !!wx.getStorageSync(key) } catch (e) { /* 无缓存仍可同步 */ }
    if (lit) this.setData({ atlasLit: true })
    this.setData({ atlasNote: this.atlasNoteFor(this.data.day, this.data.isToday) })
    if (this._stamps[mmdd] && (!needsAtlas || lit)) {
      this.setData({ syncError: '' })
      return
    }
    this._collecting = today
    this.setData({ syncError: '' })
    return wx.cloud
      .callFunction({ name: 'manageAtlas', data: { action: 'collectCalendarDay' } })
      .then((res) => {
        if (this._disposed || this._today !== today) return
        const r = (res && res.result) || {}
        journal.record('calendar_stamp_result', today, r.mmdd !== mmdd ? 'mismatch' :
          r.stamp && r.stamp.stamped ? (r.stamp.first ? 'first' : 'confirmed') : 'pending')
        if (r.mmdd !== mmdd) {
          this.setData({ syncError: '当天记录尚未确认' })
          return
        }
        const stamp = r.stamp || {}
        if (stamp.stamped) {
          if (stamp.first) buzz('heavy')
          const at = Date.now()
          const before = { ...this._stamps, ...readStamps() }
          this._stamps = mergeStamps({ ...before, [mmdd]: at })
          // 集章册 2.0：盖完报连续天数；新得的里程碑章单独一句
          const run = streaks(this._stamps, today).current
          const got = stamp.first ? newBadges(before, this._stamps, today) : []
          const firstMsg = `今天的日戳已盖进集章册（第 ${stamp.count || 1} 枚${run > 1 ? ` · 连续 ${run} 天` : ''}）。`
          const badgeMsg = got.length ? ` 新得一枚章「${got.map((b) => b.name).join('」「')}」：${got[0].rule}。` : ''
          const d = this.data.day
          const onToday = d && d.mmdd === (r.mmdd || mmdd)
          this.setData({
            stampCount: Object.keys(this._stamps).length,
            stamped: onToday ? true : this.data.stamped,
            stampFresh: onToday && !!stamp.first,
            postmark: onToday ? postmarkView(d, 200) : this.data.postmark,
            notice: stamp.first ? firstMsg + badgeMsg : this.data.notice,
            newBadge: got.length ? got[0].name : ''
          })
          if (onToday) {
            this._shareImageUrl = ''
            this.prepareShareImage(d)
          }
        }
        const missingStamp = !this._stamps[mmdd]
        const missingAtlas = needsAtlas && !r.matched && !lit
        this.setData({ syncError: missingStamp ? '今天的日戳还没同步' : missingAtlas ? '图鉴还没同步' : '' })
        if (!r.matched) return
        this._litDate = today
        try { wx.setStorageSync(key, 1) } catch (e) { /* ignore */ }
        this.setData({
          atlasLit: true,
          notice: r.first ? r.msg || '今天的日签，翻开了图鉴新的一页。' : this.data.notice
        })
        this.setData({ atlasNote: this.atlasNoteFor(this.data.day, this.data.isToday) })
      })
      .catch(() => {
        if (!this._disposed && this._today === today) {
          journal.record('calendar_stamp_result', today, 'unconfirmed')
          this.setData({ syncError: '当天记录尚未确认' })
        }
      })
      .finally(() => { if (this._collecting === today) this._collecting = '' })
  },

  /** 馆藏里的它：先同种，再同类（关联词）；每件照实标注 */
  loadRelated(day) {
    const seq = (this._relatedSeq = (this._relatedSeq || 0) + 1)
    this.setData({ relatedLoading: true })
    wx.cloud
      .callFunction({
        name: 'manageAtlas',
        data: { action: 'calendarRelated', names: [day.nameZh, day.nameLatin], kin: day.kin, speciesId: day.atlasId || day.speciesId, limit: 3 }
      })
      .then((res) => {
        if (seq !== this._relatedSeq) return
        const list = ((res && res.result && res.result.data && res.result.data.products) || []).slice(0, 3).map(labelMatch)
        this.setData({ related: list, relatedLoading: false })
      })
      .catch(() => {
        if (seq === this._relatedSeq) this.setData({ related: [], relatedLoading: false })
      })
  },

  /** 节气礼盒：用节气关联词找一件在售藏品；找不到就只留文案与「去礼赠」入口 */
  loadTermGift(day) {
    const g = TERM_GIFTS[day.jieqi]
    if (!g) return
    const seq = (this._giftSeq = (this._giftSeq || 0) + 1)
    wx.cloud
      .callFunction({ name: 'manageAtlas', data: { action: 'calendarRelated', kin: g.keys, limit: 1 } })
      .then((res) => {
        if (seq !== this._giftSeq || !this.data.termGift) return
        const p = ((res && res.result && res.result.data && res.result.data.products) || [])[0] || null
        this.setData({ 'termGift.product': p })
      })
      .catch(() => {})
  },

  loadMonthPicks(month) {
    const pick = MONTH_PICKS[month - 1]
    if (!pick) return
    const seq = (this._monthSeq = (this._monthSeq || 0) + 1)
    this.setData({ monthPick: pick, monthPicks: [], monthPicksLoading: true })
    wx.cloud
      .callFunction({ name: 'manageAtlas', data: { action: 'calendarRelated', kin: pick.keys, limit: 4 } })
      .then((res) => {
        if (seq !== this._monthSeq) return
        const list = ((res && res.result && res.result.data && res.result.data.products) || []).slice(0, 4)
        this.setData({ monthPicks: list, monthPicksLoading: false })
      })
      .catch(() => {
        if (seq === this._monthSeq) this.setData({ monthPicks: [], monthPicksLoading: false })
      })
  },

  prepareShareImage(day) {
    const seq = (this._shareSeq = (this._shareSeq || 0) + 1)
    setTimeout(() => {
      if (seq !== this._shareSeq) return
      renderCalendarCard('#calendarCanvas', this, day, 'share', { stamped: this.data.stamped }).then((p) => {
        if (seq === this._shareSeq) this._shareImageUrl = p
      })
    }, 300)
  },

  /**
   * 翻一页：旧页先掀走（撕页历的手感），再换上新的一天从下面浮上来。
   * 掀页 200ms + 浮上 320ms；减弱动态时 CSS 不播，逻辑照常。连点时只认最后一次。
   */
  step(delta) {
    const i = indexOfDate(this.data.day.date) + delta
    if (i < 0 || i > 364) return
    const seq = (this._flipSeq = (this._flipSeq || 0) + 1)
    buzz('light')
    this.setData({ flip: delta > 0 ? 'out-next' : 'out-prev' })
    clearTimeout(this._flipT1)
    clearTimeout(this._flipT2)
    this._flipT1 = setTimeout(() => {
      if (seq !== this._flipSeq) return
      this.showDate(dateOfIndex(i))
      this.setData({ flip: delta > 0 ? 'in-next' : 'in-prev' })
      this._flipT2 = setTimeout(() => { if (seq === this._flipSeq) this.setData({ flip: '' }) }, 340)
    }, 200)
  },

  onUnload() {
    clearTimeout(this._flipT1)
    clearTimeout(this._flipT2)
    this._disposed = true
    this._shareSeq = (this._shareSeq || 0) + 1
    clearTimeout(this._midnight)
  },

  /** 今日一题：题面 + 这一天答过没有（答过直接亮出对错与解析） */
  quizView(day) {
    const q = quizFor(day.index)
    if (!q) return null
    const done = readMap(QUIZ_KEY)
    const pick = done[day.mmdd]
    const right = Object.keys(done).filter((k) => done[k] && done[k].ok).length
    return Object.assign({}, q, { pick: pick ? pick.i : -1, ok: !!(pick && pick.ok), right })
  },

  onQuizPick(e) {
    const quiz = this.data.quiz
    if (!quiz || quiz.pick >= 0) return
    const i = Number(e.currentTarget.dataset.i)
    const opt = quiz.options[i]
    if (!opt) return
    const done = readMap(QUIZ_KEY)
    done[this.data.day.mmdd] = { i, ok: opt.ok }
    writeMap(QUIZ_KEY, done)
    journal.record('calendar_action', this.data.day.date, 'quiz')
    try { wx.vibrateShort({ type: opt.ok ? 'light' : 'medium', fail: () => {} }) } catch (err) { /* ignore */ }
    this.setData({ quiz: Object.assign({}, quiz, { pick: i, ok: opt.ok, right: quiz.right + (opt.ok ? 1 : 0) }) })
  },

  /** 温故：翻回出题的那一页 */
  onQuizGo() {
    const q = this.data.quiz
    if (!q || !q.src) return
    this.showDate(dateOfIndex(q.src.index))
    wx.pageScrollTo({ scrollTop: 0, duration: 260, fail: () => {} })
  },

  onNoteEdit() {
    this.setData({ noteEditing: true, noteError: '', noteDraft: this.data.note })
  },

  onNoteInput(e) {
    this.setData({ noteDraft: String(e.detail.value || '').slice(0, NOTE_MAX) })
  },

  onNoteCancel() {
    delete this._drafts[this.data.day.mmdd]
    this.setData({ noteEditing: false, noteDraft: '' })
  },

  /** 存：空白即删；只存本机 */
  onNoteSave() {
    const text = String(this.data.noteDraft || '').trim().slice(0, NOTE_MAX)
    const key = this.data.day.mmdd
    let map
    try {
      map = wx.getStorageSync(NOTE_KEY) || {}
      if (typeof map !== 'object' || Array.isArray(map)) throw new Error('invalid note store')
      if (text) map[key] = text
      else delete map[key]
      wx.setStorageSync(NOTE_KEY, map)
    } catch (e) {
      this._drafts[key] = this.data.noteDraft
      this.setData({ noteError: '未存下，请复制内容或重试' })
      return
    }
    delete this._drafts[key]
    if (text) journal.record('calendar_action', this.data.day.date, 'note')
    this.setData({ note: text, noteEditing: false, noteDraft: '' })
    if (this.data.grid) this.setData({ grid: monthGrid(this.data.grid.month, map) })
  },

  /** 问博物君：带着问题打开（只填进输入框，不自动发，问不问由人决定） */
  onAsk(e) {
    const q = e.currentTarget.dataset.q
    if (!q || !this.data.guideOpen) return
    wx.navigateTo({ url: `/subpackages/feature/museum-guide/index?from=daily&q=${encodeURIComponent(q)}` })
  },

  onPrev() {
    this.step(-1)
  },

  onNext() {
    this.step(1)
  },

  onToday() {
    this.showDate(clampDate(this._today), true)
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
    this.setData({ view, grid: view === 'month' ? monthGrid(this.data.day.month, readMap(NOTE_KEY)) : this.data.grid })
    if (view === 'month') this.loadMonthPicks(this.data.day.month)
  },

  onMonthStep(e) {
    const delta = Number(e.currentTarget.dataset.delta) || 0
    const m = Math.max(1, Math.min(12, this.data.grid.month + delta))
    this.setData({ grid: monthGrid(m, readMap(NOTE_KEY)) })
    this.loadMonthPicks(m)
  },

  onPickDay(e) {
    const date = e.currentTarget.dataset.date
    if (!date) return
    this.setData({ view: 'day' })
    this.showDate(date)
  },

  toggleBookmark() {
    if (require('../../../../utils/singlePageMode').blockIfSinglePage()) return
    const day = this.data.day
    try {
      const bookmarked = journal.toggle(day.mmdd)
      this.setData({ bookmarked, journalError: '' })
      journal.record('calendar_action', day.date, bookmarked ? 'bookmark' : 'remove')
    } catch (_) {
      this.setData({ journalError: '未能更新手记，请检查本机存储后重试' })
    }
  },

  openJournal() {
    const pages = getCurrentPages()
    const prev = pages[pages.length - 2]
    if (prev && prev.route === 'subpackages/content/calendar/journal/index') {
      wx.navigateBack()
      return
    }
    wx.navigateTo({ url: '/subpackages/content/calendar/journal/index',
      fail: () => this.setData({ journalError: '手记暂时打不开，请重试' }) })
  },

  selectFromJournal(date) {
    this.setData({ view: 'day', gift: false })
    this.showDate(date)
    wx.pageScrollTo({ scrollTop: 0, duration: 0 })
  },

  resumeReading() {
    if (this.data.resume) this.selectFromJournal(this.data.resume)
  },

  onOpenAtlas() {
    if (!this.data.atlasOpen) return
    const id = this.data.day && this.data.day.atlasId
    if (!id) return
    wx.navigateTo({ url: `/subpackages/feature/collection/detail/index?id=${id}` })
  },

  onOpenStampBook() {
    const d = this.data.day
    wx.navigateTo({ url: `/subpackages/content/calendar/stamps/index?month=${d ? d.month : 1}` })
  },

  /** 线描 / 波纹是本地生成的 data URI；个别机型解不出 SVG 时收起图位，不留空框 */
  onPlateError() {
    if (this.data.plate) this.setData({ plate: '' })
    if (this.data.fest && this.data.fest.plate) this.setData({ 'fest.plate': '' })
  },

  onRelImgError(e) {
    const i = Number(e.currentTarget.dataset.index)
    const list = e.currentTarget.dataset.list || 'related'
    if (!Number.isFinite(i)) return
    if (list === 'month' && this.data.monthPicks[i]) this.setData({ [`monthPicks[${i}].image`]: '' })
    else if (list === 'gift' && this.data.termGift && this.data.termGift.product) this.setData({ 'termGift.product.image': '' })
    else if (this.data.related[i]) this.setData({ [`related[${i}].image`]: '' })
  },

  onOpenProduct(e) {
    const id = e.currentTarget.dataset.id
    if (!id) return
    wx.navigateTo({ url: `/subpackages/feature/detail/index?id=${id}` })
  },

  /** 节气礼盒 → 既有礼赠编排页（只带 productId 与来源，不改礼赠契约）；没找到藏品就去礼赠首页挑 */
  onTermGift() {
    const g = this.data.termGift
    if (!g) return
    if (g.product && g.product._id) {
      wx.navigateTo({ url: `/subpackages/feature/gift/compose/index?productId=${encodeURIComponent(g.product._id)}&from=calendar_term` })
    } else {
      wx.navigateTo({ url: '/subpackages/feature/gift/hub/index?from=calendar_term' })
    }
  },

  /**
   * 保存日签（2026-12-07 第二版）：先画好，弹出整页预览，再让人决定「存到相册 / 发给朋友」。
   * 原来点了直接存、只在按钮下方一行小字报结果，容易看不到 —— 现在结果直接钤在预览图上。
   */
  onSavePoster() {
    if (this.data.saving) return
    this.setData({ saving: true, notice: '', needAlbumAuth: false })
    renderCalendarCard('#posterCanvas', this, this.data.day, 'poster', { stamped: this.data.stamped }).then((path) => {
      if (!path) {
        this.setData({ saving: false, notice: '日签没有画出来，稍后再试一次。' })
        return
      }
      this.setData({ saving: false, sheet: { open: true, path, saved: false, busy: false, err: '' } })
    })
  },

  onSheetSave() {
    const sh = this.data.sheet
    if (!sh || !sh.path || sh.busy || sh.saved) return
    this.setData({ 'sheet.busy': true, 'sheet.err': '' })
    wx.saveImageToPhotosAlbum({
      filePath: sh.path,
      success: () => this.setData({ 'sheet.busy': false, 'sheet.saved': true, notice: '日签已存进相册。' }),
      fail: (err) => {
        const msg = (err && err.errMsg) || ''
        if (/cancel/.test(msg)) {
          this.setData({ 'sheet.busy': false })
          return
        }
        const denied = /auth|deny/.test(msg)
        this.setData({
          'sheet.busy': false,
          'sheet.err': denied ? 'auth' : 'fail',
          needAlbumAuth: denied
        })
      }
    })
  },

  /** 发给朋友：系统的图片分享面板（可发聊天 / 收藏 / 存相册）；低版本退回大图预览，长按处理 */
  onSheetShare() {
    const sh = this.data.sheet
    if (!sh || !sh.path) return
    if (wx.showShareImageMenu) {
      wx.showShareImageMenu({ path: sh.path, fail: () => {} })
    } else {
      wx.previewImage({ urls: [sh.path], current: sh.path })
    }
  },

  onSheetPreview() {
    const sh = this.data.sheet
    if (sh && sh.path) wx.previewImage({ urls: [sh.path], current: sh.path })
  },

  /** 预览图显示不出（极少数机型临时文件读失败）：不挡保存，提示直接存 */
  onSheetImgError() {
    this.setData({ 'sheet.err': this.data.sheet.err || 'fail' })
  },

  onSheetClose() {
    this.setData({ 'sheet.open': false })
  },

  noop() {},

  /** 月相小图解不出：只留文字 */
  onSkyImgError() {
    if (this.data.sky) this.setData({ 'sky.moonImg': '' })
  },

  onOpenSetting() {
    this.setData({ needAlbumAuth: false, 'sheet.err': '' })
    wx.openSetting({})
  },

  onShareAppMessage() {
    const d = this.data.day
    return shareImagePayload(this, {
      title: `${d.month}月${d.day}日 · ${d.term} · ${d.nameZh}｜送你一天的山海`,
      path: `/subpackages/content/calendar/index/index?date=${d.date}&from=gift`
    }, () => renderCalendarCard('#calendarCanvas', this, d, 'share', { stamped: this.data.stamped }))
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

/** 同种 / 同类照实写：不把「同类」说成「就是它」 */
function labelMatch(p) {
  const tag = p.match === 'kin' ? `同类${p.kin ? ' · ' + p.kin : ''}` : '同种'
  return Object.assign({}, p, { tag, tagKin: p.match === 'kin' })
}
