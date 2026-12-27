/**
 * 报销审批 / 请假审批共用的页面逻辑（2026-12-27 两页合一份）。
 * 驳回在卡片里写理由（申请人在自己的记录里看得到）；通过再确认一次。
 */
const { guardStaffPage, hasPermission } = require('../../utils/staffAuth')
const { formatCloudFnError } = require('../../utils/memberScan')
const { openAppModal } = require('../../../../utils/appModal')
const { formatTime } = require('./pageSetup')

const FN = 'manageStaffWorkspace'

/**
 * @param {{permission:string, listAction:string, reviewAction:string, mapRow:Function, confirmText:Function}} opts
 *   confirmText(row)：通过前的确认内容，写清是谁、多少
 */
function reviewPage({ permission, listAction, reviewAction, mapRow, confirmText }) {
  return {
    data: {
      ready: false,
      bootError: '',
      loading: true,
      loadError: '',
      reviewingId: '',
      rejectingId: '',
      note: '',
      list: []
    },

    onLoad() {
      this.boot()
    },

    async boot() {
      this.setData({ bootError: '' })
      try {
        const role = await guardStaffPage('manager')
        if (!role) return
        if (!hasPermission(role, permission)) {
          this.toast('没有审批权限')
          setTimeout(() => wx.navigateBack(), 800)
          return
        }
        this.setData({ ready: true })
        this.reload()
      } catch (e) {
        console.warn(`${reviewAction} boot`, e)
        this.setData({ bootError: '没有打开，请重试' })
      }
    },

    toast(title) {
      wx.showToast({ title, icon: 'none' })
    },

    onPullDownRefresh() {
      const job = this.data.ready ? this.reload() : this.boot()
      job.finally(() => wx.stopPullDownRefresh())
    },

    async reload() {
      this.setData({ loading: true, loadError: '' })
      try {
        const res = await wx.cloud.callFunction({ name: FN, data: { action: listAction } })
        const result = (res && res.result) || {}
        // 云端读库失败时回 success + fallback + 空列表：不能当成「没有待审批」
        if (!result.success || result.fallback) {
          this.setData({ loading: false, loadError: formatCloudFnError(result, result.msg || '列表没读到') })
          return
        }
        this.setData({
          loading: false,
          list: (result.list || []).map((row) => ({ ...row, createTimeText: formatTime(row.createTime), ...mapRow(row) }))
        })
      } catch (e) {
        this.setData({ loading: false, loadError: formatCloudFnError(e, '列表没读到') })
      }
    },

    startReject(e) {
      if (this.data.reviewingId) return
      this.setData({ rejectingId: String(e.currentTarget.dataset.id || ''), note: '' })
    },

    cancelReject() {
      this.setData({ rejectingId: '', note: '' })
    },

    onNote(e) {
      this.setData({ note: e.detail.value })
    },

    review(e) {
      const { id, decision } = e.currentTarget.dataset
      const row = (this.data.list || []).find((r) => r._id === id)
      if (!row || !decision || this.data.reviewingId) return
      if (decision === 'rejected') {
        this.submitReview(id, decision, String(this.data.note || '').trim())
        return
      }
      openAppModal({
        title: '确认通过？',
        content: confirmText(row),
        confirmText: '通过',
        success: (r) => { if (r.confirm) this.submitReview(id, decision, '') }
      }, this)
    },

    async submitReview(id, decision, reviewNote) {
      if (this.data.reviewingId) return
      this.setData({ reviewingId: id })
      try {
        const call = await wx.cloud.callFunction({ name: FN, data: { action: reviewAction, id, decision, reviewNote } })
        const result = (call && call.result) || {}
        if (!result.success) {
          this.setData({ reviewingId: '' })
          this.toast(formatCloudFnError(result, result.msg || '操作失败'))
          return
        }
        this.setData({
          reviewingId: '',
          rejectingId: '',
          note: '',
          list: (this.data.list || []).filter((r) => r._id !== id)
        })
        this.toast(decision === 'approved' ? '已通过' : '已驳回')
      } catch (err) {
        this.setData({ reviewingId: '' })
        this.toast(formatCloudFnError(err, '操作失败'))
      }
    },

    previewReceipt(e) {
      const { id, url } = e.currentTarget.dataset
      const row = (this.data.list || []).find((r) => r._id === id)
      if (!row || !url) return
      wx.previewImage({ current: url, urls: row.images || [url] })
    }
  }
}

module.exports = { reviewPage }
