const { guardManagerPage } = require('../../../utils/managerAuth')
const {
  guardArtisanWorkspace,
  hasPermission,
  roleHasStored,
  goArtisanProductCreate,
  goArtisanConcept,
  WORKSPACE_SPECIMEN_ARTISAN
} = require('../utils/staffAuth')
const { petNeedsAccept, plateNeedsMe, buildTodoView } = require('../utils/artisanTodos')
const { call: callPlates } = require('../utils/plateApi')
// 工作通知声音（#29）：标本师工作台的「新增待办」播报
const workNoticeCatalog = require('../utils/workNoticeCatalog')
const workNoticeVoice = require('../utils/workNoticeVoice')

function jobPreviewRows(list, limit) {
  const rows = Array.isArray(list) ? list : []
  const active = rows.filter((item) => item && item.productionStatus !== 'shipped')
  return active.slice(0, limit || 3)
}

/** 云函数回了 success 才算读到；其余一律当失败抛出 */
async function callOk(name, data) {
  const res = await wx.cloud.callFunction({ name, data })
  const result = (res && res.result) || {}
  if (!result.success) throw new Error(result.msg || `${name} 读取失败`)
  return result
}

const int = (v) => Number(v) || 0

Page({
  data: {
    ready: false,
    roleText: '标本师',
    staffName: '',
    artisanDisplayName: '',
    canProducts: false,
    canProfile: false,
    canWorks: false,
    canPayslip: false,
    canAttendance: false,
    canConcept: false,
    canPlates: false,
    // 需求 14：伴宠工单入口。可见性只看能力；实际列表由服务端按 openid 反查决定
    canPetOrders: false,
    petOrderTodo: 0,
    plateTodo: 0,
    commissionNet: 0,
    commissionLoaded: false,
    todo: { items: [], total: 0, failed: 0, waiting: true, clear: false },
    worksLoaded: false,
    workTotal: 0,
    workOnShelf: 0,
    workPendingShelf: 0,
    workRejected: 0,
    jobPendingMake: 0,
    jobInProgress: 0,
    jobPendingShip: 0,
    depositTodo: 0,
    depositPaidCount: 0,
    depositBalanceCount: 0,
    depositPreview: [],
    jobPreview: []
  },

  onLoad() {
    this.bootstrap()
  },

  onShow() {
    if (!this.data.ready) return
    this.applyCachedProfileName()
    this.refreshHomeStats()
  },

  onPullDownRefresh() {
    Promise.resolve(this.refreshHomeStats()).finally(() => wx.stopPullDownRefresh())
  },

  applyCachedProfileName() {
    try {
      const cached = String(wx.getStorageSync('artisan_profile_name') || '').trim()
      if (cached) this.setData({ artisanDisplayName: cached })
    } catch (e) { /* ignore */ }
  },

  async refreshProfileName() {
    this.applyCachedProfileName()
    try {
      const prof = await wx.cloud.callFunction({
        name: 'manageStaff',
        data: { action: 'getArtisanProfile' }
      })
      const p = (prof.result && prof.result.profile) || {}
      const displayName = String(p.name || '').trim()
      if (displayName) {
        this.setData({ artisanDisplayName: displayName })
        try { wx.setStorageSync('artisan_profile_name', displayName) } catch (e) { /* ignore */ }
      }
      if (p.framerId) {
        try { wx.setStorageSync('artisan_profile_id', p.framerId) } catch (e) { /* ignore */ }
      }
      return p
    } catch (e) {
      console.warn('artisan home profile', e)
      return {}
    }
  },

  /**
   * 首页计数：各路各自读、各自上屏，慢的一路不拖住别的；失败只影响自己那一项。
   * 刷新期间保留上次的数，不闪「—」。
   */
  refreshHomeStats() {
    if (this._statsInflight) return this._statsInflight
    const { canProducts, canWorks, canPetOrders, canPlates, canPayslip } = this.data
    const hasDesk = canProducts || canWorks || canPetOrders
    const profile = this.refreshProfileName()
    if (canPayslip) this.refreshCommissionSummary()

    const loaders = {}
    if (hasDesk) {
      // 作品与定金按标本师档案取，要等档案；其余三路不等
      loaders.works = () => profile.then((p) => this.loadWorks((p && p.framerId) || ''))
      loaders.deposits = () => profile.then((p) => this.loadDeposits((p && p.framerId) || ''))
    }
    if (canWorks) loaders.jobs = () => this.loadJobs()
    if (canPetOrders) loaders.pet = () => this.loadPetTodo()
    if (canPlates) loaders.plates = () => this.loadPlateTodo()

    const keys = Object.keys(loaders)
    const prev = this._todoState || {}
    this._everOk = this._everOk || {}
    this._todoState = {}
    // 上一轮读到过的先沿用，避免每次回到首页都闪一下「正在读取」
    keys.forEach((k) => { this._todoState[k] = prev[k] === 'ok' ? 'ok' : undefined })

    const run = Promise.all(keys.map(async (k) => {
      try {
        this.setData(await loaders[k]())
        this._todoState[k] = 'ok'
        this._everOk[k] = true
      } catch (e) {
        console.warn('artisan home', k, e)
        this._todoState[k] = 'fail'
      }
      this.renderTodo()
    })).then(() => {
      this._statsInflight = null
      this.renderTodo()
      // 各路都有结果后才判断声音：半截计数会被误判成「新增」（#29）
      this.syncWorkNoticeVoice()
    })
    this._statsInflight = run
    return run
  },

  renderTodo() {
    this.setData({ todo: buildTodoView(this.data, this._todoState) })
  },

  retryStats() {
    wx.vibrateShort({ type: 'light' })
    this.refreshHomeStats()
  },

  async loadWorks(framerId) {
    const result = await callOk('manageProducts', {
      action: 'list',
      mineOnly: true,
      framerId,
      linkBackfill: true,
      page: 1,
      pageSize: 1,
      sortBy: 'new'
    })
    const shelf = result.shelfCounts || {}
    return {
      worksLoaded: true,
      workTotal: int(shelf.all != null ? shelf.all : result.total),
      workOnShelf: int(shelf.on),
      workPendingShelf: int(shelf.pending),
      workRejected: int(shelf.rejected)
    }
  },

  async loadJobs() {
    const result = await callOk('managerShipOrder', { action: 'listArtisanWorkOrders' })
    const counts = result.counts || {}
    return {
      jobPendingMake: int(counts.pendingMake),
      jobInProgress: int(counts.inProgress),
      jobPendingShip: int(counts.pendingShip),
      jobPreview: jobPreviewRows(result.list, 3)
    }
  },

  async loadDeposits(framerId) {
    const result = await callOk('manageDeposit', { action: 'listArtisanDeposits', framerId, limit: 20 })
    const counts = result.counts || {}
    const depositPaidCount = int(counts.deposit_paid)
    const depositBalanceCount = int(counts.awaiting_balance)
    return {
      depositPaidCount,
      depositBalanceCount,
      depositTodo: int(result.todoTotal) || (depositPaidCount + depositBalanceCount),
      depositPreview: (Array.isArray(result.list) ? result.list : []).slice(0, 3).map((row) => ({
        ...row,
        previewMeta:
          row.status === 'awaiting_balance'
            ? (row.balanceDueLabel ? `待尾款 · 截止 ${row.balanceDueLabel}` : '待尾款')
            : '已付定金 · 待上架'
      }))
    }
  },

  /** 需求 14：伴宠工单（服务端按 openid 反查指派给自己的）；已谢绝 / 取消 / 完成的不算待接单 */
  async loadPetTodo() {
    const result = await callOk('petMemorialOrder', { action: 'listArtisan' })
    return { petOrderTodo: (result.list || []).filter(petNeedsAccept).length }
  },

  async loadPlateTodo() {
    const { list } = await callPlates('mine')
    return { plateTodo: (list || []).filter(plateNeedsMe).length }
  },

  /**
   * 工作通知声音（#29）：标本师工作台的待办快照 → 只播新增。
   * 该页固定按标本师口径播报（页面上呈现的就是标本师的待办）。
   */
  syncWorkNoticeVoice() {
    try {
      const snapshot = workNoticeCatalog.buildSnapshot(this.data, workNoticeCatalog.ROLE.SPECIMEN_ARTISAN)
      // 从没读到过的那几路不参与：把 0 记成基线，下次读到会误播「有新的」
      const from = { jobPendingMake: 'jobs', jobPendingShip: 'jobs', workPendingShelf: 'works', petOrderTodo: 'pet', depositTodo: 'deposits' }
      Object.keys(snapshot).forEach((type) => {
        const src = from[(workNoticeCatalog.getType(type) || {}).source]
        if (src && !(this._everOk || {})[src]) delete snapshot[type]
      })
      const res = workNoticeVoice.announce(snapshot, workNoticeCatalog.ROLE.SPECIMEN_ARTISAN)
      if (res && res.announced && res.announced.length) this._lastVoiceAnnounced = res.announced
      return res
    } catch (e) {
      console.warn('artisan syncWorkNoticeVoice', e)
      return { announced: [], reason: 'error' }
    }
  },

  async bootstrap() {
    try {
      if (!guardManagerPage()) return
      const role = await guardArtisanWorkspace()
      if (!role) return

      const isArtisan = role.workspaceRole === WORKSPACE_SPECIMEN_ARTISAN
      const artisanRole = roleHasStored(role, 'specimen_artisan') || roleHasStored(role, 'super_admin')
      this.setData({
        ready: true,
        roleText: isArtisan ? '标本师' : (role.isSuperAdmin ? '超管' : '店长'),
        staffName: role.name || '',
        canProducts: hasPermission(role, 'manageProducts') || artisanRole,
        canProfile: hasPermission(role, 'manageArtisanProfile') || artisanRole,
        canWorks:
          hasPermission(role, 'manageArtisanWorks') ||
          hasPermission(role, 'manageProducts') ||
          artisanRole,
        canPayslip: hasPermission(role, 'viewPayslip') || artisanRole,
        canAttendance: hasPermission(role, 'staffAttendance') || artisanRole,
        canConcept:
          roleHasStored(role, 'super_admin') ||
          roleHasStored(role, 'specimen_artisan') ||
          hasPermission(role, 'manageProducts'),
        canPlates: artisanRole,
        canPetOrders:
          artisanRole ||
          hasPermission(role, 'manageArtisanWorks') ||
          hasPermission(role, 'manageProducts')
      })
      this.applyCachedProfileName()
      this.refreshHomeStats()
    } catch (e) {
      console.warn('artisan bootstrap', e)
      wx.showToast({ title: '工作台加载失败', icon: 'none' })
      setTimeout(() => {
        wx.navigateBack({ fail: () => wx.switchTab({ url: '/pages/user/index' }) })
      }, 400)
    }
  },

  async refreshCommissionSummary() {
    try {
      const res = await wx.cloud.callFunction({
        name: 'manageArtisanCommission',
        data: { action: 'getSummary' }
      })
      const result = (res && res.result) || {}
      if (!result.success) return
      const summary = result.summary || {}
      this.setData({
        commissionNet: Number(summary.netAmount) || 0,
        commissionLoaded: true
      })
    } catch (e) {
      console.warn('artisan commission summary', e)
    }
  },

  /** 今日待办：每格走各自的原入口（带筛选） */
  onTodo(e) {
    const ds = (e && e.currentTarget && e.currentTarget.dataset) || {}
    const map = { goPetOrders: 1, goJobs: 1, goPlates: 1, goDeposit: 1, goWorks: 1 }
    if (map[ds.tap]) this[ds.tap](e)
  },

  goUpload() {
    if (!this.data.canProducts) {
      wx.showToast({ title: '无上传藏品权限', icon: 'none' })
      return
    }
    wx.vibrateShort({ type: 'light' })
    goArtisanProductCreate()
  },

  goPlates() {
    wx.navigateTo({ url: '/subpackages/b2bdesk/artisan/plates/index' })
  },

  goWorks(e) {
    if (!this.data.canWorks) {
      wx.showToast({ title: '无作品维护权限', icon: 'none' })
      return
    }
    wx.vibrateShort({ type: 'light' })
    const filter = String((e && e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.filter) || '')
    const q = filter ? `?filter=${encodeURIComponent(filter)}` : ''
    wx.navigateTo({
      url: `/subpackages/b2bdesk/artisan/works/index${q}`,
      fail: () => wx.showToast({ title: '页面暂不可用', icon: 'none' })
    })
  },

  goJobs(e) {
    if (!this.data.canWorks) {
      wx.showToast({ title: '无工单权限', icon: 'none' })
      return
    }
    wx.vibrateShort({ type: 'light' })
    const filter = String((e && e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.filter) || '')
    const q = filter
      ? `?mode=jobs&filter=${encodeURIComponent(filter)}`
      : '?mode=jobs'
    wx.navigateTo({
      url: `/subpackages/b2bdesk/artisan/works/index${q}`,
      fail: () => wx.showToast({ title: '页面暂不可用', icon: 'none' })
    })
  },

  /**
   * 需求 14：进入「伴宠工单」。入口本身也顺带攒一次工单类服务通知额度
   * （必须在用户点击的同步栈内调用，故放在这里而不是 onShow）。
   */
  goPetOrders() {
    if (!this.data.canPetOrders) {
      wx.showToast({ title: '无伴宠工单权限', icon: 'none' })
      return
    }
    wx.vibrateShort({ type: 'light' })
    try {
      const { requestStaffAllSubscribe } = require('../../../utils/staffOrderSubscribe')
      requestStaffAllSubscribe().catch(() => null)
    } catch (e) { /* 授权失败不影响跳转 */ }
    wx.navigateTo({
      url: '/subpackages/b2bdesk/artisan/pet/index',
      fail: () => wx.showToast({ title: '页面暂不可用', icon: 'none' })
    })
  },

  goDeposit(e) {
    wx.vibrateShort({ type: 'light' })
    const pid = String((e && e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.pid) || '')
    if (pid) {
      wx.navigateTo({
        url: `/subpackages/manager/manager/workspace/index?tab=1&productTab=list&productId=${pid}`,
        fail: () => {
          wx.navigateTo({
            url: '/subpackages/manager/deposit-ops/index',
            fail: () => wx.showToast({ title: '请到藏品库处理', icon: 'none' })
          })
        }
      })
      return
    }
    wx.navigateTo({
      url: '/subpackages/manager/deposit-ops/index',
      fail: () => this.goWorks({ currentTarget: { dataset: { filter: 'pending' } } })
    })
  },

  goProfile() {
    if (!this.data.canProfile) {
      wx.showToast({ title: '无个人主页权限', icon: 'none' })
      return
    }
    wx.vibrateShort({ type: 'light' })
    wx.navigateTo({
      url: '/subpackages/b2bdesk/artisan/profile/index',
      fail: () => wx.showToast({ title: '页面暂不可用', icon: 'none' })
    })
  },

  goPayslip() {
    if (!this.data.canPayslip) {
      wx.showToast({ title: '暂无工资条权限', icon: 'none' })
      return
    }
    wx.vibrateShort({ type: 'light' })
    wx.navigateTo({
      url: '/subpackages/manager/payslip/index?workspace=artisan',
      fail: () => wx.showToast({ title: '页面暂不可用', icon: 'none' })
    })
  },

  goCommission() {
    if (!this.data.canPayslip) {
      wx.showToast({ title: '暂无提成查看权限', icon: 'none' })
      return
    }
    wx.vibrateShort({ type: 'light' })
    wx.navigateTo({
      url: '/subpackages/b2bdesk/artisan/commission/index',
      fail: () => wx.showToast({ title: '页面暂不可用', icon: 'none' })
    })
  },

  goAttendance() {
    if (!this.data.canAttendance) {
      wx.showToast({ title: '暂无考勤权限', icon: 'none' })
      return
    }
    wx.vibrateShort({ type: 'light' })
    wx.navigateTo({
      url: '/subpackages/extra/staff/attendance/index',
      fail: () => wx.showToast({ title: '考勤页暂不可用', icon: 'none' })
    })
  },

  goConcept() {
    if (!this.data.canConcept) {
      wx.showToast({ title: '暂无概念生成权限', icon: 'none' })
      return
    }
    wx.vibrateShort({ type: 'light' })
    goArtisanConcept()
  }
})
