/**
 * 超管工作台「节日皮肤」（2026-12-07 多皮肤模式）
 *
 * 每套皮肤三档：关闭 / 按档期（北京时间 MM-DD，含首尾，可跨年）/ 立即开启；「立即开启」优先于「按档期」。
 * 生效判定在服务端（getContentDisplayFlags 按北京时间算出 flags.skin），用户端随内容开关缓存最长约 10 分钟跟上。
 * 「在本机预览」只写这台手机的本地记录（2 小时自动失效），不影响任何用户 —— 先看效果再决定开不开。
 * 门禁：磁贴仅超管可见（menu.skinConfig 只进 SUPER_ADMIN_MENUS）；页内 guardStaffPage('super_admin')；云函数 saveSkin 再判超管。
 * 皮肤配置存 app_skin_config/main，**不混进内容开关文档**（内容开关的保存是整份覆盖，会把皮肤冲掉）。
 */
const { guardStaffPage } = require('../utils/staffAuth')
const { setSkinPreview, previewSkinId } = require('../../../utils/skin')
const { invalidateContentDisplayFlags } = require('../../../utils/contentDisplayFlags')

const FN = 'getContentDisplayFlags'

/** 与云函数 SKIN_REGISTRY 同一份 id（守卫 check:skins 比对） */
const SKINS = [
  {
    id: 'christmas',
    name: '圣诞',
    en: 'CHRISTMAS',
    desc: '首页松枝花环与轻雪、节日卡（去礼赠）、Tab 栏花环线与小星、馆藏 / 购物车 / 我的页顶花环。',
    window: { from: '12-18', to: '12-26' },
    swatches: ['#4F7A5E', '#C2463A', '#C4A76C', '#F4EFE6']
  }
]

const MODES = [
  { key: 'off', label: '关闭' },
  { key: 'auto', label: '按档期' },
  { key: 'on', label: '立即开启' }
]

function cstMmdd() {
  const t = new Date(Date.now() + 8 * 3600 * 1000)
  return `${String(t.getUTCMonth() + 1).padStart(2, '0')}-${String(t.getUTCDate()).padStart(2, '0')}`
}

function inWindow(mmdd, from, to) {
  return from <= to ? mmdd >= from && mmdd <= to : mmdd >= from || mmdd <= to
}

function statusOf(s, today) {
  if (s.mode === 'on') return { text: '已开启 · 全部用户可见', tone: 'on' }
  if (s.mode === 'auto') {
    return inWindow(today, s.from, s.to)
      ? { text: `档期中 · 到 ${s.to} 自动收起`, tone: 'on' }
      : { text: `等档期 · ${s.from} 自动换上`, tone: 'wait' }
  }
  return { text: '未开启', tone: 'off' }
}

Page({
  data: {
    ready: false,
    loading: true,
    saving: false,
    dirty: false,
    modes: MODES,
    rows: [],
    activeText: '',
    preview: '',
    hint: ''
  },

  async onLoad() {
    const staff = await guardStaffPage('super_admin')
    if (!staff) return
    this.setData({ ready: true, preview: previewSkinId() || '' })
    await this.load()
  },

  onUnload() {
    clearTimeout(this._hintTimer)
  },

  async onPullDownRefresh() {
    try {
      await this.load()
    } finally {
      wx.stopPullDownRefresh()
    }
  },

  hint(text) {
    this.setData({ hint: text })
    clearTimeout(this._hintTimer)
    this._hintTimer = setTimeout(() => this.setData({ hint: '' }), 2600)
  },

  async load() {
    this.setData({ loading: true })
    try {
      const res = await wx.cloud.callFunction({ name: FN, data: { action: 'get' } })
      const out = (res && res.result) || {}
      const cfg = (out.skinConfig && out.skinConfig.skins) || {}
      const active = out.flags && out.flags.skin
      this.applyRows(SKINS.map((k) => {
        const c = cfg[k.id] || {}
        return { mode: c.mode || 'off', from: c.from || k.window.from, to: c.to || k.window.to }
      }), active)
      this.setData({ loading: false, dirty: false })
    } catch (e) {
      this.applyRows(SKINS.map((k) => ({ mode: 'off', from: k.window.from, to: k.window.to })), null)
      this.setData({ loading: false })
      this.hint('没有读到皮肤设置，下拉再试一次')
    }
  },

  applyRows(confs, active) {
    const today = cstMmdd()
    const rows = SKINS.map((k, i) => {
      const c = confs[i]
      return Object.assign({}, k, c, { status: statusOf(c, today), fromDate: `2026-${c.from}`, toDate: `2026-${c.to}` })
    })
    const live = active && rows.find((r) => r.id === active.id)
    this.setData({ rows, activeText: live ? `${live.name}皮肤生效中` : '默认皮肤' })
  },

  patchRow(i, patch) {
    const confs = this.data.rows.map((r) => ({ mode: r.mode, from: r.from, to: r.to }))
    Object.assign(confs[i], patch)
    this.applyRows(confs, null)
    this.setData({ dirty: true, activeText: '有改动未保存' })
  },

  onMode(e) {
    const i = Number(e.currentTarget.dataset.i)
    const mode = e.currentTarget.dataset.mode
    if (!this.data.rows[i] || this.data.rows[i].mode === mode) return
    this.patchRow(i, { mode })
  },

  onFrom(e) {
    const i = Number(e.currentTarget.dataset.i)
    this.patchRow(i, { from: String(e.detail.value || '').slice(5) })
  },

  onTo(e) {
    const i = Number(e.currentTarget.dataset.i)
    this.patchRow(i, { to: String(e.detail.value || '').slice(5) })
  },

  onPreview(e) {
    const id = e.currentTarget.dataset.id
    if (this.data.preview === id) {
      setSkinPreview('')
      this.setData({ preview: '' })
      this.hint('已结束本机预览')
      return
    }
    setSkinPreview(id, 2)
    this.setData({ preview: id })
    this.hint('本机预览已开（2 小时），回首页看看效果')
  },

  async onSave() {
    if (this.data.saving || !this.data.dirty) return
    const skins = {}
    this.data.rows.forEach((r) => { skins[r.id] = { mode: r.mode, from: r.from, to: r.to } })
    this.setData({ saving: true })
    try {
      const res = await wx.cloud.callFunction({ name: FN, data: { action: 'saveSkin', skins } })
      const out = (res && res.result) || {}
      if (!out.success) {
        this.setData({ saving: false })
        this.hint(out.msg || '保存没有成功')
        return
      }
      try { invalidateContentDisplayFlags() } catch (err) { /* ignore */ }
      this.applyRows(this.data.rows.map((r) => ({ mode: r.mode, from: r.from, to: r.to })), out.skin)
      this.setData({ saving: false, dirty: false })
      this.hint('已保存。用户端约 10 分钟内跟上')
    } catch (e) {
      this.setData({ saving: false })
      this.hint('保存没有成功，稍后再试')
    }
  }
})
