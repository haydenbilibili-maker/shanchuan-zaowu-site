const { leaveLater } = require('../../../utils/util')
const { renderBrandShareImage, shareImagePayload } = require('../../../utils/brandShareCard')
const { trackBehavior } = require('../../../utils/trackBehavior')
const {
  callAtlas,
  withMarks,
  enrichCardSpots,
  localCatalogPack,
  parseEnterSpot,
  formatRecentLogs,
  emptyUnlockSheet
} = require('../utils/atlas')
const { plateOf, ghostOf } = require('../utils/atlasPlates')
const { rememberOrder, rememberAll } = require('./atlasPager')

/* 2026-10-17 重设计：一本「博物志 · 卷一」—— 卷首（大数字 + 每页一格的刻度）→ 卷章（三个系列）→ 图版（三列标本册，
   按编号固定位置，未点亮的页留空位只露编号）→ 近期足迹。旧的稀有度筛选行退场（稀有 / 传奇直接写在图版角上）。
   manageAtlas 契约、路由、埋点、分享路径全部不变。 */
const CATEGORIES = ['昆虫', '植物', '矿石', '海洋']

const RARE_MARK = { rare: '稀有', legendary: '传奇' }

/** 卷首那一句「下一步」：只说事实（还差几页 / 几页藏在馆内印记里），不催 */
function nextHintOf(cards, stats, offline) {
  if (offline) return '离线著录中，点亮需要连上云端。'
  const total = stats.total || cards.length
  const got = stats.unlocked || 0
  if (!total) return ''
  if (got >= total) return '卷一已全部翻开。下一卷装订中。'
  if (!got) return '去馆里扫一枚印记，或拍下一件标本，翻开第一页。'
  const inStore = cards.filter((c) => !c.unlocked && c.hasSpot).length
  return inStore
    ? `还差 ${total - got} 页，其中 ${inStore} 页藏在馆内印记里。`
    : `还差 ${total - got} 页。拍下一件标本，也许就是下一页。`
}


const ONLY_LIT_KEY = 'atlas_only_lit_v1'
/**
 * 卷章刻度（2026-11-23 全册归章后最大一章 32 页）：最多 PIP_MAX 格、只占一行；页数多于格数时**按比例点亮**
 * （翻开过至少亮 1 格，未翻满不全亮）。原写法格数封顶 12 但按原始页数点亮，32 页翻开 5 页会亮 5/12，比例不对，且 11–12 格折两行。
 */
const PIP_MAX = 8
function chapterPips(got, total) {
  const t = Math.max(0, Number(total) || 0)
  const g = Math.min(t, Math.max(0, Number(got) || 0))
  const n = Math.min(PIP_MAX, t)
  let lit = t <= PIP_MAX ? g : Math.round((g / t) * n)
  if (g > 0 && lit === 0) lit = 1
  if (g < t && lit === n) lit = n - 1
  return Array.from({ length: n }, (_, i) => ({ i, lit: i < lit }))
}

Page({
  data: {
    loading: true,
    loadError: false,
    offline: false,
    cards: [],
    filtered: [],
    showAllPlates: false,
    stats: { total: 0, unlocked: 0, percent: 0, series: [] },
    ticks: [],
    nextHint: '',
    categories: [],
    filter: 'all',
    showAiIdentify: false,
    seriesFilter: '',
    seriesBlurb: '',
    recentNotes: [],
    unlockSheet: emptyUnlockSheet(),
    filterEmpty: false,
    /** 「只看已翻开」（2026-11-22 图鉴扩到 80 页后，标本册约 27 行）：本机记住 */
    onlyLit: false,
    catalogEmpty: false,
    skelPlates: [1, 2, 3, 4, 5, 6, 7, 8, 9]
  },

  onLoad(options) {
    this._pendingSpot = parseEnterSpot(options)
    try {
      if (wx.getStorageSync && wx.getStorageSync(ONLY_LIT_KEY)) this.setData({ onlyLit: true })
    } catch (e) { /* 读不到就按默认看全部 */ }
    trackBehavior('atlas_view', 'atlas', 'index', {})
    this.loadDisplayFlags()
  },

  onShow() {
    const app = getApp()
    if (app.globalData && app.globalData.pendingAtlasSpot) {
      this._pendingSpot = this._pendingSpot || app.globalData.pendingAtlasSpot
      app.globalData.pendingAtlasSpot = ''
    }
    this.loadCatalog()
  },

  async loadDisplayFlags() {
    try {
      const { fetchContentDisplayFlags } = require('../../../utils/contentDisplayFlags')
      const { flags } = await fetchContentDisplayFlags()
      this.setData({ showAiIdentify: flags.showAiIdentify === true })
    } catch (e) {
      this.setData({ showAiIdentify: false })
    }
  },

  applyPack(pack, extra) {
    const cards = (pack.cards || []).map((raw) => {
      const card = enrichCardSpots(withMarks(raw))
      card.toneClass = card.unlocked && card.categoryTone ? `tone-${card.categoryTone}` : ''
      card.plate = plateOf(card)
      card.ghost = ghostOf(card)
      card.rareMark = card.unlocked ? RARE_MARK[card.rarity] || '' : ''
      return card
    })
    // 标本册按编号固定位置：点亮的页就地亮起，不往前挤（「缺的那几格」本身就是收集的动力）
    cards.sort((a, b) => String(a.no).localeCompare(String(b.no), 'en', { numeric: true }))
    // 详页「同章小格」用整册（不受筛选影响）
    rememberAll(getApp(), cards)
    const rawStats = pack.stats || this.data.stats
    // 卷章刻度（2026-11-22）：每章一排小格，亮 = 已翻开（原只有「1/4」分数）
    const stats = Object.assign({}, rawStats, {
      series: (rawStats.series || []).map((sr) => Object.assign({}, sr, {
        pips: chapterPips(sr.got, sr.total)
      }))
    })
    const recentNotes = formatRecentLogs(pack.recentLogs || []).slice(0, 3)
    const categories = [{ id: 'all', label: '全部', got: stats.unlocked || 0, total: cards.length }].concat(
      CATEGORIES.map((c) => {
        const inCat = cards.filter((x) => x.category === c)
        return { id: c, label: c, got: inCat.filter((x) => x.unlocked).length, total: inCat.length }
      }).filter((c) => c.total > 0)
    )
    const offline = !!(extra && extra.offline)
    this.setData(
      Object.assign(
        {
          cards,
          stats,
          recentNotes,
          ticks: cards.map((c) => ({ no: c.no, lit: !!c.unlocked })),
          categories,
          nextHint: nextHintOf(cards, stats, offline),
          loading: false,
          loadError: false,
          catalogEmpty: !cards.length
        },
        extra || {}
      )
    )
    this.applyFilter()
  },

  async loadCatalog() {
    // 从物种页翻回来时册子留在原处：不闪骨架，也不丢滚动位置
    const had = this._online && this.data.cards.length > 0
    this.setData({ loading: !this.data.cards.length, loadError: false })
    try {
      const res = await callAtlas('catalog')
      if (!res.success || !res.data) {
        throw new Error(res.msg || '图鉴装订中')
      }
      this.applyPack(res.data, { offline: false })
      this._online = true
      if (this._pendingSpot) {
        const code = this._pendingSpot
        this._pendingSpot = ''
        this.collectSpot(code)
      }
    } catch (e) {
      console.error(e)
      // 已经翻开过线上的册子就留着它：换成本地底册会把点亮过的都显示成没点亮
      if (!had) this.applyPack(localCatalogPack(), { offline: true, loadError: false })
      if (this._pendingSpot) {
        wx.showToast({ title: '点亮需要连上云端', icon: 'none' })
        this._pendingSpot = ''
      }
    }
  },

  applyFilter() {
    const { cards, filter, seriesFilter, stats } = this.data
    const onlyLit = !!this.data.onlyLit
    const filtered = cards.filter((c) => {
      if (onlyLit && !c.unlocked) return false
      if (filter !== 'all' && c.category !== filter) return false
      if (seriesFilter && (c.seriesIds || []).indexOf(seriesFilter) === -1) return false
      return true
    })
    let seriesBlurb = ''
    if (seriesFilter && stats.series && stats.series.length) {
      const hit = stats.series.find((s) => s.id === seriesFilter)
      seriesBlurb = (hit && hit.blurb) || ''
    }
    this.setData({
      filtered,
      seriesBlurb,
      filterEmpty: !filtered.length && !!cards.length
    })
    // 详页翻页按「当前看到的这一册」顺序（门类 / 卷章筛选后）
    rememberOrder(getApp(), filtered)
  },

  // 门类与卷章互斥：选一个就清掉另一个（两层筛选叠在一起时，空页的原因说不清）
  onFilter(e) {
    this.setData({ filter: e.currentTarget.dataset.id, seriesFilter: '' }, () => this.applyFilter())
  },

  onSeries(e) {
    const id = e.currentTarget.dataset.id
    const next = this.data.seriesFilter === id ? '' : id
    this.setData({ seriesFilter: next, filter: 'all' }, () => this.applyFilter())
  },

  onOpenCalendar() {
    wx.navigateTo({ url: '/subpackages/content/calendar/index/index' })
  },

  onOpen(e) {
    const id = e.currentTarget.dataset.id
    if (!id) return
    trackBehavior('atlas_card_open', 'atlas', id, {})
    wx.navigateTo({
      url: `/subpackages/feature/collection/detail/index?id=${id}`,
      fail: () => wx.showToast({ title: '这一页暂时打不开', icon: 'none' })
    })
  },

  onOpenNote(e) {
    const id = e.currentTarget.dataset.id
    if (!id) {
      this.goLogs()
      return
    }
    this.onOpen({ currentTarget: { dataset: { id } } })
  },

  goIdentify() {
    if (!this.data.showAiIdentify) {
      const { toastAiIdentifyClosed } = require('../../../utils/contentDisplayFlags')
      toastAiIdentifyClosed()
      return
    }
    wx.navigateTo({ url: '/subpackages/feature/identify/index?from=atlas' })
  },

  goLogs() {
    trackBehavior('atlas_log_view', 'atlas', 'journal', {})
    wx.navigateTo({ url: '/subpackages/feature/collection/log/index' })
  },

  goNotes() {
    trackBehavior('atlas_log_view', 'atlas', 'journal', { tab: 'notes' })
    wx.navigateTo({ url: '/subpackages/feature/collection/log/index?tab=notes' })
  },

  onAllPlates() {
    this.setData({ showAllPlates: true })
  },

  /** 只看已翻开：与门类 / 卷章叠加；详页翻页也随之只在已翻开的页之间翻（rememberOrder 用的是 filtered） */
  onToggleOnlyLit() {
    const onlyLit = !this.data.onlyLit
    try {
      if (wx.setStorageSync) wx.setStorageSync(ONLY_LIT_KEY, onlyLit)
    } catch (e) { /* 记不住不影响本次切换 */ }
    this.setData({ onlyLit }, () => this.applyFilter())
  },

  clearFilters() {
    this.setData(
      { filter: 'all', seriesFilter: '', seriesBlurb: '', onlyLit: false },
      () => this.applyFilter()
    )
  },

  onScan() {
    trackBehavior('atlas_scan', 'atlas', 'scan', {})
    wx.scanCode({
      onlyFromCamera: false,
      scanType: ['qrCode', 'barCode'],
      success: (res) => {
        this.collectSpot(res.result || res.path || '')
      },
      fail: (err) => {
        const msg = (err && err.errMsg) || ''
        if (msg.indexOf('cancel') === -1) {
          wx.showToast({ title: '没有读到印记', icon: 'none' })
        }
      }
    })
  },

  showUnlock(res) {
    const sp = (res && res.species) || {}
    this.setData({
      unlockSheet: {
        show: true,
        nameZh: sp.nameZh || '',
        nameLatin: sp.nameLatin || '',
        id: sp.id || '',
        msg: (res && res.msg) || '这一页被翻开了'
      }
    })
  },

  onUnlockOpen() {
    const id = this.data.unlockSheet.id
    this.setData({ unlockSheet: emptyUnlockSheet() })
    if (!id) return
    wx.navigateTo({
      url: `/subpackages/feature/collection/detail/index?id=${id}&first=1`
    })
  },

  onUnlockStay() {
    this.setData({ unlockSheet: emptyUnlockSheet() })
  },

  async collectSpot(code) {
    wx.showLoading({ title: '翻开这一页…', mask: true })
    try {
      const res = await callAtlas('collect', { method: 'discover', code })
      wx.hideLoading()
      if (res && res.success && res.first && res.species && res.species.id) {
        this.showUnlock(res)
      } else if (res && res.success && res.species && res.species.id && res.already) {
        wx.showToast({
          title: (res && res.msg) || '这一页已经在你的本子上了',
          icon: 'none',
          duration: 1800
        })
        leaveLater(this, () => {
          wx.navigateTo({
            url: `/subpackages/feature/collection/detail/index?id=${res.species.id}`
          })
        }, 400)
      } else {
        wx.showToast({
          title: (res && res.msg) || (res.success ? '记下了' : '没有对应的一页'),
          icon: 'none',
          duration: 2600
        })
      }
      this.loadCatalog()
      trackBehavior('atlas_collect', 'atlas', (res.species && res.species.id) || 'spot', {
        method: 'discover',
        first: !!(res && res.first)
      })
    } catch (e) {
      wx.hideLoading()
      wx.showToast({ title: '印记没有被读懂', icon: 'none' })
    }
  },

  onPullDownRefresh() {
    this.loadCatalog().finally(() => wx.stopPullDownRefresh())
  },

  onShareAppMessage() {
    const { unlocked, total } = this.data.stats || {}
    const title =
      total > 0
        ? `山海图鉴 · 已点亮 ${unlocked || 0}/${total}`
        : '山海图鉴 · 把山海带回家'
    // 分享封面：品牌封面，不截页面（页面上是个人收藏进度）
    return shareImagePayload(this, { title, path: '/subpackages/feature/collection/index' },
      () => renderBrandShareImage('#brandShareCanvas', this, { kicker: 'SHANHAI ATLAS', line: '山海图鉴 · 点亮你的自然收藏' })
        .then((p) => { if (p) this._shareImageUrl = p; return p }))
  },

  onShareTimeline() {
    return {
      title: '山海图鉴 · 把山海带回家',
      query: ''
    }
  }
})
