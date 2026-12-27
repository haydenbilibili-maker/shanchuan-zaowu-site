const { formatCloudFnError } = require('../../utils/memberScan')
const { openAppModal } = require('../../../../utils/appModal')
const {
  initStaffStores,
  applyStoreChange,
  formatTime,
  statusTextLeave,
  resolveStoreFromQuery
} = require('../utils/pageSetup')
const { buildSpan } = require('./leaveSpan')
const { guardLeave } = require('../../../../utils/util')

const DEFAULT_LEAVE_TYPES = [
  { key: 'personal', label: '事假' },
  { key: 'sick', label: '病假' },
  { key: 'annual', label: '年假' },
  { key: 'comp', label: '调休' },
  { key: 'other', label: '其他' }
]

function todayKey() {
  const d = new Date()
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

function calcDurationHours(startDate, startTime, endDate, endTime) {
  const s = new Date(`${startDate}T${startTime || '00:00'}:00`)
  const e = new Date(`${endDate}T${endTime || '23:59'}:00`)
  if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime()) || e <= s) return 0
  return Math.round(((e - s) / 3600000) * 10) / 10
}

function durationLabel(hours) {
  const h = Number(hours) || 0
  if (h <= 0) return '—'
  const days = Math.floor(h / 24)
  const rem = Math.round((h - days * 24) * 10) / 10
  if (days > 0 && rem > 0) return `${days} 天 ${rem} 小时`
  if (days > 0) return `${days} 天`
  return `${h} 小时`
}

Page({
  data: {
    ready: false,
    bootError: '',
    storeOptions: [],
    storeNames: [],
    storeIndex: 0,
    storeId: '',
    storeName: '',
    leaveTypes: DEFAULT_LEAVE_TYPES,
    leaveTypeLabels: DEFAULT_LEAVE_TYPES.map((t) => t.label),
    leaveTypeIndex: 0,
    form: {
      startDate: '',
      startTime: '09:00',
      endDate: '',
      endTime: '18:00',
      reason: ''
    },
    durationPreview: '—',
    /** 天数 + 日历条预览（leaveSpan.js）；起止无效时为 null */
    span: null,
    list: [],
    listLoaded: false,
    listError: false,
    submitting: false,
    cancellingId: ''
  },

  onLoad(options) {
    this._options = options
    return this.boot(options)
  },

  retryBoot() {
    return this.boot(this._options)
  },

  async boot(options) {
    this.setData({ bootError: '' })
    try {
      const setup = await initStaffStores('staff')
      if (!setup) return
      const store = resolveStoreFromQuery(options, setup)
      const key = todayKey()
      this.setData({
        ready: true,
        storeOptions: setup.storeOptions,
        storeNames: setup.storeNames,
        storeIndex: store.storeIndex,
        storeId: store.storeId,
        storeName: store.storeName,
        form: {
          startDate: key,
          startTime: '09:00',
          endDate: key,
          endTime: '18:00',
          reason: ''
        }
      })
      this.updateDurationPreview()
      this.loadMeta()
      this.loadList()
    } catch (e) {
      console.warn('leave onLoad', e)
      this.setData({ bootError: '没有打开，请重试' })
    }
  },

  async loadMeta() {
    try {
      const res = await wx.cloud.callFunction({
        name: 'manageStaffWorkspace',
        data: { action: 'getMeta' }
      })
      const result = (res && res.result) || {}
      if (result.leaveTypes && result.leaveTypes.length) this.applyLeaveTypes(result.leaveTypes)
    } catch (e) {
      // 读不到就用页面自带的五类（与云端默认一致），不影响提交
      console.warn('leave loadMeta', e)
    }
  },

  /** 先显示自带类型、云端回来再换；已经选过的类型按 key 保住 */
  applyLeaveTypes(leaveTypes) {
    const cur = (this.data.leaveTypes || [])[this.data.leaveTypeIndex]
    const kept = cur ? leaveTypes.findIndex((t) => t.key === cur.key) : 0
    this.setData({
      leaveTypes,
      leaveTypeLabels: leaveTypes.map((t) => t.label),
      leaveTypeIndex: Math.max(kept, 0)
    })
  },

  onPullDownRefresh() {
    const job = this.data.ready ? this.loadList() : this.retryBoot()
    job.finally(() => wx.stopPullDownRefresh())
  },

  onStoreChange(e) {
    applyStoreChange(this, parseInt(e.detail.value, 10) || 0)
  },

  onLeaveTypeChange(e) {
    this.setData({ leaveTypeIndex: parseInt(e.detail.value, 10) || 0 })
  },

  onDateChange(e) {
    const field = e.currentTarget.dataset.field
    if (!field) return
    this.setData({ [`form.${field}`]: e.detail.value })
    this.updateDurationPreview()
  },

  onTimeChange(e) {
    const field = e.currentTarget.dataset.field
    if (!field) return
    this.setData({ [`form.${field}`]: e.detail.value })
    this.updateDurationPreview()
  },

  onInput(e) {
    const field = e.currentTarget.dataset.field
    if (!field) return
    this.setData({ [`form.${field}`]: e.detail.value })
    guardLeave(this, !!String(this.data.form.reason || '').trim())
  },

  updateDurationPreview() {
    const { startDate, startTime, endDate, endTime } = this.data.form
    const hours = calcDurationHours(startDate, startTime, endDate, endTime)
    this.setData({
      durationPreview: durationLabel(hours),
      span: buildSpan(startDate, startTime, endDate, endTime)
    })
  },

  async loadList() {
    try {
      const res = await wx.cloud.callFunction({
        name: 'manageStaffWorkspace',
        data: { action: 'leaveList', limit: 30 }
      })
      const result = (res && res.result) || {}
      // 云端读库失败时回 success + fallback + 空列表：保留上次的列表并说明，不显示成「没有记录」
      if (!result.success || result.fallback) {
        this.setData({ listLoaded: true, listError: true })
        return
      }
      const list = (result.list || []).map((row) => ({
        ...row,
        timeText: formatTime(row.createTime),
        rangeText: `${row.startKey || ''} ${String(row.startAt).slice(11, 16) || ''} ~ ${row.endKey || ''}`.trim(),
        statusLabel: row.statusLabel || statusTextLeave(row.status)
      }))
      this.setData({ list, listLoaded: true, listError: false })
    } catch (e) {
      this.setData({ listLoaded: true, listError: true })
    }
  },

  submit() {
    if (this.data.submitting) return
    const form = this.data.form
    const hours = calcDurationHours(form.startDate, form.startTime, form.endDate, form.endTime)
    if (hours <= 0) {
      wx.showToast({ title: '请检查起止时间', icon: 'none' })
      return
    }
    if (!String(form.reason || '').trim()) {
      wx.showToast({ title: '请填写请假事由', icon: 'none' })
      return
    }
    const type = (this.data.leaveTypes || [])[this.data.leaveTypeIndex] || { key: 'personal' }
    this.setData({ submitting: true })
    wx.showLoading({ title: '提交中…', mask: true })
    wx.cloud.callFunction({
      name: 'manageStaffWorkspace',
      data: {
        action: 'leaveSubmit',
        leaveType: type.key,
        startDate: form.startDate,
        startTime: form.startTime,
        endDate: form.endDate,
        endTime: form.endTime,
        reason: form.reason,
        storeId: this.data.storeId,
        storeName: this.data.storeName
      }
    }).then((res) => {
      wx.hideLoading()
      const result = (res && res.result) || {}
      if (!result.success) {
        this.setData({ submitting: false })
        wx.showToast({ title: formatCloudFnError(result, result.msg || '提交失败'), icon: 'none' })
        return
      }
      guardLeave(this, false)
      this.setData({
        submitting: false,
        form: {
          ...this.data.form,
          reason: ''
        }
      })
      wx.showToast({
        title: result.autoApproved ? '已通过（超管直通）' : '已提交，待审批',
        icon: 'success'
      })
      this.loadList()
    }).catch((err) => {
      wx.hideLoading()
      this.setData({ submitting: false })
      wx.showToast({ title: formatCloudFnError(err, '提交失败'), icon: 'none' })
    })
  },

  cancelLeave(e) {
    const id = String((e.currentTarget.dataset && e.currentTarget.dataset.id) || '').trim()
    if (!id || this.data.cancellingId) return
    openAppModal({
      title: '撤销请假？',
      content: '仅待审批的申请可撤销',
      confirmColor: '#C4A76C',
      success: (r) => {
        if (!r.confirm) return
        this.setData({ cancellingId: id })
        wx.showLoading({ title: '撤销中…', mask: true })
        wx.cloud.callFunction({
          name: 'manageStaffWorkspace',
          data: { action: 'leaveCancel', id }
        }).then((res) => {
          wx.hideLoading()
          const result = (res && res.result) || {}
          this.setData({ cancellingId: '' })
          if (!result.success) {
            wx.showToast({ title: formatCloudFnError(result, result.msg || '撤销失败'), icon: 'none' })
            return
          }
          wx.showToast({ title: '已撤销', icon: 'success' })
          this.loadList()
        }).catch((err) => {
          wx.hideLoading()
          this.setData({ cancellingId: '' })
          wx.showToast({ title: formatCloudFnError(err, '撤销失败'), icon: 'none' })
        })
      }
    }, this)
  }
})
