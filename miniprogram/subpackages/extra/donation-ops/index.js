/**
 * 超管 · 1% 捐赠（2026-12-27）
 * 应捐合计与每位顾客应捐、捐款登记、公示开关、发私信。全部经云函数 manageDonations，金额一律「分」。
 */
const { guardStaffPage } = require('../utils/staffAuth')
const { formatCloudFnError } = require('../utils/memberScan')
const { openAppModal } = require('../../../utils/appModal')
const { todayKey } = require('../../../utils/activityExpiry')
const { guardLeave } = require('../../../utils/util')

const FN = 'manageDonations'
const MAX_PROOFS = 9
const PAGE_SIZE = 30

function yuan(fen) {
  const n = Math.round(Number(fen) || 0)
  const v = Math.abs(n)
  const s = String(Math.floor(v / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  return `${n < 0 ? '-' : ''}${s}.${String(v % 100).padStart(2, '0')}`
}

const yearLabel = (y) => (y ? `${y} 年度` : '历年累计')

function emptyForm(year) {
  return { year, recipient: '', amount: '', paidDate: todayKey(), note: '', showOnPage: false, sendLetter: false }
}

function donationView(d) {
  let letterText = '不发私信'
  if (d.letterDone) letterText = `私信已发完，共 ${d.letterSent} 位`
  else if (d.letterStarted) letterText = `私信发了 ${d.letterSent} 位，还没发完`
  else if (d.sendLetter) letterText = '私信还没发'
  return { ...d, amountText: yuan(d.amountFen), letterText, canSend: d.sendLetter && !d.letterDone, sendLabel: d.letterStarted ? '继续发私信' : '发私信' }
}

Page({
  data: {
    ready: false,
    loading: false,
    loadError: false,
    tipTone: 'info',
    tipText: '',
    year: 0,
    years: [],
    yearNames: [],
    yearIndex: 0,
    summary: null,
    donations: [],
    keyword: '',
    customers: [],
    customerTotal: 0,
    customerMore: false,
    customerLoading: false,
    customerError: false,
    toggling: '',
    sendingId: '',
    showForm: false,
    editingId: '',
    locked: false,
    form: emptyForm(0),
    formYears: [],
    formYearNames: [],
    proofs: [],
    uploading: false,
    saving: false,
    formTip: '',
    maxProofs: MAX_PROOFS
  },

  async onLoad() {
    const role = await guardStaffPage('super_admin')
    if (!role) return
    this.setData({ ready: true, year: Number(todayKey().slice(0, 4)) })
    this.reload()
  },

  onUnload() {
    this._unloaded = true
  },

  onPullDownRefresh() {
    this.reload(true).finally(() => wx.stopPullDownRefresh())
  },

  async callFn(data) {
    const res = await wx.cloud.callFunction({ name: FN, data })
    const r = (res && res.result) || {}
    if (!r.success) {
      const err = new Error(r.msg || '操作失败')
      err.code = r.code
      throw err
    }
    return r.data || {}
  },

  tip(tipText, tipTone) {
    if (!this._unloaded) this.setData({ tipText, tipTone: tipTone || 'info' })
  },

  async reload(fresh) {
    await this.loadOverview(fresh)
    await this.loadCustomers(1)
  },

  async loadOverview(fresh) {
    const seq = (this._ovSeq = (this._ovSeq || 0) + 1)
    this.setData({ loading: true, loadError: false })
    try {
      const d = await this.callFn({ action: 'overview', year: this.data.year, fresh: fresh === true })
      if (seq !== this._ovSeq || this._unloaded) return
      const years = d.years.concat(0)
      const gap = d.total.pledgeFen - d.donatedFen
      const notes = []
      if (d.year === Number(todayKey().slice(0, 4))) notes.push('本年度还没结束，金额会随新订单和退款变动。')
      if (d.total.pendingCount) notes.push(`另有 ${d.total.pendingCount} 笔退款处理中，暂不计入。`)
      if (d.unowned) notes.push(`有 ${d.unowned.orderCount} 笔订单认不出顾客，应捐 ¥${yuan(d.unowned.pledgeFen)}，已计入合计。`)
      if (d.roundingFen) notes.push(`每位顾客各自取整到分，逐人相加与合计相差 ¥${yuan(d.roundingFen)}，以合计为准。`)
      if (d.capped) notes.push('订单太多，没有全部读完，合计偏少。')
      this.setData({
        years,
        yearNames: years.map(yearLabel),
        yearIndex: Math.max(0, years.indexOf(d.year)),
        formYears: d.years,
        formYearNames: d.years.map(yearLabel),
        summary: {
          pledge: yuan(d.total.pledgeFen),
          net: yuan(d.total.netFen),
          orderCount: d.total.orderCount,
          customerCount: d.customerCount,
          letterTargets: d.letterTargets,
          donated: yuan(d.donatedFen),
          gapLabel: gap > 0 ? '还差' : '已多捐',
          gap: yuan(Math.abs(gap)),
          notes
        },
        donations: d.donations.map(donationView)
      })
    } catch (e) {
      if (seq !== this._ovSeq || this._unloaded) return
      this.setData({ loadError: true })
      this.tip(formatCloudFnError(e, '没有读到捐赠数据'), 'warn')
    } finally {
      if (seq === this._ovSeq && !this._unloaded) this.setData({ loading: false })
    }
  },

  async loadCustomers(page) {
    const seq = (this._cuSeq = (this._cuSeq || 0) + 1)
    this.setData({ customerLoading: true, customerError: false })
    try {
      const d = await this.callFn({ action: 'customers', year: this.data.year, page, pageSize: PAGE_SIZE, keyword: this.data.keyword })
      if (seq !== this._cuSeq || this._unloaded) return
      const rows = d.list.map((c) => ({ key: c.key, name: c.name, phone: c.phone, orderCount: c.orderCount, net: yuan(c.netFen), pledge: yuan(c.pledgeFen) }))
      const customers = page > 1 ? this.data.customers.concat(rows) : rows
      this._cuPage = page
      this.setData({ customers, customerTotal: d.total, customerMore: page * PAGE_SIZE < d.total })
    } catch (e) {
      if (seq !== this._cuSeq || this._unloaded) return
      this.setData({ customerError: true })
    } finally {
      if (seq === this._cuSeq && !this._unloaded) this.setData({ customerLoading: false })
    }
  },

  onYearChange(e) {
    const year = this.data.years[Number(e.detail.value)]
    if (year == null || year === this.data.year) return
    this.setData({ year, yearIndex: Number(e.detail.value), summary: null, donations: [], customers: [], customerTotal: 0, customerMore: false, tipText: '' })
    this.reload()
  },

  onKeyword(e) {
    this.setData({ keyword: e.detail.value })
  },

  onSearch() {
    this.loadCustomers(1)
  },

  onMoreCustomers() {
    if (!this.data.customerLoading) this.loadCustomers((this._cuPage || 1) + 1)
  },

  onRetry() {
    this.setData({ tipText: '' })
    this.reload(true)
  },

  onRetryCustomers() {
    this.loadCustomers(this.data.customers.length ? (this._cuPage || 1) + 1 : 1)
  },

  onProofTap(e) {
    const { id, url } = e.currentTarget.dataset
    const row = this.data.donations.find((d) => d.id === id)
    const urls = row ? row.proofs.map((p) => p.url).filter(Boolean) : []
    if (urls.length) wx.previewImage({ urls, current: url })
  },

  async onToggleShow(e) {
    const id = e.currentTarget.dataset.id
    const show = e.detail.value === true
    const i = this.data.donations.findIndex((d) => d.id === id)
    if (i < 0 || this.data.toggling) return
    this.setData({ toggling: id, [`donations[${i}].showOnPage`]: show })
    try {
      await this.callFn({ action: 'setShow', id, show })
      this.tip(show ? '已在顾客的「我的捐赠」页展示' : '已从捐赠页撤下')
    } catch (err) {
      const at = this.data.donations.findIndex((d) => d.id === id)
      if (at >= 0) this.setData({ [`donations[${at}].showOnPage`]: !show })
      this.tip(formatCloudFnError(err, '开关没有改成'), 'warn')
    } finally {
      this.setData({ toggling: '' })
    }
  },

  openCreate() {
    const year = this.data.year || this.data.formYears[0]
    this.setData({ showForm: true, editingId: '', locked: false, formTip: '', proofs: [], form: emptyForm(year) })
  },

  openEdit(e) {
    const d = this.data.donations.find((x) => x.id === e.currentTarget.dataset.id)
    if (!d) return
    this.setData({
      showForm: true,
      editingId: d.id,
      locked: d.letterStarted,
      formTip: '',
      proofs: d.proofs.map((p) => ({ key: p.fileID, fileID: p.fileID, url: p.url })),
      form: { year: d.year, recipient: d.recipient, amount: (d.amountFen / 100).toFixed(2), paidDate: d.paidDate, note: d.note, showOnPage: d.showOnPage, sendLetter: d.sendLetter }
    })
  },

  closeForm() {
    if (this.data.saving) return
    if (!this._formDirty) {
      this.setData({ showForm: false })
      return
    }
    openAppModal({
      title: '放弃填写？',
      content: '这笔捐款还没有保存。',
      confirmText: '放弃',
      cancelText: '继续填',
      success: (res) => {
        if (!res.confirm) return
        this.markDirty(false)
        this.setData({ showForm: false })
      }
    }, this)
  },

  markDirty(on) {
    this._formDirty = on
    guardLeave(this, on, '这笔捐款还没有保存，确定离开？')
  },

  onFormInput(e) {
    this.markDirty(true)
    this.setData({ [`form.${e.currentTarget.dataset.field}`]: e.detail.value })
  },

  onFormYear(e) {
    this.markDirty(true)
    this.setData({ 'form.year': this.data.formYears[Number(e.detail.value)] })
  },

  chooseProof() {
    const left = MAX_PROOFS - this.data.proofs.length
    if (left <= 0 || this.data.uploading || this.data.saving) return
    wx.chooseMedia({
      count: left,
      mediaType: ['image'],
      sourceType: ['album', 'camera'],
      sizeType: ['compressed'],
      success: (res) => this.uploadProofs((res.tempFiles || []).map((f) => f.tempFilePath).filter(Boolean))
    })
  },

  async uploadProofs(paths) {
    if (!paths.length) return
    this.markDirty(true)
    this.setData({ uploading: true, formTip: '' })
    let failed = 0
    for (const path of paths) {
      try {
        const ext = ((/\.(jpe?g|png|webp)$/i.exec(path) || [])[1] || 'jpg').toLowerCase()
        const name = `${Date.now()}_${Math.random().toString(36).slice(2, 10)}.${ext}`
        const up = await wx.cloud.uploadFile({ cloudPath: `donation-proofs/${todayKey().slice(0, 7).replace('-', '')}/${name}`, filePath: path })
        if (this._unloaded) return
        if (!up || !up.fileID) throw new Error('no fileID')
        this.setData({ proofs: this.data.proofs.concat({ key: up.fileID, fileID: up.fileID, url: path }) })
      } catch (e) {
        console.warn('[donation-ops] 证明上传失败', e)
        failed += 1
      }
    }
    if (!this._unloaded) this.setData({ uploading: false, formTip: failed ? `有 ${failed} 张没有传上去，请重新选择` : '' })
  },

  previewFormProof(e) {
    const urls = this.data.proofs.map((p) => p.url).filter(Boolean)
    if (urls.length) wx.previewImage({ urls, current: e.currentTarget.dataset.url })
  },

  removeProof(e) {
    this.markDirty(true)
    this.setData({ proofs: this.data.proofs.filter((p) => p.key !== e.currentTarget.dataset.key) })
  },

  async saveForm() {
    if (this.data.saving || this.data.uploading) return
    this.setData({ saving: true, formTip: '' })
    try {
      const donation = { ...this.data.form, proofs: this.data.proofs.map((p) => p.fileID) }
      await this.callFn({ action: 'save', id: this.data.editingId, donation })
      this.markDirty(false)
      this.setData({ showForm: false, year: this.data.year === 0 ? 0 : donation.year })
      this.tip(donation.sendLetter && !this.data.locked ? '已保存。私信还没有发，核对后点「发私信」。' : '已保存')
      this.reload()
    } catch (e) {
      this.setData({ formTip: formatCloudFnError(e, '没有保存成功') })
    } finally {
      this.setData({ saving: false })
    }
  },

  onRemove(e) {
    const d = this.data.donations.find((x) => x.id === e.currentTarget.dataset.id)
    if (!d) return
    openAppModal({
      title: '删除这笔捐款？',
      content: `${d.recipient}，¥${d.amountText}。删除后捐赠页也不再展示。`,
      confirmText: '删除',
      danger: true,
      success: async (res) => {
        if (!res.confirm) return
        try {
          await this.callFn({ action: 'remove', id: d.id })
          this.tip('已删除')
          this.loadOverview()
        } catch (err) {
          this.tip(formatCloudFnError(err, '没有删除成功'), 'warn')
        }
      }
    }, this)
  },

  async onSend(e) {
    const d = this.data.donations.find((x) => x.id === e.currentTarget.dataset.id)
    if (!d || this.data.sendingId || this._confirming) return
    this._confirming = true
    let count = 0
    let short = false
    try {
      const o = await this.callFn({ action: 'overview', year: d.year })
      count = o.letterTargets
      short = o.donatedFen < o.total.pledgeFen
    } catch (err) {
      this.tip(formatCloudFnError(err, '没有读到收信人数，请重试'), 'warn')
      return
    } finally {
      this._confirming = false
    }
    const lines = [`将给 ${d.year} 年度的 ${count} 位顾客各发一封「山海有信」，写明本人的 1% 金额和这笔捐款（${d.recipient}，¥${d.amountText}）。`]
    if (short) lines.push('注意：这一年登记的捐款还没有达到应捐合计。')
    if (d.year === Number(todayKey().slice(0, 4))) lines.push('本年度还没结束，信里的金额以现在为准。')
    if (!d.showOnPage) lines.push('这笔还没有在捐赠页展示，信里不会提到查看证明。')
    lines.push('发出后不能撤回。')
    openAppModal({
      title: d.letterStarted ? '继续发送？' : '现在发送？',
      content: lines.join('\n'),
      confirmText: '发送',
      success: (res) => { if (res.confirm) this.sendAll(d.id) }
    }, this)
  },

  /** 一批一批发到剩余为 0；中途退出或断网，回来点「继续发私信」接着发，不会重复 */
  async sendAll(id) {
    if (this.data.sendingId) return
    this.setData({ sendingId: id })
    guardLeave(this, true, '私信还没有发完，离开后可以回来继续发。')
    try {
      for (;;) {
        const r = await this.callFn({ action: 'send', id, confirm: true })
        if (this._unloaded) return
        if (!r.remaining) {
          this.tip(`私信已发完，共 ${r.letterSent} 位顾客`)
          break
        }
        this.tip(`正在发送，已发 ${r.letterSent} / ${r.total}`)
        if (!r.sent) throw new Error(`还有 ${r.remaining} 位没有发到，请稍后点「继续发私信」`)
      }
    } catch (e) {
      this.tip(formatCloudFnError(e, '发送中断，请稍后点「继续发私信」'), 'warn')
    } finally {
      if (!this._unloaded) {
        guardLeave(this, false)
        this.setData({ sendingId: '' })
        this.loadOverview()
      }
    }
  }
})
