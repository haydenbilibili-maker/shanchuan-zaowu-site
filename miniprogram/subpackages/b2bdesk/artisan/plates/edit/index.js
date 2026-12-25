/**
 * 标本师工作台 · 拍手绘并处理（2026-12-25）
 *
 * 四步：① 选图（拍照 / 相册 / 微信聊天里的扫描件）② 对准纸的四个角 ③ 框住画面 ④ 去底微调 + 日签预览 + 填资料提交。
 * 计算都在 utils/plateProcess（只调色与去底，不改线条、不补画）；原图不压缩、单独上传，服务端核对字节数。
 */
const { guardArtisanWorkspace } = require('../../../utils/staffAuth')
const { call, uploadRaw, pickPhoto, pickChatFile, fileBytes, dayText } = require('../../../utils/plateApi')
const P = require('../../../utils/plateProcess')

const WORK_EDGE = 2200 // 处理用的长边；原图照原样另存
const FLAT_EDGE = 1800
const OUT = 1200
const MAX_BYTES = 40 * 1024 * 1024
const MIN_EDGE = 1600
const wait = (ms) => new Promise((r) => setTimeout(r, ms))

Page({
  data: {
    ready: false,
    self: false,
    no: '', day: '', nameZh: '', artist: '', dayNum: '', monthText: '',
    step: 'pick',
    working: '',
    srcPath: '', srcRatio: 1, corners: [], found: false, stageH: 600,
    flatPath: '', flatRatio: 1, flatH: 600, box: null, zoom: 60,
    light: 0, warm: 0, cut: 35,
    tool: 'patch',
    previewPath: '',
    medium: '', sizeText: '', memo: '', source: '',
    submitting: false, progress: '',
    toast: { show: false, title: '' }
  },

  async onLoad(q) {
    const role = await guardArtisanWorkspace()
    if (!role) return
    const d = (k) => { try { return decodeURIComponent((q && q[k]) || '') } catch (e) { return '' } }
    const mmdd = d('mmdd')
    this.setData({
      ready: true, self: d('self') === '1', no: d('no'), day: dayText(mmdd), nameZh: d('nameZh'), artist: d('artist'),
      dayNum: String(Number(mmdd.slice(2)) || ''), monthText: mmdd ? `${Number(mmdd.slice(0, 2))} 月` : '',
      medium: d('medium'), sizeText: d('sizeText'), memo: d('memo'), source: d('source')
    })
    const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync()
    this._rpx = (info.windowWidth || 375) / 750
    this._boxW = 686 * this._rpx
  },

  onUnload() {
    this._gone = true
    this._src = this._flat = this._sq = this._mask = null
  },

  // ———————————— ① 选图 ————————————

  async onPick(e) {
    if (this.data.working) return
    const how = e.currentTarget.dataset.how
    const f = how === 'chat' ? await pickChatFile() : await pickPhoto(how)
    if (!f) return
    const bytes = await fileBytes(f.path, f.bytes)
    if (bytes > MAX_BYTES) return this.toast('图片超过 40 MB，请导出小一点的 JPG')
    this._original = { path: f.path, bytes, from: how === 'chat' ? 'scan' : 'photo' }
    this._turn = 0
    await this.openSource()
  },

  /** 画布上统一方向后再出图给人对角：各机型对照片方向的处理不一样，只认画布里的样子 */
  async openSource() {
    this.setData({ working: '正在打开照片…' })
    try {
      const canvas = await this.node('#workCanvas')
      const img = await this.loadImage(canvas, this._original.path)
      if (Math.min(img.width, img.height) < MIN_EDGE) {
        this.setData({ working: '' })
        return this.toast('图片太小，短边要在 1600 像素以上，请选原图')
      }
      const k = Math.min(1, WORK_EDGE / Math.max(img.width, img.height))
      const iw = Math.round(img.width * k)
      const ih = Math.round(img.height * k)
      const side = this._turn % 2 === 1
      const w = side ? ih : iw
      const h = side ? iw : ih
      canvas.width = w
      canvas.height = h
      const ctx = canvas.getContext('2d', { willReadFrequently: true })
      ctx.save()
      ctx.translate(w / 2, h / 2)
      ctx.rotate((this._turn * Math.PI) / 2)
      ctx.drawImage(img, -iw / 2, -ih / 2, iw, ih)
      ctx.restore()
      this._src = { data: ctx.getImageData(0, 0, w, h).data, w, h }
      // 缩到长边 240 找四角
      const s = Math.max(1, Math.max(w, h) / 240)
      const sw = Math.round(w / s)
      const sh = Math.round(h / s)
      const small = new Uint8ClampedArray(sw * sh * 4)
      for (let y = 0; y < sh; y++) {
        for (let x = 0; x < sw; x++) {
          const p = (Math.min(h - 1, Math.round(y * s)) * w + Math.min(w - 1, Math.round(x * s))) * 4
          const o = (y * sw + x) * 4
          small[o] = this._src.data[p]
          small[o + 1] = this._src.data[p + 1]
          small[o + 2] = this._src.data[p + 2]
          small[o + 3] = 255
        }
      }
      const got = P.detectCorners(small, sw, sh)
      const path = await this.exportCanvas(canvas, w, h, Math.min(1, 1200 / Math.max(w, h)), 'jpg')
      this.setData({
        step: 'corners', working: '', srcPath: path, srcRatio: w / h,
        stageH: this._boxW / (w / h), corners: got.corners, found: got.found
      })
      wx.pageScrollTo({ scrollTop: 0, duration: 0, fail: () => {} })
    } catch (e) {
      this.setData({ working: '' })
      this.toast('照片没有打开，请换一张试试')
    }
  },

  onTurn() {
    if (this.data.working) return
    this._turn = (this._turn + 1) % 4
    this.openSource()
  },

  // ———————————— ② 对四角 ————————————

  onCornerStart(e) {
    const t = e.touches[0]
    const i = Number(e.currentTarget.dataset.i)
    const c = this.data.corners[i]
    this._drag = { i, x: t.clientX, y: t.clientY, cx: c.x, cy: c.y }
  },

  onCornerMove(e) {
    const d = this._drag
    const t = e.touches[0]
    if (!d || !t) return
    const at = (v) => Math.max(0, Math.min(1, v))
    this.setData({
      [`corners[${d.i}]`]: { x: at(d.cx + (t.clientX - d.x) / this._boxW), y: at(d.cy + (t.clientY - d.y) / this.data.stageH) }
    })
  },

  onCornerEnd() {
    this._drag = null
  },

  async onCornersDone() {
    if (this.data.working) return
    if (!P.cornersOk(this.data.corners)) return this.toast('四个角的位置不对，请分别对准纸的四角')
    this.setData({ working: '正在拉平、校色…' })
    await wait(60)
    try {
      const { data, w, h } = this._src
      const size = P.rectSize(this.data.corners, w, h, FLAT_EDGE)
      const flat = P.rectify(data, w, h, this.data.corners, size.width, size.height)
      P.whiten(flat, size.width, size.height)
      this._flat = { data: flat, w: size.width, h: size.height }
      const box = P.contentBox(flat, size.width, size.height)
      const path = await this.exportPixels(flat, size.width, size.height, 'jpg')
      const flatRatio = size.width / size.height
      this._base = Math.min(size.width, size.height)
      this.setData({ step: 'crop', working: '', flatPath: path, flatRatio, flatH: this._boxW / flatRatio, zoom: Math.round((box.size / this._base) * 100) })
      // 框放得进纸里就不出界
      const keep = (c, max) => (box.size <= max ? Math.max(box.size / 2, Math.min(max - box.size / 2, c)) : max / 2)
      this.setBox(keep(box.cx, size.width), keep(box.cy, size.height), box.size)
    } catch (e) {
      this.setData({ working: '' })
      this.toast('没有处理成功，请再试一次')
    }
  },

  // ———————————— ③ 框画面 ————————————

  setBox(cx, cy, size) {
    const f = this._flat
    this._box = { cx: Math.max(0, Math.min(f.w, cx)), cy: Math.max(0, Math.min(f.h, cy)), size }
    const k = this._boxW / f.w
    this.setData({ box: { left: (this._box.cx - size / 2) * k, top: (this._box.cy - size / 2) * k, size: size * k } })
  },

  onBoxStart(e) {
    const t = e.touches[0]
    this._drag = { x: t.clientX, y: t.clientY, cx: this._box.cx, cy: this._box.cy }
  },

  onBoxMove(e) {
    const d = this._drag
    const t = e.touches[0]
    if (!d || !t) return
    const k = this._flat.w / this._boxW
    this.setBox(d.cx + (t.clientX - d.x) * k, d.cy + (t.clientY - d.y) * k, this._box.size)
  },

  onZoom(e) {
    const zoom = Number(e.detail.value)
    this.setBox(this._box.cx, this._box.cy, (this._base * zoom) / 100)
    this.data.zoom = zoom
  },

  async onCropDone() {
    if (this.data.working) return
    this.setData({ working: '正在去掉纸底…' })
    await wait(60)
    try {
      const f = this._flat
      this._sq = P.cropSquare(f.data, f.w, f.h, this._box, OUT)
      this._mask = new Uint8Array(OUT * OUT)
      this._undo = []
      this.setData({ step: 'tone', light: 0, warm: 0, cut: 35, tool: 'patch' })
      await wait(60)
      await this.paint()
      wx.pageScrollTo({ scrollTop: 0, duration: 0, fail: () => {} })
    } catch (e) {
      this.toast('没有处理成功，请再试一次')
    }
    this.setData({ working: '' })
  },

  // ———————————— ④ 去底微调 ————————————

  async paint() {
    const canvas = await this.node('#toneCanvas')
    if (canvas.width !== OUT) { canvas.width = OUT; canvas.height = OUT }
    const ctx = canvas.getContext('2d')
    this._out = P.cutout(this._sq, OUT, { light: this.data.light, warm: this.data.warm, cut: this.data.cut }, this._mask)
    const id = ctx.createImageData(OUT, OUT)
    id.data.set(this._out)
    ctx.putImageData(id, 0, 0)
  },

  async onTone(e) {
    this.setData({ [e.currentTarget.dataset.k]: Number(e.detail.value) })
    await this.paint()
  },

  onTool(e) {
    this.setData({ tool: e.currentTarget.dataset.tool })
  },

  touchAt(e) {
    const t = e.touches[0] || e.changedTouches[0]
    const k = OUT / this._boxW
    return { x: t.x * k, y: t.y * k }
  },

  onBrushStart(e) {
    if (this.data.working) return
    this._undo.push(this._mask.slice())
    if (this._undo.length > 6) this._undo.shift()
    const p = this.touchAt(e)
    if (this.data.tool === 'patch') {
      const n = P.erasePatch(this._sq, this._mask, OUT, p.x, p.y, this.data.cut)
      if (!n) { this._undo.pop(); this.toast('这里有颜色，用「擦掉」慢慢擦') } else this.paint()
      this._last = null
      return
    }
    this._last = p
    this.stroke(p)
  },

  onBrushMove(e) {
    if (!this._last) return
    this.stroke(this.touchAt(e))
  },

  onBrushEnd() {
    this._last = null
    if (this._painting) this._again = true
    else this.paint()
  },

  /** 笔划连成线；画面按帧合并重画，手指快了也跟得上 */
  stroke(p) {
    const a = this._last
    const r = 26
    const mode = this.data.tool === 'keep' ? 2 : 1
    const steps = Math.max(1, Math.ceil(Math.hypot(p.x - a.x, p.y - a.y) / (r / 2)))
    for (let i = 1; i <= steps; i++) P.brush(this._mask, OUT, a.x + ((p.x - a.x) * i) / steps, a.y + ((p.y - a.y) * i) / steps, r, mode)
    this._last = p
    if (this._painting) { this._again = true; return }
    this._painting = true
    const run = () => this.paint().then(() => {
      if (this._again && !this._gone) { this._again = false; return wait(16).then(run) }
      this._painting = false
      return null
    })
    run()
  },

  async onUndo() {
    if (!this._undo || !this._undo.length) return this.toast('没有可以撤回的了')
    this._mask = this._undo.pop()
    await this.paint()
  },

  async onToneDone() {
    if (this.data.working) return
    this.setData({ working: '正在生成日签图…' })
    try {
      await this.paint()
      const canvas = await this.node('#toneCanvas')
      const path = await this.exportCanvas(canvas, OUT, OUT, 1, 'png')
      this.setData({ step: 'send', previewPath: path, working: '' })
      wx.pageScrollTo({ scrollTop: 0, duration: 0, fail: () => {} })
    } catch (e) {
      this.setData({ working: '' })
      this.toast('没有生成出来，请再试一次')
    }
  },

  // ———————————— 填资料、提交 ————————————

  onInput(e) {
    this.setData({ [e.currentTarget.dataset.k]: e.detail.value })
  },

  onBack() {
    if (this.data.working || this.data.submitting) return
    const back = { corners: 'pick', crop: 'corners', tone: 'crop', send: 'tone' }[this.data.step]
    if (!back) return
    this.setData({ step: back })
    if (back === 'tone') setTimeout(() => this.paint(), 60)
  },

  async onSubmit() {
    if (this.data.submitting) return
    const d = this.data
    if (!String(d.medium).trim()) return this.toast('请填画材')
    if (!String(d.sizeText).trim()) return this.toast('请填画的尺寸')
    if (!String(d.source).trim()) return this.toast('请填参考来源')
    this.setData({ submitting: true, progress: '上传原图…' })
    try {
      // 原图传过就不再重传（提交失败重试时省流量）
      if (!this._original.fileID) {
        this._original.fileID = await uploadRaw(d.no, 'original', this._original.path, (p) => this.setData({ progress: `上传原图 ${p}%` }))
      }
      this.setData({ progress: '上传日签图…' })
      const plateID = await uploadRaw(d.no, 'plate', d.previewPath)
      this.setData({ progress: '正在核对…' })
      await call('submitPlate', {
        no: d.no, originalID: this._original.fileID, originalBytes: this._original.bytes, plateID,
        medium: d.medium, sizeText: d.sizeText, memo: d.memo, source: d.source, from: this._original.from
      })
      this.setData({ step: 'done', submitting: false })
    } catch (e) {
      // 核对出原图没传完整：下次重试要重新上传
      if (/没有传完整|没有传好/.test(e.message)) this._original.fileID = ''
      this.setData({ submitting: false })
      this.toast(e.message)
    }
  },

  onDone() {
    wx.navigateBack({ fail: () => wx.redirectTo({ url: '/subpackages/b2bdesk/artisan/plates/index' }) })
  },

  // ———————————— 画布工具 ————————————

  node(sel) {
    return new Promise((resolve, reject) => {
      wx.createSelectorQuery().in(this).select(sel).fields({ node: true, size: true })
        .exec((r) => (r && r[0] && r[0].node ? resolve(r[0].node) : reject(new Error('no canvas'))))
    })
  },

  loadImage(canvas, src) {
    return new Promise((resolve, reject) => {
      const img = canvas.createImage()
      img.onload = () => resolve(img)
      img.onerror = () => reject(new Error('image'))
      img.src = src
    })
  },

  exportCanvas(canvas, w, h, scale, fileType) {
    return new Promise((resolve, reject) => {
      wx.canvasToTempFilePath({
        canvas, x: 0, y: 0, width: w, height: h, destWidth: Math.round(w * scale), destHeight: Math.round(h * scale), fileType, quality: 0.9,
        success: (r) => resolve(r.tempFilePath), fail: reject
      }, this)
    })
  },

  async exportPixels(data, w, h, fileType) {
    const canvas = await this.node('#workCanvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    const id = ctx.createImageData(w, h)
    id.data.set(data)
    ctx.putImageData(id, 0, 0)
    return this.exportCanvas(canvas, w, h, Math.min(1, 1200 / Math.max(w, h)), fileType)
  },

  /** 临时图显示不出（内存紧张时个别机型会清掉临时文件）：退回上一步重做，原图还在 */
  onImgError() {
    this.toast('图片没有显示出来，请回上一步重做')
  },

  toast(title) {
    this.setData({ toast: { show: true, title } })
  },

  onToastClose() {
    this.setData({ 'toast.show': false })
  }
})
