/**
 * 超管工作台「节日皮肤」（2026-12-07 多皮肤模式 · 2027 皮肤年历 + 自动切换）
 *
 * 自动切换策略（判定在服务端 getContentDisplayFlags，按北京时间；本页只改配置）：
 *   0 审核模式开着 → 一律默认皮肤（提审期不换装）
 *   1 某套皮肤「立即开启」→ 它（多个时按登记顺序取第一个）
 *   2「自动切换」总开关开着：A 大节（按档期）→ B 商业节点（须单独设为按档期）→ C 自然纪念日 → D 节气四季底（「随节气」开着）
 * 动效强度（全局）：标准 / 轻（粒子减半、不出点按绽开）/ 关（只留静态装饰）。
 *   3 默认皮肤
 * 档期：公历节日可改（含首尾，可跨年，每年循环）；农历节日按农历表自动换算（春节 = 除夕前一周至元宵），不由人改。
 * 「在本机预览」只写这台手机的本地记录（2 小时自动失效），不影响任何用户。
 * 门禁：磁贴仅超管可见（menu.skinConfig）；页内 guardStaffPage('super_admin')；云函数 saveSkin 再判超管。
 * 皮肤配置存 app_skin_config/main，**不混进内容开关文档**（内容开关的保存是整份覆盖，会把皮肤冲掉）。
 */
const { guardStaffPage } = require('../utils/staffAuth')
const { setSkinPreview, previewSkinId } = require('../../../utils/skin')
const { invalidateContentDisplayFlags } = require('../../../utils/contentDisplayFlags')

const FN = 'getContentDisplayFlags'

/** 已就绪、可设置的皮肤（与云函数 SKIN_REGISTRY 里 ready 的 id、utils/skin SKIN_IDS 同一份；守卫 check:skins 比对） */
const SKINS = [
  {
    id: 'chunjie',
    name: '春节',
    en: 'SPRING FESTIVAL',
    lunar: true,
    rule: '除夕前一周至元宵（按农历自动换算）',
    desc: '首页宫灯逐盏轻摆、一枝红梅与梅瓣飘落；新春卡（去挑年礼）；Tab 栏金线中心一点朱红、页顶小灯笼。',
    swatches: ['#B23A2E', '#C4A76C', '#E0C48A', '#8C6A4A']
  },
  {
    id: 'newyear',
    name: '新年',
    en: 'NEW YEAR',
    desc: '首页金线烟花、星光闪烁与升腾火星；新年卡（翻开博物日历）；Tab 栏金线与小星、页顶星点。',
    swatches: ['#E0C48A', '#C4A76C', '#8A7346', '#F4EFE6']
  },
  {
    id: 'christmas',
    name: '圣诞',
    en: 'CHRISTMAS',
    desc: '首页松枝花环与轻雪；节日卡（去礼赠）；Tab 栏金线中心一点冬青红、馆藏 / 购物车 / 我的页顶花环。',
    swatches: ['#4F7A5E', '#C2463A', '#C4A76C', '#F4EFE6']
  },
  {
    id: 'duanwu',
    name: '端午',
    en: 'DRAGON BOAT',
    lunar: true,
    rule: '端午前 4 天至后 2 天（按农历自动换算）',
    desc: '首页门楣艾草与五彩绳、艾叶飘落；端午卡（去挑礼物）；Tab 栏金线中心一点艾绿、页顶五彩绳。',
    swatches: ['#7E9C6A', '#3E6E9A', '#B23A2E', '#D9A24E']
  },
  {
    id: 'qixi',
    name: '七夕',
    en: 'QIXI',
    lunar: true,
    rule: '七夕前 2 天至当天（按农历自动换算）',
    desc: '首页银河星带与喜鹊成桥、蝴蝶成对飞过；七夕卡「一对蝴蝶」；Tab 栏金线中心一点星蓝、页顶星点。',
    swatches: ['#8FA3C8', '#C98AA0', '#E0C48A', '#E8E2D6']
  },
  {
    id: 'zhongqiu',
    name: '中秋',
    en: 'MID-AUTUMN',
    lunar: true,
    rule: '中秋前 4 天至后 2 天（按农历自动换算）',
    desc: '首页满月与桂枝、桂花细细飘落；中秋卡「月下桂花」；Tab 栏金线中心一点月白、页顶一串桂花。',
    swatches: ['#EFE3C2', '#E0A93E', '#5F7A55', '#C4A76C']
  },
  {
    id: 'midyear',
    name: '年中藏品节',
    en: 'MID-YEAR',
    desc: '商业节点：首页一排牛皮纸标本签与飘落的签纸；卡片「给收藏添一件」去馆藏；页顶一串标本签。',
    swatches: ['#D9C9A4', '#8C6A4A', '#C4A76C', '#E0C48A']
  },
  {
    id: 'double11',
    name: '双十一',
    en: 'DOUBLE ELEVEN',
    desc: '商业节点：两枚标本针立成「11」、针上停着蝴蝶，签纸与金星飘落；卡片「囤一份山海」去馆藏。',
    swatches: ['#E0C48A', '#3E6E9A', '#C9773A', '#D9C9A4']
  },
  {
    id: 'earthday',
    name: '地球日',
    en: 'EARTH DAY',
    desc: '自然纪念日：线描地球与蒲公英，种子随风飘起；卡片讲标本来源（人工养殖、自然死亡）去日签。',
    swatches: ['#8DB27A', '#6FA0B8', '#E8E2D6', '#C9C2B4']
  },
  {
    id: 'museumday',
    name: '博物馆日',
    en: 'MUSEUM DAY',
    desc: '自然纪念日：陈列柜拱券与三只玻璃罩，一道展柜灯光里浮着金尘；卡片「一座口袋博物馆」去馆藏。',
    swatches: ['#C4A76C', '#F1DDA8', '#3E6E9A', '#1A1814']
  },
  {
    id: 'kidsday',
    name: '儿童节',
    en: "CHILDREN'S DAY",
    desc: '自然纪念日：放大镜下的瓢虫，彩色气泡升起；卡片「小小博物学家」去礼赠。',
    swatches: ['#C8402F', '#9FB2D6', '#8DB27A', '#E8B7C8']
  },
  {
    id: 'season',
    name: '节气四季',
    en: 'SOLAR TERMS',
    season: true,
    rule: '立春 / 立夏 / 立秋 / 立冬换季；交节当天首页出节气卡',
    desc: '没有节日时的底色：春桃瓣柳絮、夏荷与萤火、秋银杏飘落、冬梅与落雪；Tab 栏不变。',
    swatches: ['#9DBB86', '#6FA897', '#D9A24E', '#A8B6C4']
  }
]

const MODES = [
  { key: 'off', label: '关闭' },
  { key: 'auto', label: '按档期' },
  { key: 'on', label: '立即开启' }
]
const TIER = { A: '大节', B: '商业节点', C: '自然纪念日', D: '节气底' }
const FX = [
  { key: 'full', label: '标准' },
  { key: 'lite', label: '轻' },
  { key: 'off', label: '关' }
]

function cstMmdd() {
  const t = new Date(Date.now() + 8 * 3600 * 1000)
  return `${String(t.getUTCMonth() + 1).padStart(2, '0')}-${String(t.getUTCDate()).padStart(2, '0')}`
}

function inWindow(mmdd, from, to) {
  return from <= to ? mmdd >= from && mmdd <= to : mmdd >= from || mmdd <= to
}

Page({
  data: {
    ready: false,
    loading: true,
    saving: false,
    dirty: false,
    modes: MODES,
    auto: false,
    seasons: false,
    fx: 'full',
    fxs: FX,
    rows: [],
    calendar: [],
    calYear: '',
    activeText: '',
    preview: '',
    hint: ''
  },

  async onLoad() {
    const staff = await guardStaffPage('super_admin')
    if (!staff) return
    this.setData({ ready: true, preview: previewSkinId() || '' })
    await this.load()
  },

  onUnload() {
    clearTimeout(this._hintTimer)
  },

  async onPullDownRefresh() {
    try {
      await this.load()
    } finally {
      wx.stopPullDownRefresh()
    }
  },

  hint(text) {
    this.setData({ hint: text })
    clearTimeout(this._hintTimer)
    this._hintTimer = setTimeout(() => this.setData({ hint: '' }), 2600)
  },

  async load() {
    this.setData({ loading: true })
    try {
      const res = await wx.cloud.callFunction({ name: FN, data: { action: 'get' } })
      const out = (res && res.result) || {}
      const cfg = out.skinConfig || {}
      this._calendar = out.skinCalendar || []
      this.setData({ auto: cfg.auto === true, seasons: cfg.seasons === true, fx: cfg.fx || 'full' })
      this.applyRows(cfg.skins || {}, out.flags && out.flags.skin, out.flags && out.flags.reviewMode)
      this.setData({ loading: false, dirty: false })
    } catch (e) {
      this._calendar = []
      this.applyRows({}, null, false)
      this.setData({ loading: false })
      this.hint('没有读到皮肤设置，下拉再试一次')
    }
  },

  /** 卡片行 + 年历；active 为服务端算好的当前皮肤（未保存的改动时为 null） */
  applyRows(skins, active, reviewMode) {
    const today = cstMmdd()
    const cal = {}
    ;(this._calendar || []).forEach((c) => { cal[c.id] = c })
    const rows = SKINS.map((k) => {
      const c = skins[k.id] || {}
      const w = cal[k.id] || {}
      const from = c.from || w.from || ''
      const to = c.to || w.to || ''
      const mode = c.mode || 'off'
      return Object.assign({}, k, { mode, from, to, fromDate: from ? `2026-${from}` : '', toDate: to ? `2026-${to}` : '', status: this.statusOf(k, mode, from, to, today) })
    })
    const calendar = (this._calendar || []).map((c) => {
      const row = rows.find((r) => r.id === c.id)
      const from = row && !row.lunar && !row.season ? row.from : c.from
      const to = row && !row.lunar && !row.season ? row.to : c.to
      return {
        id: c.id,
        name: c.name,
        tier: TIER[c.tier] || '',
        ready: c.ready,
        when: c.type === 'season' ? '全年 · 按节气' : from ? `${from} 至 ${to}` : '日期待定',
        now: !!(from && inWindow(today, from, to)),
        state: !c.ready ? '规划中' : this.isOn(c.id, row ? row.mode : c.mode) ? '已就绪' : '未开启'
      }
    })
    const cny = (this._calendar || []).find((c) => c.id === 'chunjie')
    let activeText = '默认皮肤'
    if (reviewMode) activeText = '审核模式中 · 一律默认皮肤'
    else if (active && active.id) {
      const r = rows.find((x) => x.id === active.id)
      activeText = `${r ? r.name : active.name}皮肤生效中${active.label ? ' · ' + active.label : ''}${active.term ? ' · 今日' + active.term : ''}`
    }
    this.setData({ rows, calendar, activeText, calYear: cny && cny.year ? String(cny.year) : '' })
  },

  /** 年历里这套皮肤会不会自动 / 已经换上：四季看两个总开关，其它看自身模式 + 自动总开关 */
  isOn(id, mode) {
    if (mode === 'on') return true
    if (id === 'season') return this.data.auto && this.data.seasons
    return mode === 'auto' && this.data.auto
  },

  statusOf(k, mode, from, to, today) {
    if (k.season) {
      if (mode === 'on') return { text: '已开启 · 全部用户可见', tone: 'on' }
      return this.data.auto && this.data.seasons ? { text: '随节气 · 没有节日时自动换上', tone: 'on' } : { text: '未开启', tone: 'off' }
    }
    if (mode === 'on') return { text: '已开启 · 全部用户可见', tone: 'on' }
    if (mode === 'auto') {
      if (!this.data.auto) return { text: '自动切换总开关未开', tone: 'wait' }
      if (!from) return { text: '今年没有农历日期，暂不自动', tone: 'wait' }
      return inWindow(today, from, to) ? { text: `档期中 · 到 ${to} 自动收起`, tone: 'on' } : { text: `等档期 · ${from} 自动换上`, tone: 'wait' }
    }
    return { text: '未开启', tone: 'off' }
  },

  snapshot() {
    const skins = {}
    this.data.rows.forEach((r) => { skins[r.id] = r.lunar || r.season ? { mode: r.mode } : { mode: r.mode, from: r.from, to: r.to } })
    return skins
  },

  markDirty(skins) {
    this.applyRows(skins, null, false)
    this.setData({ dirty: true, activeText: '有改动未保存' })
  },

  onAuto(e) {
    this.setData({ auto: !!e.detail.value })
    this.markDirty(this.snapshot())
  },

  onSeasons(e) {
    this.setData({ seasons: !!e.detail.value })
    this.markDirty(this.snapshot())
  },

  onFx(e) {
    const fx = e.currentTarget.dataset.fx
    if (fx === this.data.fx) return
    this.setData({ fx })
    this.markDirty(this.snapshot())
  },

  onMode(e) {
    const i = Number(e.currentTarget.dataset.i)
    const mode = e.currentTarget.dataset.mode
    const row = this.data.rows[i]
    if (!row || row.mode === mode) return
    const skins = this.snapshot()
    skins[row.id].mode = mode
    this.markDirty(skins)
  },

  onFrom(e) {
    const row = this.data.rows[Number(e.currentTarget.dataset.i)]
    const skins = this.snapshot()
    skins[row.id].from = String(e.detail.value || '').slice(5)
    this.markDirty(skins)
  },

  onTo(e) {
    const row = this.data.rows[Number(e.currentTarget.dataset.i)]
    const skins = this.snapshot()
    skins[row.id].to = String(e.detail.value || '').slice(5)
    this.markDirty(skins)
  },

  onPreview(e) {
    const id = e.currentTarget.dataset.id
    if (this.data.preview === id) {
      setSkinPreview('')
      this.setData({ preview: '' })
      this.hint('已结束本机预览')
      return
    }
    setSkinPreview(id, 2)
    this.setData({ preview: id })
    this.hint('本机预览已开（2 小时），回首页看看效果')
  },

  async onSave() {
    if (this.data.saving || !this.data.dirty) return
    const skins = this.snapshot()
    this.setData({ saving: true })
    try {
      const res = await wx.cloud.callFunction({ name: FN, data: { action: 'saveSkin', auto: this.data.auto, seasons: this.data.seasons, fx: this.data.fx, skins } })
      const out = (res && res.result) || {}
      if (!out.success) {
        this.setData({ saving: false })
        this.hint(out.msg || '保存没有成功')
        return
      }
      try { invalidateContentDisplayFlags() } catch (err) { /* ignore */ }
      this.setData({ saving: false, dirty: false })
      this.applyRows((out.skinConfig && out.skinConfig.skins) || skins, out.skin, false)
      this.hint('已保存。用户端约 10 分钟内跟上')
    } catch (e) {
      this.setData({ saving: false })
      this.hint('保存没有成功，稍后再试')
    }
  }
})
