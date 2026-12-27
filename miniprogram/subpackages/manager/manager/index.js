// 店长/超管看板 hub（custom 导航 + page-edge-back）；功能模块见 workspace/index
const managerPageConfig = require('./managerPageConfig')
const { goManagerModule, TAB_TITLES } = require('./moduleRoutes')
const { goStaffConsole, canAccessManagerTab } = require('../utils/staffAuth')
const { leaveWorkbench: leaveWorkspace, fallbackLeaveWorkbench } = require('../utils/workspaceBack')
const hubNav = require('./hubNav')

const baseOnLoad = managerPageConfig.onLoad
const baseApplyWorkspaceRole = managerPageConfig.applyWorkspaceRole
const baseRefreshOpsSignals = managerPageConfig.refreshOpsSignals
const baseOnUnload = managerPageConfig.onUnload
const HUB_TODO_EMPTY = { total: 0, totalText: '0', items: [], any: false, failed: 0, waiting: false, clear: false }
const HUB_FAV_EDIT_CLOSED = { open: false, ids: [], selected: [], groups: [], full: false, count: 0, max: hubNav.FAV_MAX }
const HUB_CAT_EMPTY = { total: 0, search: false }

/** 本机常用：{ [workspaceRole]: [入口 id] }，与 2026-09-30 首版同一个 key、同一形状（旧数据原样可读） */
function readFavStore() {
  try {
    const v = wx.getStorageSync(hubNav.FAV_STORAGE_KEY)
    return v && typeof v === 'object' ? v : {}
  } catch (e) {
    return {}
  }
}

/** 已保存（含保存为空）用保存值，否则按角色默认 */
function loadFavIds(role, menu) {
  const saved = readFavStore()[role]
  if (Array.isArray(saved)) return hubNav.normalizeFavs(saved, menu)
  return hubNav.defaultFavs(role, menu)
}

/** 编辑面板保存：先归一化（映射 / 权限 / 上限）再按角色写回，其它角色的保存值原样保留 */
function persistFavs(page, ids) {
  const clean = hubNav.normalizeFavs(ids, page.data.menu)
  const store = readFavStore()
  store[page.data.workspaceRole || 'unknown'] = clean
  try {
    wx.setStorageSync(hubNav.FAV_STORAGE_KEY, store)
  } catch (err) {
    return null
  }
  return clean
}

/** 本机记住的分类收起状态（不分角色）；读失败 = 全部展开 */
function readCollapsed() {
  try {
    return hubNav.normalizeCollapsed(wx.getStorageSync(hubNav.COLLAPSE_STORAGE_KEY))
  } catch (e) {
    return {}
  }
}

function persistCollapsed(page, collapsed) {
  const clean = hubNav.normalizeCollapsed(collapsed)
  try {
    wx.setStorageSync(hubNav.COLLAPSE_STORAGE_KEY, clean)
  } catch (err) { /* 只影响下次进来是否记得，不打断当前操作 */ }
  page.setData({ hubCollapsed: clean, hubAllCollapsed: hubNav.allCollapsed(clean, page.data.hubSec) })
}

function queryExtras(options) {
  const o = options || {}
  const parts = []
  Object.keys(o).forEach((k) => {
    if (k === 'tab' || k === 'title' || k === 'curTab') return
    parts.push(`${encodeURIComponent(k)}=${encodeURIComponent(o[k])}`)
  })
  return parts.join('&')
}

function redirectEmbeddedModule(page, options) {
  const tab = page.data.curTab
  if (!tab || tab === 0) return false
  const title = page.data.pageTitle || TAB_TITLES[tab] || '管理'
  const extra = queryExtras(options)
  page.setData({ curTab: 0, pageTitle: '' })
  goManagerModule(tab, title, extra)
  return true
}

Page({
  ...managerPageConfig,

  async onLoad(options) {
    this.setData({
      hubSec: {},
      hubTodo: HUB_TODO_EMPTY,
      hubFav: [],
      hubFavEdit: HUB_FAV_EDIT_CLOSED,
      hubCat: HUB_CAT_EMPTY,
      hubSecMeta: {},
      hubKitBadge: {},
      hubCollapsed: {},
      hubAllCollapsed: false,
      hubQuery: '',
      hubFound: []
    })
    await baseOnLoad.call(this, options)
    redirectEmbeddedModule(this, options)
  },

  applyWorkspaceRole(role) {
    baseApplyWorkspaceRole.call(this, role)
    this._favIds = loadFavIds(this.data.workspaceRole, this.data.menu)
    const view = hubNav.buildHubView(this._favIds, this.data)
    const collapsed = readCollapsed()
    this.setData({ ...view, hubCollapsed: collapsed, hubAllCollapsed: hubNav.allCollapsed(collapsed, view.hubSec), hubQuery: '', hubFound: [] })
  },

  onUnload() {
    clearTimeout(this._opsTimer)
    baseOnUnload.call(this)
  },

  /** 角标计数每次变化后都会走这里。一轮刷新有十几路计数先后到，100 毫秒内的合成一次重绘 */
  refreshOpsSignals() {
    if (this._opsTimer) return
    this._opsTimer = setTimeout(() => {
      this._opsTimer = null
      this.renderOpsSignals()
    }, 100)
  },

  /** 汇总经营信号、顶部待办条、常用与宫格角标 */
  renderOpsSignals() {
    baseRefreshOpsSignals.call(this)
    const patch = { hubTodo: hubNav.buildTodos(this.data), hubFav: hubNav.buildFavView(this._favIds || [], this.data), hubSecMeta: hubNav.buildSecMeta(this.data), hubKitBadge: hubNav.buildKitBadges(this.data) }
    if (this.data.hubQuery) patch.hubFound = hubNav.searchEntries(this.data.hubQuery, this.data)
    this.setData(patch)
  },

  /* ── 我的常用 ── */
  onHubFav(e) {
    const ds = (e && e.currentTarget && e.currentTarget.dataset) || {}
    const entry = hubNav.findEntry(String(ds.id || ''))
    // 搜索结果可能直接是组合里的子功能：按子功能自己的权限判，再走它的原入口
    const child = entry && entry.kit && ds.child ? hubNav.visibleChildren(hubNav.findKit(entry.kit), this.data.menu).find((c) => c.id === ds.child) : null
    if (child) {
      hubNav.invokeItem(this, child)
      return
    }
    if (!entry || !entry.keys.some((k) => this.data.menu && this.data.menu[k])) {
      if (typeof this.showHubTip === 'function') this.showHubTip('无此功能权限', 'warn')
      return
    }
    hubNav.invokeItem(this, entry)
  },

  openFavEditor() {
    wx.vibrateShort({ type: 'light' })
    this.setData({ hubFavEdit: hubNav.buildFavEditor(this._favIds || [], this.data.menu) })
  },

  onFavToggle(e) {
    const id = String((e && e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.id) || '')
    const cur = this.data.hubFavEdit.ids || []
    if (cur.indexOf(id) === -1 && cur.length >= hubNav.FAV_MAX) {
      if (typeof this.showHubTip === 'function') this.showHubTip(`常用最多 ${hubNav.FAV_MAX} 个，先移除一个`, 'warn')
      return
    }
    this.setData({ hubFavEdit: hubNav.buildFavEditor(hubNav.toggleFav(cur, id), this.data.menu) })
  },

  onFavMove(e) {
    const ds = (e && e.currentTarget && e.currentTarget.dataset) || {}
    const ids = hubNav.moveFav(this.data.hubFavEdit.ids || [], String(ds.id || ''), ds.dir === 'up' ? 'up' : 'down')
    this.setData({ hubFavEdit: hubNav.buildFavEditor(ids, this.data.menu) })
  },

  onFavReset() {
    this.setData({ hubFavEdit: hubNav.buildFavEditor(hubNav.defaultFavs(this.data.workspaceRole, this.data.menu), this.data.menu) })
  },

  onFavSave() {
    const ids = persistFavs(this, this.data.hubFavEdit.ids || [])
    if (!ids) {
      if (typeof this.showHubTip === 'function') this.showHubTip('常用保存失败，请重试', 'warn')
      return
    }
    this._favIds = ids
    this.setData({ hubFavEdit: HUB_FAV_EDIT_CLOSED, ...hubNav.buildHubView(ids, this.data) })
  },

  /* ── 全部功能：分类收起 / 展开 + 搜索 ── */
  onHubCollapse(e) {
    const id = String((e && e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.sec) || '')
    if (!id || !this.data.hubSec[id]) return
    const next = { ...this.data.hubCollapsed }
    if (next[id]) delete next[id]
    else next[id] = true
    persistCollapsed(this, next)
  },

  onHubCollapseAll() {
    persistCollapsed(this, hubNav.toggleAllCollapsed(this.data.hubCollapsed, this.data.hubSec))
  },

  onHubSearch(e) {
    const q = String((e && e.detail && e.detail.value) || '').slice(0, 20)
    this.setData({ hubQuery: q, hubFound: hubNav.searchEntries(q, this.data) })
  },

  /**
   * 组合入口（2026-11-26 归并）：一枚磁贴 → 组合页逐条平铺子功能。组合页按本页 menu 过滤、点子功能时调本页的原 handler
   * （hubNav.invokeItem），所以权限门禁 / 订阅授权与原磁贴完全一致。
   */
  openHubKitPage(e) {
    const kit = String((e && e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.kit) || '')
    if (!kit || !hubNav.findKit(kit)) return
    // 当前角色只看得到一个子功能：直接进，不让人多点一页
    const own = hubNav.visibleChildren(hubNav.findKit(kit), this.data.menu)
    if (own.length === 1) {
      hubNav.invokeItem(this, own[0])
      return
    }
    wx.vibrateShort({ type: 'light' })
    wx.navigateTo({ url: '/subpackages/manager/group/index?kit=' + kit })
  },

  onHubSearchClear() {
    this.setData({ hubQuery: '', hubFound: [] })
  },

  closeFavEditor() {
    if (this.data.hubFavEdit && this.data.hubFavEdit.open) this.setData({ hubFavEdit: HUB_FAV_EDIT_CLOSED })
  },

  onHubTodo(e) {
    const id = String((e && e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.id) || '')
    hubNav.invokeItem(this, hubNav.findTodo(id))
  },

  switchTab(e) {
    wx.vibrateShort({ type: 'light' })
    const idx = parseInt(e.currentTarget.dataset.idx, 10)
    const title = e.currentTarget.dataset.title || TAB_TITLES[idx] || ''
    if (idx === 3) {
      goStaffConsole()
      return
    }
    if (!canAccessManagerTab(this.data.workspaceRole, idx)) {
      if (typeof this.showHubTip === 'function') this.showHubTip('无此功能权限', 'warn')
      else wx.showToast({ title: '无此功能权限', icon: 'none' })
      return
    }
    if (idx === 8) this._hubStatsAt = 0 // 账本里可能补录营收，回来时重算
    goManagerModule(idx, title)
  },

  backToDashboard() {
    wx.navigateBack({
      fail: () => wx.switchTab({ url: '/pages/user/index' })
    })
  },

  onWorkspaceBack() {
    if (this.data.showCommentReplyModal) return true
    if (this.data.hubFavEdit && this.data.hubFavEdit.open) {
      this.closeFavEditor()
      return true
    }
    this.leaveWorkbench()
    return true
  },

  leaveWorkbench() {
    if (this.data.showCommentReplyModal) return
    leaveWorkspace({ fallbackUrl: '/pages/index/index' })
  },

  fallbackLeaveWorkbench() {
    fallbackLeaveWorkbench('/pages/index/index')
  },

  onBackPress() {
    if (this.data.showCommentReplyModal) return false
    return false
  }
})
