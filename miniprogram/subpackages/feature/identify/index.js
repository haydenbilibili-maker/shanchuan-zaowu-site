// AI 鉴定入口：拍照 / 相册 → 云函数 identifySpecimen（DashScope 真实识别）
const { plainError } = require('../../../utils/plainError')
const { leaveLater } = require('../../../utils/util')
const { compressToMaxSize, isAllowedImage } = require('../utils/identifyImage')
const { identifyFailureCopy } = require('../utils/identifyFailure')
const { trackBehavior } = require('../../../utils/trackBehavior')
const easterEggHost = require('../../../utils/easterEggHost')
const { openAppModal } = require('../../../utils/appModal')
const { pageShareAppMessage, pageShareTimeline } = require('../../../utils/brandShareCard')
const {
  fetchContentDisplayFlags,
  toastAiIdentifyClosed
} = require('../../../utils/contentDisplayFlags')

const { LOOK_TIPS } = require('../utils/lookTips')

const CLOUD_PREFIX = 'identify'
/** 本机记一笔「这个人有过鉴定记录」：进页第一帧就按它决定拍摄建议收不收，免得列表回来后再跳一下 */
const HAS_RECORD_KEY = 'identify_has_record_v1'
const IDENTIFY_CF_TIMEOUT_MS = 60000

/* 门类 → 品类色点（VI v1 §3.4：品类色只做 6px 色点，不做大面积底色） */
const CATEGORY_HINTS = [
  { id: '', label: '不限', dot: 'cat-any' },
  { id: '昆虫', label: '昆虫', dot: 'cat-insecta' },
  { id: '矿石', label: '矿石', dot: 'cat-minerals' },
  { id: '植物', label: '植物', dot: 'cat-plantae' },
  { id: '海洋', label: '海洋', dot: 'cat-marine' },
  { id: '动物', label: '动物', dot: 'cat-wood' },
  { id: '衍生品', label: '衍生品', dot: 'cat-brass' }
]
const CATEGORY_DOT = CATEGORY_HINTS.reduce((m, c) => { if (c.id) m[c.id] = c.dot; return m }, {})

/* 鉴定可信度 → 信号灯（红绿灯口径：高 = 绿、中 = 琥珀、低 = 红；见 signal-lamp.md） */
const CONFIDENCE_LAMP = {
  high: { lamp: 'lamp-success', text: '高可信' },
  medium: { lamp: 'lamp-warn', text: '中可信' },
  low: { lamp: 'lamp-error', text: '待复核' }
}

/** 今日余量 → 信号灯：充足绿、余量不足三成琥珀、用完红 */
function quotaSignal(remaining, cap) {
  if (!(cap > 0)) return { quotaLamp: 'lamp-success', quotaText: '当前免费' }
  if (remaining <= 0) return { quotaLamp: 'lamp-error', quotaText: '今日次数已用完' }
  return {
    quotaLamp: remaining / cap <= 0.3 ? 'lamp-warn' : 'lamp-success',
    quotaText: `今日还可鉴定 ${remaining} 次`
  }
}

/* 拍摄建议（2026-10-17 鉴定台重构：一条一格，2×2 发丝网格；文案口径不变）。
   需求 2：原为「可再拍一张细节图」——拍摄与相册均只支持**一张图**，改为单图内可执行的构图建议。 */
const PHOTO_TIPS = [
  { k: '正对', v: '正对藏品主体，避免倾斜过大' },
  { k: '柔光', v: '均匀柔光，减少玻璃罩与强反光' },
  { k: '占满', v: '看翅脉或纹理时，让主体占满画面再拍' },
  { k: '简洁', v: '背景简洁，主体占画面六成以上' }
]

Page({
  behaviors: [easterEggHost],
  data: {
    busy: false,
    /** 等待卡是否摊开；busy 而不 watching = 用户说了「不等了」，在后台等结果 */
    watching: false,
    scanDone: false,
    clock: '0:00',
    elapsedText: '0 秒',
    lookTip: '',
    /** 后台那张的结果：{ ok, id, title, desc, photo } */
    doneNote: null,
    loadingText: '',
    /** 等待卡扫描框里显示的照片（本次刚拍 / 刚选的本地临时图；不上传、不入库） */
    scanPhoto: '',
    uploadProgress: 0,
    loadingStep: 0,
    recentList: [],
    categoryHints: CATEGORY_HINTS,
    categoryHint: '',
    entrySource: 'user_menu',
    photoTips: PHOTO_TIPS,
    /** 拍摄建议展开：没有鉴定记录（第一次来）时展开，有记录时收起；用户手动点过就不再自动改 */
    tipsOpen: true,
    entryBlocked: false,
    /** 页头信号灯：今日鉴定余量（取不到时退回「当前免费」绿灯） */
    quotaLamp: 'lamp-success',
    quotaText: '当前免费'
  },

  onLoad(options) {
    let from = (options && options.from) || 'user_menu'
    // 门店/物料小程序码走 scene（wxacode.getUnlimited），内容形如 from=store_qr
    try {
      const sceneText = options && options.scene ? decodeURIComponent(String(options.scene)) : ''
      const m = /(?:^|[&?])from=([^&]+)/.exec(sceneText)
      if (m && m[1]) from = decodeURIComponent(m[1])
    } catch (e) { /* ignore */ }
    let hasRecord = false
    try { hasRecord = !!wx.getStorageSync(HAS_RECORD_KEY) } catch (e) { /* ignore */ }
    this.setData({ entrySource: from, tipsOpen: !hasRecord })
    this.guardEntry(from)
  },

  async guardEntry(from) {
    const { flags } = await fetchContentDisplayFlags()
    if (!flags.showAiIdentify) {
      this.setData({ entryBlocked: true })
      toastAiIdentifyClosed()
      leaveLater(this, () => {
        wx.navigateBack({
          fail: () => wx.switchTab({ url: '/pages/category/index' })
        })
      }, 400)
      return
    }
    trackBehavior('identify_entry_click', 'identification', from, { source: from })
  },

  onShow() {
    this._hidden = false
    if (this.data.entryBlocked) return
    this.loadRecent()
    this.loadQuota()
  },

  onHide() {
    this._hidden = true
  },

  onUnload() {
    this._gone = true
    this.stopClock()
  },

  /** 等待计时：读秒 + 每 7 秒换一条「对着实物看看」；超过 45 秒如实说比平时久 */
  startClock() {
    this.stopClock()
    const t0 = Date.now()
    const tips = LOOK_TIPS[this.data.categoryHint] || LOOK_TIPS.any
    const tick = () => {
      const s = Math.floor((Date.now() - t0) / 1000)
      const patch = {
        clock: `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`,
        elapsedText: s < 60 ? `${s} 秒` : `${Math.floor(s / 60)} 分 ${s % 60} 秒`
      }
      const tip = tips[Math.floor(s / 7) % tips.length]
      if (tip !== this.data.lookTip) patch.lookTip = tip
      if (s === 45 && this.data.loadingStep === 3) patch.loadingText = '比平时久一点，还在读'
      this.setData(patch)
    }
    tick()
    this._clock = setInterval(tick, 1000)
  },

  stopClock() {
    if (this._clock) clearInterval(this._clock)
    this._clock = null
  },

  onLeaveWait() {
    this.setData({ watching: false })
  },

  /** 后台那张出结果了：不抢着跳页，留一张条子 */
  leaveNote(note) {
    this.setData({ busy: false, watching: false, scanDone: false, uploadProgress: 0, loadingStep: 0, doneNote: note })
  },

  onDoneNote() {
    const n = this.data.doneNote
    this.setData({ doneNote: null })
    if (n && n.ok) this.openResult(n.id, n.cached)
  },

  onDonePicError() {
    if (this.data.doneNote) this.setData({ 'doneNote.photo': '' })
  },

  openResult(id, cached) {
    // 仪式感：刚鉴定完才让结果页「打字机」敲出学名；从最近记录 / 分享进来的直接展全文
    let url = `/subpackages/feature/identify/result/index?record_id=${id}`
    if (cached) url += '&from_cache=1'
    url += '&fresh=1'
    wx.navigateTo({
      url,
      fail: () => wx.redirectTo({
        url,
        fail: () => wx.showToast({ title: '无法打开识别结果', icon: 'none' })
      })
    })
  },

  async loadQuota() {
    try {
      const res = await wx.cloud.callFunction({ name: 'identifySpecimen', data: { action: 'quota_today' } })
      const r = (res && res.result) || {}
      if (!r.success) return
      this.setData(quotaSignal(Number(r.remaining), Number(r.cap)))
    } catch (e) { /* 取不到余量：保留「当前免费」 */ }
  },

  onToggleTips() {
    this._tipsTouched = true
    this.setData({ tipsOpen: !this.data.tipsOpen })
  },

  genLocalName() {
    return `${CLOUD_PREFIX}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`
  },

  /**
   * 上传到云存储（2026-12-07 重构）
   * - 旧写法在基础库返回「只有回调、没有 then」时会把 uploadFile **再调一次**，等于同一张图传两遍；
   * - 移动网络单次上传 2MB 偶尔失败，这里做 2 次重试（400ms 退避），并只调一次 uploadFile；
   * - 进度条挂在同一个 task 上，重试时进度不清零，避免视觉跳变。
   */
  async uploadArchive(filePath, cloudPath) {
    let lastErr = null
    for (let attempt = 0; attempt < 2; attempt += 1) {
      if (attempt > 0) await new Promise((ok) => setTimeout(ok, 400))
      try {
        let settle = null
        const viaCallback = new Promise((resolve, reject) => { settle = { resolve, reject } })
        const task = wx.cloud.uploadFile({
          cloudPath,
          filePath,
          success: (r) => settle && settle.resolve(r),
          fail: (e) => settle && settle.reject(e)
        })
        if (task && typeof task.onProgressUpdate === 'function') {
          task.onProgressUpdate((res) => {
            const p = Math.min(95, 5 + Math.floor((res.progress || 0) * 0.9))
            this.setData({ uploadProgress: p })
          })
        }
        // 基础库差异：新版本返回 thenable，旧版本只回调 —— 两条路都接住，但**只上传一次**
        const up = task && typeof task.then === 'function' ? await task : await viaCallback
        if (up && up.fileID) return up.fileID
        throw new Error('upload returned no fileID')
      } catch (err) {
        lastErr = err
      }
    }
    throw lastErr || new Error('upload failed')
  },

  async loadRecent() {
    try {
      const res = await wx.cloud.callFunction({
        name: 'identifySpecimen',
        data: { action: 'list_recent', limit: 5 }
      })
      // 缩略图直接用记录里的 cloud:// fileID（<image> 原生支持）；读不到就退回占位格（onRecentThumbError）
      const list = ((res.result && res.result.data) || []).slice(0, 3).map((doc) => {
        const conf = CONFIDENCE_LAMP[doc.confidence_level] || null
        return {
          _id: doc._id,
          name: (doc.species_info && doc.species_info.species_name_zh) || '未知物种',
          latin: (doc.species_info && doc.species_info.species_name_latin) || '',
          thumb: /^cloud:\/\//.test(String(doc.image_url || '')) ? doc.image_url : '',
          timeText: this.formatTime(doc.created_at),
          // 档案卡：编号取记录 id 末 4 位；可信度信号灯；门类色点（选过门类才有）
          archiveNo: `No.${String(doc._id || '').slice(-4).toUpperCase()}`,
          confLamp: conf ? conf.lamp : '',
          confText: conf ? conf.text : '',
          catDot: CATEGORY_DOT[doc.category_hint] || ''
        }
      })
      const patch = { recentList: list }
      if (!this._tipsTouched) patch.tipsOpen = list.length === 0
      this.setData(patch)
      try { wx.setStorageSync(HAS_RECORD_KEY, list.length > 0 ? 1 : '') } catch (e) { /* ignore */ }
    } catch (e) {
      console.warn('loadRecent', e)
      this.setData({ recentList: [] })
    }
  },

  formatTime(ts) {
    if (!ts) return ''
    const diff = Date.now() - ts
    const min = Math.floor(diff / 60000)
    if (min < 1) return '刚刚'
    if (min < 60) return `${min} 分钟前`
    const hr = Math.floor(min / 60)
    if (hr < 24) return `${hr} 小时前`
    const d = new Date(ts)
    return `${d.getMonth() + 1}/${d.getDate()}`
  },

  onRecentThumbError(e) {
    const i = Number(e.currentTarget.dataset.index)
    if (Number.isInteger(i) && i >= 0) this.setData({ [`recentList[${i}].thumb`]: '' })
  },

  /** 取景框本身就是快门：点框 = 拍照（相册走框下的文字链） */
  onFrameTap() {
    // 正在后台鉴定：点框回到等待卡，不再开第二张
    if (this.data.busy) {
      this.setData({ watching: true })
      return
    }
    this.onTakePhoto()
  },

  onCategoryHint(e) {
    const id = e.currentTarget.dataset.id
    if (id === this.data.categoryHint) return
    this.setData({ categoryHint: id || '' })
  },

  openRecent(e) {
    const id = e.currentTarget.dataset.id
    if (!id) {
      wx.showToast({ title: '记录不存在', icon: 'none' })
      return
    }
    wx.navigateTo({
      url: `/subpackages/feature/identify/result/index?record_id=${id}`,
      fail: () => wx.showToast({ title: '无法打开鉴定结果', icon: 'none' })
    })
  },

  goAtlas() {
    wx.navigateTo({ url: '/subpackages/feature/collection/index' })
  },

  goLog() {
    wx.navigateTo({ url: '/subpackages/feature/collection/log/index' })
  },

  async pickImage(sourceType) {
    const choose = await new Promise((resolve, reject) => {
      wx.chooseMedia({
        count: 1,
        mediaType: ['image'],
        sourceType: sourceType.length ? sourceType : ['album', 'camera'],
        sizeType: ['compressed'],
        success: resolve,
        fail: reject
      })
    })
    const f = choose.tempFiles && choose.tempFiles[0]
    if (!f || !f.tempFilePath) {
      throw new Error('未选择图片')
    }
    return f.tempFilePath
  },

  async onTakePhoto() {
    try {
      const path = await this.pickImage(['camera'])
      await this.processAndIdentify(path)
    } catch (e) {
      if (e.errMsg && e.errMsg.includes('cancel')) return
      console.error(e)
      wx.showToast({ title: plainError(e, '操作失败，请重试'), icon: 'none' })
    }
  },

  async onChooseAlbum() {
    try {
      const path = await this.pickImage(['album'])
      await this.processAndIdentify(path)
    } catch (e) {
      if (e.errMsg && e.errMsg.includes('cancel')) return
      console.error(e)
      wx.showToast({ title: plainError(e, '操作失败，请重试'), icon: 'none' })
    }
  },

  async processAndIdentify(localPath) {
    if (!isAllowedImage(localPath)) {
      wx.showToast({ title: '仅支持 JPG / PNG / WEBP', icon: 'none' })
      return
    }

    trackBehavior('identify_start', 'identification', 'camera', {
      source: this.data.entrySource,
      category_hint: this.data.categoryHint || ''
    })

    this.setData({
      busy: true,
      watching: true,
      scanDone: false,
      doneNote: null,
      scanPhoto: localPath,
      loadingText: '藏品入镜…',
      uploadProgress: 0,
      loadingStep: 1
    })
    this.startClock()

    let compressed
    try {
      compressed = await compressToMaxSize(localPath, 2 * 1024 * 1024)
    } catch (err) {
      this.stopClock()
      this.setData({ busy: false, watching: false, uploadProgress: 0, loadingStep: 0 })
      wx.showToast({ title: plainError(err, '照片处理失败，请换一张'), icon: 'none' })
      return
    }

    this.setData({ loadingText: '上传归档…', uploadProgress: 5, loadingStep: 2 })

    const cloudPath = this.genLocalName()
    let fileID
    try {
      fileID = await this.uploadArchive(compressed, cloudPath)
    } catch (err) {
      console.error('[identify] upload failed', err)
      // 2026-12-07：以前这里不管什么原因都提示「检查网络」，线上无法定位。
      // 现在把真实错误码/文案记进埋点（不含图片内容），并区分网络 / 存储权限 / 其它。
      const code = String((err && (err.errCode || err.code)) || '')
      const msg = String((err && (err.errMsg || err.message)) || '').slice(0, 80)
      trackBehavior('identify_upload_fail', 'identification', 'upload', { code, msg })
      this.stopClock()
      const quiet = !this.data.watching || this._hidden
      this.setData({ busy: false, watching: false, uploadProgress: 0, loadingStep: 0 })
      const title = /timeout|超时|ERR_CONNECTION|network|网络/i.test(msg)
        ? '网络有点慢，图片没传上去，请重试'
        : /permission|authority|forbidden|403|不能写|denied/i.test(msg)
          ? '云存储拒绝了这次上传，请联系客服'
          : '上传失败，请重试'
      if (quiet) {
        this.leaveNote({ ok: false, title: '那张没传上去', desc: title, photo: localPath })
        return
      }
      wx.showToast({ title, icon: 'none' })
      return
    }

    this.setData({ loadingText: '正在读它', uploadProgress: 100, loadingStep: 3 })

    try {
      const res = await wx.cloud.callFunction({
        name: 'identifySpecimen',
        data: {
          image_file_id: fileID,
          category_hint: this.data.categoryHint || '',
          entry_source: this.data.entrySource || ''
        },
        config: { timeout: IDENTIFY_CF_TIMEOUT_MS }
      })
      const result = res.result
      if (!result || !result.success) {
        const failure = new Error((result && result.msg) || '识别失败')
        failure.errorType = (result && result.error_type) || ''
        throw failure
      }
      if (!result.data || !result.data.record_id) {
        throw new Error('识别结果不完整，请重试')
      }

      wx.setStorageSync('identify_last_local_preview', compressed)

      this.stopClock()
      trackBehavior('identify_success', 'identification', result.data.record_id, {
        from_cache: !!result.data.from_cache,
        species: (result.data.species_info && result.data.species_info.species_name_zh) || '',
        source: this.data.entrySource
      })
      // 需求 1：单独上报「同图复用」，用于度量重复拍摄/重复上传的拦截效果
      // （identify_start 仍是「尝试」口径，reused / start 即复用率）
      if (result.data.from_cache) {
        trackBehavior('identify_reused', 'identification', result.data.record_id, {
          species: (result.data.species_info && result.data.species_info.species_name_zh) || '',
          source: this.data.entrySource
        })
      }

      const id = result.data.record_id
      const cached = !!result.data.from_cache
      // 人已经离开这一页：结果在「最近鉴定」里，不把人拽回来
      if (this._gone) return
      if (!this.data.watching || this._hidden) {
        const name = (result.data.species_info && result.data.species_info.species_name_zh) || ''
        this.leaveNote({ ok: true, id, cached, title: name ? `鉴定好了 · ${name}` : '鉴定好了', desc: '点开看这一页手记', photo: localPath })
      } else {
        // 读完停半拍：四角收拢 + 轻震，再翻到结果
        try { wx.vibrateShort({ type: 'medium', fail: () => {} }) } catch (e) { /* 旧基础库 */ }
        this.setData({ scanDone: true, loadingText: '读出来了' })
        await new Promise((ok) => setTimeout(ok, 520))
        if (this._gone) return
        this.setData({ busy: false, watching: false, scanDone: false, uploadProgress: 0, loadingStep: 0 })
        this.openResult(id, cached)
      }
      this.loadRecent()
    } catch (err) {
      console.error(err)
      this.stopClock()
      const quiet = !this.data.watching || this._hidden
      this.setData({ busy: false, watching: false, scanDone: false, uploadProgress: 0, loadingStep: 0 })
      trackBehavior('identify_fail', 'identification', 'error', {
        message: (err && err.message) || '',
        source: this.data.entrySource
      })
      const copy = identifyFailureCopy(err)
      if (this._gone) return
      if (quiet) {
        this.leaveNote({ ok: false, title: copy.title, desc: copy.content, photo: localPath })
        return
      }
      openAppModal({
        title: copy.title,
        content: copy.content,
        confirmText: '知道了',
        showCancel: false
      }, this)
    }
  },
  onShareAppMessage() { return pageShareAppMessage("山海造物 · AI 标本鉴定", "/subpackages/feature/identify/index") },
  onShareTimeline() { return pageShareTimeline("山海造物 · AI 标本鉴定") }
})
