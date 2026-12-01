const {
  COPY,
  subscribeSensitiveReveal,
  shouldVeilById,
  markSensitiveRevealed,
  clearSensitiveRevealed,
  hasSensitiveBlurPref,
  getSensitiveBlurPref,
  persistSensitiveBlurPref,
  subscribeSensitiveBlurPref,
  PREF_VEIL,
  PREF_CLEAR
} = require('../../utils/sensitiveBlur')
const { getWindowInfo } = require('../../utils/systemInfo')

/** 「掩上」恒为动作词（2026-12-01 再设计） */
function badgeForPref() {
  return COPY.badge
}

const PREF_STRIP_MS = 9000

/** 详情 hero：徽章避让胶囊；放在胶囊行下方，避免与导航分享/购物车叠层 */
function getHeroBadgeStyle() {
  const win = getWindowInfo()
  const windowWidth = win.windowWidth || 375
  let menu = null
  try {
    menu = wx.getMenuButtonBoundingClientRect()
  } catch (e) { /* ignore */ }
  if (!menu || !menu.width) {
    const status = win.statusBarHeight || 44
    menu = {
      left: windowWidth - 96,
      top: status + 6,
      height: 32,
      bottom: status + 38
    }
  }
  const gap = 8
  const right = Math.max(12, Math.round(windowWidth - menu.left + gap))
  const top = Math.max(12, Math.round((menu.bottom || (menu.top + menu.height)) + gap))
  return `right:${right}px;top:${top}px;bottom:auto;`
}

/**
 * 柜门轻掩（敏感形态藏品封面门控）—— 2026-12-01 产品负责人点名再设计
 *
 * 样子：图在后面虚化；前面两扇「棱纹磨砂玻璃」柜门，中梃一对黄铜门钮，门上一张馆签（CABINET · 柜门轻掩）。
 * 开柜：轻触任意处 → 两扇门向两侧推开（带一点透视转角），同时图由虚变实；轻震一下。
 * 掩上：角标 / 详情导航「掩上」→ 门合上。同一商品在页面上出现多次时，开 / 掩同步。
 * 偏好：只在详情头图首次开柜后，在图底部给一条不打断的「门边小签」：以后此类藏品 直接展示 / 继续轻掩；
 *      9 秒不选自动收起（不记偏好，下次再问）。列表卡上只开柜、不提问（旧版每处都弹确认框，打断浏览）。
 * 事件：change { veiled, enabled, badge }（详情页据此同步导航「掩上」钮）。
 */
Component({
  options: {
    multipleSlots: false
  },
  properties: {
    /** 是否启用敏感门控 */
    enabled: { type: Boolean, value: false },
    productId: { type: String, value: '' },
    /** card | hero | thumb */
    size: { type: String, value: 'card' },
    /** 为 false 时不渲染角标（详情页改由导航栏承载） */
    showBadge: { type: Boolean, value: true }
  },
  data: {
    veiled: false,
    kicker: COPY.kicker,
    title: COPY.title,
    sub: COPY.sub,
    badge: COPY.badge,
    badgeStyle: '',
    showPrefStrip: false,
    prefSaving: false,
    prefTitle: COPY.prefTitle,
    prefBody: COPY.prefBody,
    prefKeep: COPY.prefKeep,
    prefClear: COPY.prefClear
  },
  lifetimes: {
    attached() {
      this._unsubPref = subscribeSensitiveBlurPref(() => this.syncVeil())
      this._unsubReveal = subscribeSensitiveReveal((key) => {
        if (key && String(key) === String(this.properties.productId || '')) this.syncVeil()
      })
      this.applySizeCopy(this.properties.size)
      this.syncBadgeStyle()
      this.syncVeil()
    },
    detached() {
      if (typeof this._unsubPref === 'function') this._unsubPref()
      if (typeof this._unsubReveal === 'function') this._unsubReveal()
      this._unsubPref = null
      this._unsubReveal = null
      this.clearPrefTimer()
    }
  },
  pageLifetimes: {
    show() {
      this.syncBadgeStyle()
      this.syncVeil()
    },
    hide() {
      // 离页就收起门边小签（不记偏好）
      if (this.data.showPrefStrip) this.setData({ showPrefStrip: false })
      this.clearPrefTimer()
    }
  },
  observers: {
    'enabled, productId'() { this.syncVeil() },
    size(size) {
      this.applySizeCopy(size)
      this.syncBadgeStyle()
    }
  },
  methods: {
    applySizeCopy(size) {
      if (size === 'thumb') this.setData({ title: COPY.thumbTitle, sub: '' })
      else if (size === 'hero') this.setData({ title: COPY.heroTitle, sub: COPY.heroSub })
      else this.setData({ title: COPY.title, sub: COPY.sub })
    },
    syncBadgeStyle() {
      const style = this.properties.size === 'hero' ? getHeroBadgeStyle() : ''
      if (style !== this.data.badgeStyle) this.setData({ badgeStyle: style })
    },
    syncVeil() {
      const on = !!this.properties.enabled
      const veiled = on && shouldVeilById(this.properties.productId)
      const badge = badgeForPref()
      if (veiled !== this.data.veiled || badge !== this.data.badge) this.setData({ veiled, badge })
      this.triggerEvent('change', { veiled, enabled: on, badge })
    },
    onReveal() {
      if (!this.properties.enabled || !this.data.veiled) return
      try { wx.vibrateShort({ type: 'light' }) } catch (e) { /* ignore */ }
      markSensitiveRevealed(this.properties.productId)
      const badge = badgeForPref()
      this.setData({ veiled: false, badge })
      this.triggerEvent('change', { veiled: false, enabled: true, badge })
      if (this.properties.size === 'hero' && !hasSensitiveBlurPref()) this.openPrefStrip()
    },
    onVeil() {
      if (!this.properties.enabled || this.data.veiled) return
      clearSensitiveRevealed(this.properties.productId)
      const badge = badgeForPref()
      this.setData({ veiled: true, badge, showPrefStrip: false })
      this.clearPrefTimer()
      this.triggerEvent('change', { veiled: true, enabled: true, badge })
    },
    openPrefStrip() {
      this.clearPrefTimer()
      // 等柜门推开动画走完再出小签，不和开门抢视线
      this._prefDelay = setTimeout(() => {
        this.setData({ showPrefStrip: true })
        this._prefTimer = setTimeout(() => this.setData({ showPrefStrip: false }), PREF_STRIP_MS)
      }, 640)
    },
    clearPrefTimer() {
      if (this._prefTimer) { clearTimeout(this._prefTimer); this._prefTimer = null }
      if (this._prefDelay) { clearTimeout(this._prefDelay); this._prefDelay = null }
    },
    onPrefDismiss() {
      this.clearPrefTimer()
      this.setData({ showPrefStrip: false })
    },
    noop() {},
    async onPrefKeep() {
      if (this.data.prefSaving) return
      this.clearPrefTimer()
      this.setData({ prefSaving: true })
      try {
        await persistSensitiveBlurPref(PREF_VEIL)
        this.setData({ showPrefStrip: false })
      } finally {
        this.setData({ prefSaving: false })
      }
    },
    async onPrefClear() {
      if (this.data.prefSaving) return
      this.clearPrefTimer()
      this.setData({ prefSaving: true })
      try {
        await persistSensitiveBlurPref(PREF_CLEAR)
        this.setData({ showPrefStrip: false })
        this.syncVeil()
      } finally {
        this.setData({ prefSaving: false })
      }
    }
  }
})
