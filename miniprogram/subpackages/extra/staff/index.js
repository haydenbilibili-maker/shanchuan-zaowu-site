/**
 * 店员工作台 — 现场服务入口（按职责分组，不复制超管九宫格）
 */
const { hasPermission } = require('../utils/staffAuth')
const { openWorkspaceMemberScan } = require('../utils/memberScan')
const { initStaffStores, applyStoreChange } = require('./utils/pageSetup')
const { loadBookingQueue } = require('./utils/bookingQueue')

const db = wx.cloud.database()

const FIELD = '/subpackages/extra/staff/field/index'
const REFRESH_GAP = 3000

/** 待审批排在现场服务之后：店长进来先看有没有人在等自己 */
const SCENE_GROUPS = [
  {
    key: 'onsite',
    title: '现场服务',
    en: 'ON-SITE',
    items: [
      {
        key: 'verify',
        title: '核销验票',
        icon: '/assets/icons/qrcode.png',
        path: `${FIELD}?tab=verify`,
        anyOf: ['verifyBooking', 'verifyMemberPass', 'verifyStoreCoupon', 'verifyGiftPickup']
      },
      {
        key: 'grant',
        title: '消费赠分',
        icon: '/assets/icons/coin_gold.png',
        path: `${FIELD}?tab=grant`,
        permission: 'grantStorePoints'
      },
      {
        key: 'visit',
        title: '到店签到',
        icon: '/assets/icons/checkin.png',
        path: `${FIELD}?tab=visit`,
        anyOf: ['viewStoreVisits', 'grantStorePoints', 'verifyBooking', 'verifyStoreCoupon', 'verifyGiftPickup'],
        staffFallback: true
      },
      {
        key: 'records',
        title: '赠分流水',
        icon: '/assets/icons/list.png',
        path: `${FIELD}?tab=records`,
        anyOf: ['viewOwnRecords', 'grantStorePoints', 'revokeStorePoints']
      }
    ]
  },
  {
    key: 'review',
    title: '待我审批',
    en: 'APPROVAL',
    items: [
      {
        key: 'reimburseReview',
        title: '报销审批',
        icon: '/subpackages/manager/assets/icons/edit.png',
        path: '/subpackages/extra/staff/reimburse-review/index',
        permission: 'reimburseReview'
      },
      {
        key: 'leaveReview',
        title: '请假审批',
        icon: '/assets/icons/user.png',
        path: '/subpackages/extra/staff/leave-review/index',
        permission: 'leaveReview'
      }
    ]
  },
  {
    key: 'shift',
    title: '今日班次',
    en: 'SHIFT',
    items: [
      {
        key: 'attendance',
        title: '考勤打卡',
        icon: '/subpackages/manager/assets/icons/clock.png',
        path: '/subpackages/extra/staff/attendance/index',
        permission: 'staffAttendance'
      },
      {
        key: 'todos',
        title: '早晚清单',
        icon: '/assets/icons/done.png',
        path: '/subpackages/extra/staff/store-todos/index',
        permission: 'storeTodo'
      }
    ]
  },
  {
    key: 'hr',
    title: '我的人事',
    en: 'PERSONNEL',
    items: [
      {
        key: 'leave',
        title: '请假申请',
        icon: '/assets/icons/calendar_gold.png',
        path: '/subpackages/extra/staff/leave/index',
        permission: 'staffAttendance'
      },
      {
        key: 'reimburse',
        title: '报销申请',
        icon: '/assets/icons/pay.png',
        path: '/subpackages/extra/staff/reimbursements/index',
        permission: 'submitReimbursement'
      },
      {
        key: 'payslip',
        title: '工资条',
        icon: '/assets/icons/wallet_gold.png',
        path: '/subpackages/extra/staff/payslips/index',
        permission: 'viewPayslip'
      }
    ]
  }
]

async function callWorkspace(data) {
  const res = await wx.cloud.callFunction({ name: 'manageStaffWorkspace', data })
  const result = (res && res.result) || {}
  // 云端读库失败时回 success + fallback + 空数据：按「没读到」处理，不当成 0
  if (!result.success || result.fallback) throw new Error(result.msg || 'manageStaffWorkspace')
  return result
}

/** 打卡格子上的一句状态 */
function clockNote(r) {
  if (r.onLeave) return '今日请假'
  if (r.canClockOut) return '已上班'
  return (r.today || []).length ? '已下班' : '未打卡'
}

function sceneVisible(role, scene) {
  if (scene.permission) return hasPermission(role, scene.permission)
  const keys = scene.anyOf || []
  if (keys.some((p) => hasPermission(role, p))) return true
  return !!(scene.staffFallback && role && role.isStaff)
}

/** 与现场服务主 CTA 一致：任一核销 / 赠分权限即可扫码入口 */
const SCAN_CTA_PERMS = [
  'verifyMemberPass',
  'verifyBooking',
  'verifyStoreCoupon',
  'verifyGiftPickup',
  'verifyOrderPickup',
  'grantStorePoints'
]

function canShowScanCta(role) {
  if (!role) return false
  if (role.isSuperAdmin || role.isManager) return true
  return SCAN_CTA_PERMS.some((p) => hasPermission(role, p))
}

/** 时段问候：逐字沿用店长首页 managerPageConfig.greetByHour 的分段（跨分包不能 require） */
function greetWordByHour(hour) {
  const h = Number(hour)
  if (!Number.isFinite(h)) return '你好'
  if (h >= 5 && h < 9) return '早安'
  if (h >= 9 && h < 12) return '上午好'
  if (h >= 12 && h < 14) return '午安'
  if (h >= 14 && h < 18) return '下午好'
  if (h >= 18 && h < 23) return '晚上好'
  return '夜深了'
}

Page({
  data: {
    ready: false,
    roleText: '',
    staffName: '',
    greetWord: '',
    storeOptions: [],
    storeNames: [],
    storeIndex: 0,
    storeId: '',
    storeName: '',
    bootError: '',
    failCount: 0,
    groups: [],
    hasScenes: false,
    showScanCta: false
  },

  onLoad() {
    return this.boot()
  },

  async boot() {
    this.setData({ bootError: '' })
    try {
      const setup = await initStaffStores('staff')
      if (!setup) return
      this._role = setup.role
      this._state = {}
      const groups = this.buildGroups(setup.role)
      this.setData({
        ready: true,
        roleText: setup.roleText,
        staffName: setup.staffName,
        // 工作台问候（2026-10-18 方向池 ★）：按时段一句，与店长首页 greetByHour 同口径
        greetWord: greetWordByHour(new Date().getHours()),
        storeOptions: setup.storeOptions,
        storeNames: setup.storeNames,
        storeIndex: setup.storeIndex,
        storeId: setup.storeId,
        storeName: setup.storeName,
        groups,
        hasScenes: groups.some((g) => g.items && g.items.length),
        showScanCta: canShowScanCta(setup.role)
      })
      this.loadBadges({ force: true })
    } catch (e) {
      console.warn('staff hub boot', e)
      this.setData({ bootError: '工作台没有打开，请重试' })
    }
  },

  buildGroups(role) {
    const state = this._state || {}
    return SCENE_GROUPS.map((group) => ({
      key: group.key,
      title: group.title,
      en: group.en,
      items: group.items.filter((s) => sceneVisible(role, s)).map((s) => {
        const cur = state[s.key] || {}
        const n = Number(cur.count) || 0
        return {
          key: s.key,
          title: s.title,
          icon: s.icon,
          path: s.path,
          note: cur.note || '',
          badge: n > 99 ? '99+' : (n > 0 ? String(n) : '')
        }
      })
    })).filter((g) => g.items.length)
  },

  /** 各项同时读；读不到的保留上次的值并在页面上说明，不显示成 0 */
  async loadBadges({ force = false } = {}) {
    const role = this._role
    if (!role) return
    if (!force && Date.now() - (this._badgeAt || 0) < REFRESH_GAP) return
    this._badgeAt = Date.now()
    const seq = (this._badgeSeq || 0) + 1
    this._badgeSeq = seq
    const storeId = this.data.storeId || ''
    const jobs = []
    if (hasPermission(role, 'verifyBooking')) {
      jobs.push(['verify', () => loadBookingQueue(db, storeId, { todayOnly: true })
        .then((q) => ({ count: q.todayCount, note: q.todayCount ? '今日预约' : '' }))])
    }
    if (hasPermission(role, 'reimburseReview')) {
      jobs.push(['reimburseReview', () => callWorkspace({ action: 'reimbursePendingList', limit: 30 })
        .then((r) => ({ count: (r.list || []).length }))])
    }
    if (hasPermission(role, 'leaveReview')) {
      jobs.push(['leaveReview', () => callWorkspace({ action: 'leavePendingList', limit: 30 })
        .then((r) => ({ count: (r.list || []).length }))])
    }
    if (storeId && hasPermission(role, 'staffAttendance')) {
      jobs.push(['attendance', () => callWorkspace({ action: 'attendanceToday', storeId })
        .then((r) => ({ note: clockNote(r) }))])
    }
    if (storeId && hasPermission(role, 'storeTodo')) {
      const evening = new Date().getHours() >= 15
      jobs.push(['todos', () => callWorkspace({ action: 'todoGet', storeId, shift: evening ? 'evening' : 'morning' })
        .then((r) => {
          const p = r.progress || {}
          return { note: p.total ? `${evening ? '晚班' : '早班'} ${p.done || 0}/${p.total}` : '' }
        })])
    }
    let failCount = 0
    await Promise.all(jobs.map(async ([key, run]) => {
      try {
        const next = await run()
        if (seq === this._badgeSeq) this._state[key] = next
      } catch (e) {
        failCount += 1
        console.warn('staff hub', key, e)
      }
    }))
    if (seq !== this._badgeSeq) return
    this.setData({ groups: this.buildGroups(role), failCount })
  },

  retryBadges() {
    this.loadBadges({ force: true })
  },

  onStoreChange(e) {
    const index = parseInt(e.detail.value, 10) || 0
    applyStoreChange(this, index)
    // 换店后，跟门店走的几项先清掉，免得把上一家的数字当成这一家的
    ;['verify', 'attendance', 'todos'].forEach((k) => { delete this._state[k] })
    this.setData({ groups: this.buildGroups(this._role) })
    this.loadBadges({ force: true })
  },

  openScene(e) {
    const path = String((e.currentTarget.dataset && e.currentTarget.dataset.path) || '').trim()
    if (!path) {
      wx.showToast({ title: '页面暂不可用', icon: 'none' })
      return
    }
    const qs = `storeId=${encodeURIComponent(this.data.storeId || '')}&storeName=${encodeURIComponent(this.data.storeName || '')}`
    const url = path.indexOf('?') >= 0 ? `${path}&${qs}` : `${path}?${qs}`
    wx.navigateTo({
      url,
      fail: () => wx.showToast({ title: '页面暂不可用', icon: 'none' })
    })
  },

  /** 首屏主 CTA：立刻开相机；成功后再进现场服务复用解析/核销 */
  goScanMember() {
    const role = this._role
    if (!canShowScanCta(role)) {
      wx.showToast({ title: '无扫码核销权限', icon: 'none' })
      return
    }
    // 缺 verifyOrderPickup 会让「只授自取核销」的店员被误判进「消费赠分」tab，
    // 进而被 field 页拒绝「消费赠分只认会员码」，扫码后无法交付自取单
    const canVerifyAny = ['verifyMemberPass', 'verifyBooking', 'verifyStoreCoupon', 'verifyGiftPickup', 'verifyOrderPickup']
      .some((p) => hasPermission(role, p))
    const tab = (canVerifyAny || role.isSuperAdmin || role.isManager) ? 'verify' : 'grant'
    openWorkspaceMemberScan({
      purpose: tab === 'grant' ? 'grant' : 'verify',
      tab,
      storeId: this.data.storeId || '',
      storeName: this.data.storeName || '',
      fieldPath: FIELD
    })
  },

  onShow() {
    if (this.data.ready) this.loadBadges()
  },

  onPullDownRefresh() {
    const job = this.data.ready ? this.loadBadges({ force: true }) : this.boot()
    job.finally(() => wx.stopPullDownRefresh())
  }
})
