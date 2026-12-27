/**
 * 博物君 · 山海造物标本馆的 AI 馆员（2026-11-23）
 * 蓝图：miniprogram/docs/博物君_AI馆员_蓝图_2026-11-23.md
 * 纯函数在 guideChat.js（守卫 test:museum-guide）；云函数 askMuseumGuide。
 */
const { renderBrandShareImage, shareImagePayload, BRAND_FALLBACK_IMAGE } = require('../../../utils/brandShareCard')
const G = require('./guideChat')
const { GUIDE_AVATAR } = require('../../../utils/guideAvatar')
const N = require('./naturalist')
const { openAppModal } = require('../../../utils/appModal')
const { thumbUrl } = require('../../../utils/imageUrl')
const { seedProductPreview } = require('../../../utils/productDetailCache')

const app = getApp()

/** 可点一下重试的失败类型（额度满 / 闭馆 / 内容风险重问也没用，不在此列） */
const RETRY_TYPES = ['ai_service', 'network', 'not_deployed']
const RETRY_COPY = {
  ai_service: '博物君一时没翻到答案，点一下再试',
  network: '网络不太稳，点一下再发一次',
  not_deployed: '博物君还在布展，点一下再试'
}

Page({
  data: {
    guideAvatar: GUIDE_AVATAR,
    messages: [],
    starters: G.startersFor(),
    /** 开场只列三句，输入框示例与它们错开（2026-12-27） */
    starterList: G.starterList(),
    placeholderQ: G.placeholderFor(),
    // 示例点按后把光标带进输入框；失焦复位，避免下次进来强行弹键盘
    inputFocus: false,
    /** 往上翻远了才出「回到最新」 */
    showJump: false,
    hasAsked: false,
    draft: '',
    sending: false,
    quota: null,
    quotaText: '',
    /** 超管工作台闭馆（2026-11-23）：开场问题与输入条收起，只留一句说明 */
    closed: false,
    closedText: '',
    scrollTo: '',
    questionMax: G.QUESTION_MAX,
    /** 今天的物种（开场的视觉主角）：还没问过才出；calReady = 等过了，没有就由一句开场问题顶上 */
    cal: null,
    calReady: false
  },

  onLoad(options) {
    this._openid = (app && app.globalData && app.globalData.openid) || ''
    let stored = []
    try { stored = G.fromStored(wx.getStorageSync(G.storeKey(this._openid))) } catch (e) { stored = [] }
    const welcome = G.makeMessage('guide', G.WELCOME, { isWelcome: true })
    this.setData({ messages: [welcome].concat(stored), hasAsked: stored.some((m) => m.role === 'user') }, () => this.scrollToEnd())
    this._from = ['user', 'atlas', 'identify', 'share', 'daily', 'quiz', 'notes', 'workshop', 'home'].indexOf(options && options.from) >= 0 ? options.from : 'direct'
    // 带着问题进来：不带 auto 的预填立刻写上（测试与首屏都不等开关）；
    // auto=1 要等开关，闭馆就不再自动发问
    const q = G.entryQuestion(options)
    if (q && !(options && options.auto === '1')) this.setData({ draft: q })
    this._openWithQuestion(q, options)
    this.loadCalendarCard()
    // 埋点（打开 / 提问 / 去处）待产品负责人点名后登记进埋点双端 schema 再接（稳定期共享件，见蓝图 §5）
  },

  /**
   * 先确认内容开关与开馆状态，再决定要不要自动发问。
   * 内容开关关掉时对话页按闭馆处理，不能先把问题发出去。
   */
  async _openWithQuestion(q, options) {
    await this.loadStatus()
    if (this.data.closed) return
    if (q && options.auto === '1') this.ask(q)
  },

  /** 当日额度留给首页（头像外的状态线：在线 / 还可问 N 次 / 明日再来），问完回首页立刻对得上 */
  rememberQuota(q) {
    if (!q || typeof q.left !== 'number') return
    try { wx.setStorageSync('museum_guide_quota_v1', { left: q.left, cap: q.cap, day: new Date().toDateString() }) } catch (e) { /* 存不下首页就等云端 */ }
  },

  /** 进页取一次状态：开没开、今天还剩几问（不计次）。内容开关关闭同样收起输入条。 */
  async loadStatus() {
    if (this._statusFlight) return this._statusFlight
    this._statusFlight = this._loadStatus().finally(() => { this._statusFlight = null })
    return this._statusFlight
  },

  async _loadStatus() {
    // 两个开关一起问，不排队：带着问题进来的人少等一个来回
    const [v0, flagClosed] = await Promise.all([
      wx.cloud.callFunction({ name: 'askMuseumGuide', data: { action: 'status' } }).then((res) => G.statusView(res && res.result)).catch(() => G.statusView(null)),
      this._contentFlagClosed()
    ])
    let v = v0
    if (flagClosed) v = { closed: true, closedText: v.closedText || G.ERROR_COPY.off, quota: v.quota }
    const patch = { closed: v.closed, closedText: v.closedText }
    if (v.quota && !this.data.quota) Object.assign(patch, { quota: v.quota, quotaText: G.quotaText(v.quota) })
    this.setData(patch)
    this.rememberQuota(v.quota)
  },

  /**
   * 内容开关关掉 → 对话页闭馆。直接问 getContentDisplayFlags，不走本机 SWR：
   * 这把开关关掉后不能再被 10 分钟缓存挡在「仍然开着」。读不到不额外关门。
   */
  async _contentFlagClosed() {
    try {
      const { normalizeContentDisplayFlags } = require('../../../utils/contentDisplayFlags')
      const res = await wx.cloud.callFunction({ name: 'getContentDisplayFlags' })
      const flags = normalizeContentDisplayFlags((res && res.result && res.result.flags) || {})
      return flags.museumGuideOpen === false
    } catch (e) {
      return false
    }
  },

  onShareAppMessage() {
    // 分享封面：品牌封面，不截页面（页面上是本人与博物君的对话）
    return shareImagePayload(this, { title: '博物君 · 山海造物标本馆的馆员', path: '/subpackages/feature/museum-guide/index?from=share' },
      () => renderBrandShareImage('#brandShareCanvas', this, { kicker: 'MUSEUM GUIDE', line: '博物君 · 标本馆里的馆员' })
        .then((p) => { if (p) this._shareImageUrl = p; return p }))
  },

  onShareTimeline() {
    return {
      title: '博物君 · 山海造物标本馆的馆员',
      imageUrl: this._shareImageUrl || BRAND_FALLBACK_IMAGE
    }
  },

  /* ------------------------------ 输入 ------------------------------ */

  onDraftInput(e) {
    this.setData({ draft: e.detail.value })
  },

  onSend() {
    this.ask(this.data.draft)
  },

  /** 示例填进输入框（不直接发，允许改两个字再问） */
  usePlaceholder() {
    if (this.data.sending || this.data.closed) return
    this.setData({ draft: this.data.placeholderQ, inputFocus: true })
  },

  /** 「直接问」：跳过输入，原样发出这条示例 */
  askPlaceholder() {
    if (this.data.sending || this.data.closed) return
    this.ask(this.data.placeholderQ)
  },

  onDraftBlur() {
    if (this.data.inputFocus) this.setData({ inputFocus: false })
  },

  /**
   * 今天的物种（2026-12-07 日签卡；2026-12-27 升为开场主角，配当天的刻版线描）。
   * 数据与图版都在 content 分包，require.async 按需加载；2.5 秒没回来、加载失败或「博物日历」开关关着，
   * 就由一句开场问题顶上，不挡开场。
   */
  loadCalendarCard() {
    if (this.data.hasAsked) return
    const giveUp = () => { if (!this.data.cal) this.setData({ calReady: true }) }
    try {
      const c = require('../../../utils/contentDisplayFlags').getCachedContentDisplayFlags()
      if (c && c.flags && c.flags.showNatureCalendar === false) return giveUp()
    } catch (e) { /* 读不到开关按开 */ }
    let done = false
    const timer = setTimeout(() => { done = true }, 2500)
    const late = setTimeout(giveUp, 2500)
    const stop = () => { clearTimeout(timer); clearTimeout(late) }
    let p
    try { p = require.async('../../content/calendar/utils/calendarData.js') } catch (e) { stop(); return giveUp() }
    Promise.resolve(p).then((cd) => {
      stop()
      if (done) return
      if (!cd || !cd.dayView || this.data.hasAsked) return giveUp()
      const today = cd.todayCst()
      const date = cd.clampDate(today)
      const day = cd.dayView(date)
      this.setData({
        calReady: true,
        cal: {
          date,
          when: `${date === today ? '今天' : `${day.month} 月 ${day.day} 日`} · ${day.term}`,
          name: day.nameZh,
          latin: day.nameLatin,
          // 两句里第二句是按门类写的，更具体；没有才用通用的那句
          ask: cd.asksFor(day).slice(-1)[0],
          plate: ''
        }
      })
      this.loadPlate(day.mmdd)
    }).catch(() => { stop(); giveUp() })
  },

  /** 当天的刻版线描（黄铜色）；没有就只留文字，不占位 */
  loadPlate(mmdd) {
    let p
    try { p = require.async('../../content/calendar/plates/index.js') } catch (e) { return }
    Promise.resolve(p).then((m) => {
      const plate = m && m.plateUri ? m.plateUri(mmdd, '#C4A76C') : ''
      if (plate && this.data.cal && !this.data.hasAsked) this.setData({ 'cal.plate': plate })
    }).catch(() => {})
  },

  onOpenCalendar() {
    const d = this.data.cal && this.data.cal.date
    wx.navigateTo({ url: `/subpackages/content/calendar/index/index${d ? `?date=${d}` : ''}`, fail: () => {} })
  },

  onTapStarter(e) {
    this.ask(e.currentTarget.dataset.q)
  },

  onTapFollowUp(e) {
    this.ask(e.currentTarget.dataset.q)
  },

  /* ------------------------------ 提问 ------------------------------ */

  async ask(raw) {
    if (this.data.sending || this.data.closed) return
    // 上一条还在逐字写：先写完再问
    if (this._revealTimer && this._revealIndex >= 0) this.finishReveal(this._revealIndex)
    const c = G.cleanQuestion(raw)
    if (c.error) return
    const history = G.historyForRequest(this.data.messages)
    const userMsg = G.makeMessage('user', c.question)
    const pending = G.makeMessage('guide', '', { pending: true })
    // 上一条回答的追问 / 去处在新问题发出后收起（只在最新一条上出现）
    const prev = this.data.messages.map((m) => (m.followUps && m.followUps.length) || (m.actions && m.actions.length) ? Object.assign({}, m, { followUps: [], actions: [] }) : m)
    this.setData({ messages: prev.concat(userMsg, pending), draft: '', sending: true, hasAsked: true }, () => this.scrollToEnd())

    let reply
    try {
      const res = await wx.cloud.callFunction({ name: 'askMuseumGuide', data: { question: c.question, history, from: this._from || 'direct' } })
      reply = G.replyToMessage(res && res.result)
    } catch (err) {
      const type = G.isNotDeployed(err) ? 'not_deployed' : 'network'
      reply = { message: G.makeMessage('guide', RETRY_COPY[type] || G.ERROR_COPY[type], { isError: true, errorType: type, retryQuestion: c.question }), quota: null }
    }
    // 云端回的业务失败（ai_service 等）：同样允许点气泡重发这一次提问
    if (reply.message && reply.message.isError && RETRY_TYPES.indexOf(reply.message.errorType) >= 0) {
      reply.message = Object.assign({}, reply.message, {
        text: RETRY_COPY[reply.message.errorType] || reply.message.text,
        retryQuestion: c.question
      })
    }
    const messages = this.data.messages.filter((m) => !m.pending).concat(reply.message)
    const quota = reply.quota || this.data.quota
    this.rememberQuota(reply.quota)
    // 提问时才发现已闭馆（进页后超管刚关）：收起输入条
    if (reply.message.errorType === 'off') this.setData({ closed: true, closedText: reply.message.text })
    this.persist(messages)
    // 新回答逐字出来（错误提示直接出）；写完前追问 / 去处 / 图鉴链接先不出
    if (!reply.message.isError) {
      const last = messages.length - 1
      messages[last] = Object.assign({}, reply.message, { shown: '', revealing: true })
      this.setData({ messages, sending: false, quota, quotaText: G.quotaText(quota) }, () => this.startReveal(last))
    } else {
      this.setData({ messages, sending: false, quota, quotaText: G.quotaText(quota) }, () => this.scrollToEnd())
    }
  },

  /* ------------------------------ 逐字显示 ------------------------------ */

  startReveal(index) {
    this.stopReveal()
    const msg = this.data.messages[index]
    if (!msg) return
    const steps = G.revealSteps(msg.text.length)
    let i = 0
    const tick = () => {
      const cur = this.data.messages[index]
      if (!cur || cur.id !== msg.id) return this.stopReveal()
      i += 1
      if (i >= steps.length) return this.finishReveal(index)
      this.setData({ [`messages[${index}].shown`]: msg.text.slice(0, steps[i - 1]) })
      if (i % 8 === 0) this.scrollToEnd()
    }
    this._revealTimer = setInterval(tick, G.REVEAL_TICK_MS)
    this._revealIndex = index
  },

  /** 写完（或点气泡跳过）：整段显示，追问 / 去处 / 图鉴链接出现 */
  finishReveal(index) {
    this.stopReveal()
    const cur = this.data.messages[index]
    if (!cur || !cur.revealing) return
    this.setData({ [`messages[${index}].shown`]: cur.text, [`messages[${index}].revealing`]: false }, () => this.scrollToEnd())
    this.loadGoods(index)
  },

  /**
   * 「馆里有这件」：回答写完后，按点到的第一种图鉴物种查馆藏（只读 getEncyclopediaFeed）；
   * 查不到 / 查失败都不出这一栏。只挂在当场这条回答上，不进本机存储。
   */
  async loadGoods(index) {
    const msg = this.data.messages[index]
    const q = msg && !msg.isError && G.goodsQuery(msg.species)
    if (!q) return
    let rows = []
    try {
      const res = await wx.cloud.callFunction({ name: 'getEncyclopediaFeed', data: q })
      rows = (res && res.result && res.result.orphanProducts) || []
    } catch (e) { return }
    const goods = G.goodsCards(rows, (u) => (u ? thumbUrl(u) : ''), msg.species.find((x) => x && x.zh))
    const cur = this.data.messages[index]
    if (!goods.length || !cur || cur.id !== msg.id) return
    this.setData({ [`messages[${index}].goods`]: goods })
  },

  onTapGoods(e) {
    const { id, title, image } = e.currentTarget.dataset
    if (id) seedProductPreview({ _id: id, title, cover: image })
    if (id) wx.navigateTo({ url: `/subpackages/feature/detail/index?id=${encodeURIComponent(id)}` })
  },

  stopReveal() {
    if (this._revealTimer) clearInterval(this._revealTimer)
    this._revealTimer = null
  },

  /* ------------------------------ 反馈 / 复制 ------------------------------ */

  /** 有帮助 / 没帮助：只投一次；先在本机标上（不等云端），云端失败也不打扰 */
  async onVote(e) {
    const index = Number(e.currentTarget.dataset.index)
    const vote = e.currentTarget.dataset.vote === 'down' ? 'down' : 'up'
    const msg = this.data.messages[index]
    if (!msg || !msg.logId || msg.vote) return
    this.setData({ [`messages[${index}].vote`]: vote })
    this.persist(this.data.messages)
    try {
      await wx.cloud.callFunction({ name: 'askMuseumGuide', data: { action: 'feedback', logId: msg.logId, vote } })
    } catch (err) { /* 反馈没送到只影响报表，不打扰提问的人 */ }
  },

  /** 对话之外的三件工具（今日一物 / 博物小测 / 博物笔记） */
  onTool(e) {
    const url = e.currentTarget.dataset.url
    if (url) wx.navigateTo({ url })
  },

  /** 收藏这条回答进「博物笔记」（连同它回答的那个问题；同一段不重复收） */
  onSave(e) {
    const index = Number(e.currentTarget.dataset.index)
    const msg = this.data.messages[index]
    if (!msg || !msg.text || msg.saved) return
    const prev = this.data.messages[index - 1]
    const key = this._openid ? `museum_guide_notes_v1_${this._openid}` : 'museum_guide_notes_v1'
    let notes = []
    try { notes = wx.getStorageSync(key) || [] } catch (err) { notes = [] }
    notes = N.addNote(notes, { q: prev && prev.role === 'user' ? prev.text : '', a: msg.text }, Date.now())
    try { wx.setStorageSync(key, notes) } catch (err) { /* 存不下就算了 */ }
    this.setData({ [`messages[${index}].saved`]: true })
    this.persist(this.data.messages)
  },

  onCopy(e) {
    const msg = this.data.messages[Number(e.currentTarget.dataset.index)]
    if (!msg || !msg.text) return
    wx.setClipboardData({ data: msg.text })
  },

  /** 点正在写的气泡：直接写完 */
  onTapBubble(e) {
    const index = Number(e.currentTarget.dataset.index)
    const cur = this.data.messages[index]
    if (cur && cur.revealing) { this.finishReveal(index); return }
    // 2026-12-05：模型偶发失败时，点一下错误气泡就地重发这条问题（不用重新打字）
    if (cur && cur.isError && cur.retryQuestion && !this.data.sending) {
      this.ask(cur.retryQuestion)
      return
    }
  },

  onUnload() {
    this.stopReveal()
  },

  persist(messages) {
    try { wx.setStorageSync(G.storeKey(this._openid), G.toStored(messages)) } catch (e) { /* 存不下只影响下次回看 */ }
  },

  scrollToEnd() {
    this.setData({ scrollTo: '' }, () => this.setData({ scrollTo: 'mg-end' }))
  },

  /** 滚动：离底部超过约一屏才亮「回到最新」；状态不变不 setData（滚动事件很密） */
  onScroll(e) {
    const d = (e && e.detail) || {}
    if (!this._winH) {
      try { this._winH = (wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync()).windowHeight || 667 } catch (err) { this._winH = 667 }
    }
    const far = (d.scrollHeight || 0) - (d.scrollTop || 0) - this._winH > this._winH
    if (far !== this.data.showJump) this.setData({ showJump: far })
  },

  onJump() {
    this.setData({ showJump: false })
    this.scrollToEnd()
  },

  /* ------------------------------ 去处 / 清空 ------------------------------ */

  /** 馆方资料 → 图鉴那一页 / 日历那一天 / 养护指南（未翻开的图鉴页由详情页自己显示空页，不额外泄露） */
  onTapSource(e) {
    const url = e.currentTarget.dataset.url
    if (url) wx.navigateTo({ url, fail: () => {} })
  },

  onTapAction(e) {
    const ds = e.currentTarget.dataset || {}
    if (!ds.url) return
    if (ds.tab) wx.switchTab({ url: ds.url })
    else wx.navigateTo({ url: ds.url })
  },

  onClear() {
    if (this.data.sending) return
    openAppModal({
      title: '清空对话',
      content: '只清空这台手机上的对话记录，博物君那边本来就不留存。',
      confirmText: '清空',
      confirmColor: '#C4A76C',
      success: (r) => {
        if (!r.confirm) return
        const welcome = G.makeMessage('guide', G.WELCOME, { isWelcome: true })
        this.setData({ messages: [welcome], hasAsked: false })
        if (!this.data.cal) this.loadCalendarCard()
        try { wx.removeStorageSync(G.storeKey(this._openid)) } catch (e) { /* ignore */ }
      }
    }, this)
  },

  /** 线描画不出来就空着，不留破图 */
  onPlateError() { this.setData({ 'cal.plate': '' }) },

  noop() {}
})
