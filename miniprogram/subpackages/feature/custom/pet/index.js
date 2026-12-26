// subpackages/feature/custom/pet/index.js
const {
  STEPS,
  CONSENT_VERSION,
  SPECIES_OPTIONS,
  WEIGHT_RANGES,
  STORAGE_OPTIONS,
  POSE_OPTIONS,
  INTAKE_METHODS,
  RELATION_OPTIONS,
  SERVICE_NOTICE_PLATES,
  DEFAULT_CRAFTS
} = require('../../utils/petMemorialDefaults')
const { plainError } = require('../../../../utils/plainError')
const { leaveLater, backOr, guardLeave } = require('../../../../utils/util')
const { buildOrderPayload, buildSummaryLines } = require('../../utils/petMemorialHelper')
const { trackBehavior } = require('../../../../utils/trackBehavior')
const { getCustomNavLayout } = require('../../utils/customNav')
const { pageShareAppMessage, pageShareTimeline } = require('../../../../utils/brandShareCard')
const {
  fetchContentDisplayFlags,
  toastPetMemorialClosed
} = require('../../../../utils/contentDisplayFlags')

Page({
  data: {
    statusBarHeight: 0,
    navPaddingRight: 32,
    headerHeight: 88,
    steps: STEPS,
    currentStep: 1,
    currentStepMeta: STEPS[0],
    loading: true,
    flagChecking: true,
    submitting: false,
    serviceNoticePlates: SERVICE_NOTICE_PLATES,
    crafts: [],
    // 需求 14：具备伴宠资质且可投递的标本师（getPetMemorialConfig 返回）
    artisans: [],
    artisanId: '',
    artisanName: '',
    speciesOptions: SPECIES_OPTIONS,
    weightRanges: WEIGHT_RANGES,
    storageOptions: STORAGE_OPTIONS,
    poseOptions: POSE_OPTIONS,
    intakeMethods: INTAKE_METHODS,
    relationOptions: RELATION_OPTIONS,
    consentChecked: false,
    petName: '',
    species: 'cat',
    breed: '',
    coatColor: '',
    weightRange: '3-5',
    passedAt: '',
    storage: 'frozen',
    photos: [],
    craftId: '',
    craftName: '',
    pose: 'sleeping',
    poseNote: '',
    plaqueText: '',
    intakeMethod: 'store',
    preferredDate: '',
    addressNote: '',
    contactName: '',
    contactPhone: '',
    relation: 'owner',
    contactNote: '',
    previewLines: [],
    today: '',
    scrollTop: 0
  },

  onLoad(options) {
    const nav = getCustomNavLayout()
    const today = this.formatDate(new Date())
    this.setData({
      statusBarHeight: nav.statusBarHeight,
      navPaddingRight: nav.navPaddingRight,
      headerHeight: nav.headerHeight,
      today
    })
    trackBehavior('pet_memorial_enter', 'from', options.from || 'direct')
    this.updateStepUi(1)
    this.guardAndEnter()
  },

  onReady() {
    this.syncStickyHeaderHeight()
  },

  /** 标题区样式变更后，按实际高度锚定滚动区，避免遮挡或断层 */
  syncStickyHeaderHeight() {
    wx.createSelectorQuery()
      .in(this)
      .select('.sticky-header')
      .boundingClientRect((rect) => {
        if (!rect || !rect.height) return
        const next = Math.ceil(rect.bottom)
        if (next > 0 && next !== this.data.headerHeight) {
          this.setData({ headerHeight: next })
        }
      })
      .exec()
  },

  async guardAndEnter() {
    try {
      const { flags } = await fetchContentDisplayFlags()
      if (!flags.showPetMemorial) {
        toastPetMemorialClosed()
        this.setData({ flagChecking: false, loading: false })
        leaveLater(this, () => {
          wx.navigateBack({
            fail: () => wx.switchTab({ url: '/pages/atelier/index' })
          })
        }, 400)
        return
      }
      this.setData({ flagChecking: false })
      this.loadConfig()
    } catch (e) {
      // 读取失败时按现网默认开放，避免误拦
      this.setData({ flagChecking: false })
      this.loadConfig()
    }
  },

  formatDate(d) {
    const pad = (n) => String(n).padStart(2, '0')
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
  },

  async loadConfig() {
    const applyCrafts = (crafts) => {
      const list = crafts && crafts.length ? crafts : DEFAULT_CRAFTS
      this.setData({
        crafts: list,
        craftId: list[0] ? list[0].craftId : '',
        craftName: list[0] ? list[0].name : '',
        loading: false
      })
    }
    try {
      const res = await wx.cloud.callFunction({ name: 'getPetMemorialConfig' })
      const config = (res.result && res.result.config) || {}
      applyCrafts(config.crafts || [])
      // 需求 14：无可用标本师时保持空数组 —— 前端整块不渲染，且不阻塞提交
      const artisans = Array.isArray(config.artisans) ? config.artisans : []
      this.setData({ artisans })
    } catch (e) {
      console.warn('getPetMemorialConfig failed, use defaults:', e)
      applyCrafts(DEFAULT_CRAFTS)
    }
  },

  /**
   * 需求 14：指定/取消标本师。再点一次取消（与标品定制 selectFramer 一致），
   * 取消后回到「平台指派」。
   */
  selectArtisan(e) {
    const id = String((e.currentTarget.dataset && e.currentTarget.dataset.id) || '')
    if (!id) return
    if (id === this.data.artisanId) {
      this.setData({ artisanId: '', artisanName: '' })
      return
    }
    const hit = (this.data.artisans || []).find((a) => a && a.id === id)
    this.setData({ artisanId: id, artisanName: (hit && hit.name) || '' })
  },

  updateStepUi(step) {
    const s = step || this.data.currentStep
    const meta = STEPS.find((x) => x.id === s) || STEPS[0]
    this.setData({ currentStepMeta: meta })
  },

  scrollPanelToTop() {
    // 微信 scroll-top 需先改值再归零，才能重复触发回顶
    const next = this.data.scrollTop === 0 ? 0.01 : 0
    this.setData({ scrollTop: next })
    setTimeout(() => {
      this.setData({ scrollTop: 0 })
    }, 16)
  },

  onInput(e) {
    const field = e.currentTarget.dataset.field
    this.setData({ [field]: e.detail.value })
    guardLeave(this, true)
    if (this.data.currentStep === 5) this.refreshPreview()
  },

  onDateChange(e) {
    this.setData({ passedAt: e.detail.value })
  },

  onPreferredDateChange(e) {
    this.setData({ preferredDate: e.detail.value })
  },

  /**
   * 需求 13：未上线选项（comingSoon）被点击时的提示。
   * UI 置灰只是视觉，必须同时拦截选择，否则等于没置灰。
   */
  onSoonOptionTap(e) {
    const label = (e.currentTarget.dataset && e.currentTarget.dataset.label) || '该方式'
    wx.showToast({ title: `${label}即将上线`, icon: 'none' })
  },

  selectOption(e) {
    const field = e.currentTarget.dataset.field
    const value = e.currentTarget.dataset.value
    // 需求 13：兜底拦截 —— 禁止选中未上线的交接方式（含旧客户端 / 直接构造 payload）
    const optionList = field === 'intakeMethod' ? (this.data.intakeMethods || []) : []
    const hit = optionList.find((o) => o && o.id === value)
    if (hit && hit.comingSoon) {
      wx.showToast({ title: `${hit.label}即将上线`, icon: 'none' })
      return
    }
    this.setData({ [field]: value })
    if (field === 'craftId') {
      const craft = this.data.crafts.find((c) => c.craftId === value)
      this.setData({ craftName: craft ? craft.name : '' })
    }
    if (this.data.currentStep === 5) this.refreshPreview()
  },

  onConsentCheckChange(e) {
    const values = e.detail.value || []
    this.setData({ consentChecked: values.indexOf('agreed') >= 0 })
  },

  choosePhotos() {
    const remain = 3 - this.data.photos.length
    if (remain <= 0) {
      wx.showToast({ title: '最多 3 张', icon: 'none' })
      return
    }
    wx.chooseMedia({
      count: remain,
      mediaType: ['image'],
      sourceType: ['album', 'camera'],
      success: async (res) => {
        wx.showLoading({ title: '上传中…', mask: true })
        const files = res.tempFiles || []
        const uploaded = []
        try {
          for (let i = 0; i < files.length; i++) {
            const up = await wx.cloud.uploadFile({
              cloudPath: `pet-memorial/${Date.now()}_${i}.jpg`,
              filePath: files[i].tempFilePath
            })
            uploaded.push(up.fileID)
          }
          wx.hideLoading()
        } catch (err) {
          console.warn('pet photo upload', err)
          wx.hideLoading() // 先收遮罩再提示，否则提示会被一起关掉
          wx.showToast({ title: `有 ${files.length - uploaded.length} 张没传上去，请再选一次`, icon: 'none' })
        }
        // 传到一半断网时，已传好的照片留下
        if (uploaded.length) {
          this.setData({ photos: [...this.data.photos, ...uploaded] })
          guardLeave(this, true)
        }
      }
    })
  },

  removePhoto(e) {
    const idx = e.currentTarget.dataset.idx
    const photos = [...this.data.photos]
    photos.splice(idx, 1)
    this.setData({ photos })
  },

  refreshPreview() {
    const payload = buildOrderPayload(this.buildForm())
    this.setData({ previewLines: buildSummaryLines(payload) })
  },

  buildForm() {
    return {
      ...this.data,
      consentVersion: CONSENT_VERSION,
      consentAgreedAt: new Date().toISOString()
    }
  },

  validateStep(step) {
    if (step === 1 && !this.data.consentChecked) {
      wx.showToast({ title: '请先阅读并确认说明', icon: 'none' })
      return false
    }
    if (step === 2) {
      if (!String(this.data.petName || '').trim()) {
        wx.showToast({ title: '请先写一下它的名字', icon: 'none' })
        return false
      }
      if (!this.data.passedAt) {
        wx.showToast({ title: '请选择离世日期', icon: 'none' })
        return false
      }
    }
    if (step === 3 && !this.data.craftId) {
      wx.showToast({ title: '请先选择一种工艺', icon: 'none' })
      return false
    }
    if (step === 4 && !this.data.intakeMethod) {
      wx.showToast({ title: '请选择交接方式', icon: 'none' })
      return false
    }
    // 需求 13：交接方式已选但仍指向未上线项（例如历史草稿/回填）时，拦在提交之前
    if (step === 4) {
      const chosen = (this.data.intakeMethods || []).find((o) => o && o.id === this.data.intakeMethod)
      if (chosen && chosen.comingSoon) {
        wx.showToast({ title: `${chosen.label}即将上线，请改选`, icon: 'none' })
        return false
      }
    }
    if (step === 5) {
      if (!String(this.data.contactName || '').trim()) {
        wx.showToast({ title: '请填写联系人姓名', icon: 'none' })
        return false
      }
      if (!/^1\d{10}$/.test(String(this.data.contactPhone || '').trim())) {
        wx.showToast({ title: '请留下 11 位手机号', icon: 'none' })
        return false
      }
      if (!this.data.relation) {
        wx.showToast({ title: '请选择与伴宠的关系', icon: 'none' })
        return false
      }
    }
    return true
  },

  goNext() {
    if (!this.validateStep(this.data.currentStep)) return
    const next = Math.min(this.data.currentStep + 1, 5)
    this.setData({ currentStep: next })
    this.updateStepUi(next)
    this.scrollPanelToTop()
    if (next === 5) this.refreshPreview()
    trackBehavior('pet_memorial_step_view', 'step', String(next))
  },

  /** 进度条：只许点回**已走过**的步骤（往回不需要校验；往前仍必须走「下一步」的校验） */
  onRailTap(e) {
    const id = Number(e.currentTarget.dataset.id) || 0
    if (!id || id >= this.data.currentStep) return
    this.setData({ currentStep: id })
    this.updateStepUi(id)
    this.scrollPanelToTop()
  },

  goPrev() {
    const prev = Math.max(this.data.currentStep - 1, 1)
    this.setData({ currentStep: prev })
    this.updateStepUi(prev)
    this.scrollPanelToTop()
  },

  async submitOrder() {
    if (this.data.submitting) return
    if (!this.validateStep(5)) return
    this.setData({ submitting: true })
    try {
      const payload = buildOrderPayload(this.buildForm())
      const res = await wx.cloud.callFunction({
        name: 'petMemorialOrder',
        data: { action: 'submit', payload }
      })
      const result = res.result || {}
      if (!result.success) {
        wx.showToast({ title: result.msg || '提交失败', icon: 'none', duration: 3000 })
        console.error('petMemorialOrder submit failed:', result)
        return
      }
      guardLeave(this, false)
      trackBehavior('pet_memorial_submit', 'order', result.orderNo)
      if (!result.orderId) {
        wx.showToast({ title: '已提交，请到工单列表查看', icon: 'none' })
        wx.redirectTo({
          url: '/subpackages/feature/custom/pet/list/index',
          fail: () => wx.switchTab({ url: '/pages/atelier/index' })
        })
        return
      }
      wx.redirectTo({
        url: `/subpackages/feature/custom/pet/status/index?id=${result.orderId}`,
        fail: () => wx.showToast({ title: '已提交，请到工单列表查看', icon: 'none' })
      })
    } catch (e) {
      console.error('submitOrder error:', e)
      wx.showToast({ title: plainError(e, '提交失败，请重试'), icon: 'none', duration: 3000 })
    } finally {
      this.setData({ submitting: false })
    }
  },

  goToSupport() {
    wx.navigateTo({
      url: '/subpackages/extra/user/support/index?topic=pet_memorial',
      fail: () => wx.showToast({ title: '客服页暂不可用', icon: 'none' })
    })
  },

  goBack() {
    if (this.data.currentStep > 1) {
      this.goPrev()
      return
    }
    backOr('/pages/atelier/index')
  },
  onShareAppMessage() { return pageShareAppMessage("山海造物 · 伴宠标本", "/subpackages/feature/custom/pet/index") },
  onShareTimeline() { return pageShareTimeline("山海造物 · 伴宠标本") }
})
