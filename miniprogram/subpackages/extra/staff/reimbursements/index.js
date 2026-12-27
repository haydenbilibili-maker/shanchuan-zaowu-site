const { formatCloudFnError } = require('../../utils/memberScan')
const { initStaffStores, applyStoreChange, formatTime, statusTextReimburse, resolveStoreFromQuery } = require('../utils/pageSetup')
const { monthSummary, applyStamps, money } = require('./reimburseLedger')
const { guardLeave } = require('../../../../utils/util')

Page({
  data: {
    ready: false,
    bootError: '',
    storeOptions: [],
    storeNames: [],
    storeIndex: 0,
    storeId: '',
    storeName: '',
    categories: ['交通差旅', '门店物料', '快递物流', '客情接待', '其他'],
    categoryIndex: 0,
    form: { amount: '', remark: '' },
    images: [],
    list: [],
    listLoaded: false,
    listError: false,
    /** 本月合计（reimburseLedger.monthSummary）；无本月记录时 count 为 0 → 整条不出现 */
    summary: null,
    submitting: false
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
      this.setData({
        ready: true,
        storeOptions: setup.storeOptions,
        storeNames: setup.storeNames,
        storeIndex: store.storeIndex,
        storeId: store.storeId,
        storeName: store.storeName
      })
      this.loadMeta()
      this.loadList()
    } catch (e) {
      console.warn('reimbursements onLoad', e)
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
      const categories = result.reimburseCategories
      if (!categories || !categories.length) return
      // 云端回来时可能已经选过类别：按名字保住
      const kept = categories.indexOf(this.data.categories[this.data.categoryIndex])
      this.setData({ categories, categoryIndex: Math.max(kept, 0) })
    } catch (e) {
      // 读不到就用页面自带的类别（与云端默认一致）
      console.warn('reimbursements loadMeta', e)
    }
  },

  onPullDownRefresh() {
    const job = this.data.ready ? this.loadList() : this.retryBoot()
    job.finally(() => wx.stopPullDownRefresh())
  },

  onStoreChange(e) {
    applyStoreChange(this, parseInt(e.detail.value, 10) || 0)
  },

  onInput(e) {
    const field = e.currentTarget.dataset.field
    if (!field) return
    this.setData({ [`form.${field}`]: e.detail.value })
    this.syncLeaveGuard()
  },

  /** 金额、说明、凭证任一填过还没提交：返回前先问一句 */
  syncLeaveGuard() {
    const { form, images } = this.data
    guardLeave(this, !!(form.amount || form.remark || (images || []).length))
  },

  onCategoryChange(e) {
    this.setData({ categoryIndex: parseInt(e.detail.value, 10) || 0 })
  },

  chooseImage() {
    const remain = 5 - (this.data.images || []).length
    if (remain <= 0) {
      wx.showToast({ title: '最多 5 张凭证', icon: 'none' })
      return
    }
    wx.chooseMedia({
      count: remain,
      mediaType: ['image'],
      success: (res) => {
        const files = (res.tempFiles || []).map((f) => f.tempFilePath).filter(Boolean)
        if (!files.length) return
        wx.showLoading({ title: '上传中…', mask: true })
        Promise.all(files.map((path) => {
          const ext = path.split('.').pop() || 'jpg'
          return wx.cloud.uploadFile({
            cloudPath: `staff-reimburse/${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`,
            filePath: path
          })
        })).then((ups) => {
          wx.hideLoading()
          const ids = ups.map((u) => u.fileID).filter(Boolean)
          this.setData({ images: (this.data.images || []).concat(ids).slice(0, 5) })
          this.syncLeaveGuard()
        }).catch((err) => {
          wx.hideLoading()
          wx.showToast({ title: formatCloudFnError(err, '上传失败'), icon: 'none' })
        })
      }
    })
  },

  previewImage(e) {
    const images = this.data.images || []
    const current = images[parseInt(e.currentTarget.dataset.idx, 10)]
    if (current) wx.previewImage({ current, urls: images })
  },

  removeImage(e) {
    const idx = parseInt(e.currentTarget.dataset.idx, 10)
    const images = (this.data.images || []).slice()
    if (idx >= 0) images.splice(idx, 1)
    this.setData({ images })
    this.syncLeaveGuard()
  },

  async loadList() {
    try {
      const res = await wx.cloud.callFunction({
        name: 'manageStaffWorkspace',
        data: { action: 'reimburseList' }
      })
      const result = (res && res.result) || {}
      // 云端读库失败时回 success + fallback + 空列表：保留上次的列表并说明，不显示成「没有记录」
      if (!result.success || result.fallback) {
        this.setData({ listLoaded: true, listError: true })
        return
      }
      const rows = (result.list || []).map((row) => ({
        ...row,
        amountText: money(row.amount),
        timeText: formatTime(row.createTime),
        statusLabel: statusTextReimburse(row.status)
      }))
      const owner = (rows[0] && rows[0].staffOpenid) || ''
      this.setData({ list: applyStamps(rows, wx, owner), summary: monthSummary(rows), listLoaded: true, listError: false })
    } catch (e) {
      this.setData({ listLoaded: true, listError: true })
    }
  },

  submit() {
    if (this.data.submitting) return
    const amount = Number(this.data.form.amount)
    if (!Number.isFinite(amount) || amount <= 0) {
      wx.showToast({ title: '请填写报销金额', icon: 'none' })
      return
    }
    const category = this.data.categories[this.data.categoryIndex] || '其他'
    this.setData({ submitting: true })
    wx.showLoading({ title: '提交中…', mask: true })
    wx.cloud.callFunction({
      name: 'manageStaffWorkspace',
      data: {
        action: 'reimburseSubmit',
        amount,
        category,
        remark: this.data.form.remark,
        images: this.data.images,
        storeId: this.data.storeId
      }
    }).then((res) => {
      wx.hideLoading()
      const result = (res && res.result) || {}
      if (!result.success) {
        this.setData({ submitting: false })
        wx.showToast({ title: formatCloudFnError(result, result.msg || '提交失败'), icon: 'none' })
        return
      }
      this.setData({ submitting: false, form: { amount: '', remark: '' }, images: [] })
      this.syncLeaveGuard()
      wx.showToast({ title: '已提交，待店长审批', icon: 'none' })
      this.loadList()
    }).catch((err) => {
      wx.hideLoading()
      this.setData({ submitting: false })
      wx.showToast({ title: formatCloudFnError(err, '提交失败'), icon: 'none' })
    })
  }
})
