/**
 * 藏家成长线（2026-11-30 全局扫描审计 J）
 *
 * 一条线串起六站：鉴定 → 图鉴 → 博物君 → 成就 → 入藏 → 到店，并给出「下一步」。
 * 数据来自 getUserAchievements（view: 'journey'），口径与开关裁剪全在云端（AI 两站关闭时整站不下发）。
 *
 * 用法：
 *   <collector-journey mode="full" from="achievements" journey="{{journey}}" />   全量：节点线 + 六站清单 + 下一步
 *   <collector-journey mode="compact" from="identify" />                         紧凑：一行称号 + 进度点 + 下一步（自取数）
 *
 * 纪律：取不到数据就整块不渲染（VIS3 纪律 06「空就隐藏」）；只用描边按钮（纪律 03）；不弹原生弹窗。
 * 本组件在 feature 与 extra 各一份（分包不可互引），副本登记在 scripts/subpackage-mirrors.json，须逐字一致。
 */
const CACHE_KEY = 'collector_journey_v1'
const CACHE_TTL_MS = 60 * 1000

function readCache() {
  try {
    const c = wx.getStorageSync(CACHE_KEY)
    if (c && c.data && c.at) return c
  } catch (e) { /* ignore */ }
  return null
}

function writeCache(data) {
  try { wx.setStorageSync(CACHE_KEY, { at: Date.now(), data }) } catch (e) { /* ignore */ }
}

/** 节点线填充：从第一站起连续走完的站数决定（不连续的已完成站只点亮节点，不画穿过未完成站的线） */
function lineFill(j) {
  const stages = (j && j.stages) || []
  const total = stages.length
  let run = 0
  while (run < total && stages[run].done) run += 1
  if (total < 2 || run < 2) return 0
  // 轨道从第一个节点中心到最后一个节点中心，占容器宽度的 (total - 1) / total
  return Math.round(((run - 1) / total) * 10000) / 100
}

function track(action, step, from) {
  try {
    const { trackBehavior } = require('../../../../utils/trackBehavior')
    trackBehavior(action, 'journey', step || 'main', { step: step || '', source: from || '' })
  } catch (e) { /* 埋点不得打断页面 */ }
}

Component({
  options: { addGlobalClass: true },

  properties: {
    mode: { type: String, value: 'compact' },
    from: { type: String, value: '' },
    /** 页面已取到 journey 时直接传入（如成就页），不再自取 */
    journey: { type: Object, value: null }
  },

  data: {
    j: null,
    fill: 0,
    trackInset: 8.333
  },

  observers: {
    journey(v) {
      if (v && v.stages) {
        this._apply(v)
        writeCache(v)
      }
    }
  },

  lifetimes: {
    attached() {
      if (this.data.journey && this.data.journey.stages) return
      const cached = readCache()
      if (cached) this._apply(cached.data)
      this.load(!cached || Date.now() - cached.at > CACHE_TTL_MS)
    }
  },

  pageLifetimes: {
    show() {
      // 从下一站回来时刷新（走完一站，称号与下一步应立即变化）
      if (this.data.journey && this.data.journey.stages) return
      if (this._loadedOnce) this.load(true)
    }
  },

  methods: {
    _apply(j) {
      const total = (j.stages || []).length || 1
      this.setData({ j, fill: lineFill(j), trackInset: Math.round((50 / total) * 1000) / 1000 })
    },

    async load(network) {
      this._loadedOnce = true
      if (!network) {
        this._reportView()
        return
      }
      try {
        const res = await wx.cloud.callFunction({ name: 'getUserAchievements', data: { view: 'journey' } })
        const r = res && res.result
        const j = r && r.success && r.data && r.data.journey
        if (j && Array.isArray(j.stages) && j.stages.length) {
          this._apply(j)
          writeCache(j)
        }
      } catch (e) { /* 取数失败：保留缓存；无缓存则整块不渲染 */ }
      this._reportView()
    },

    _reportView() {
      if (this._viewReported || !this.data.j) return
      this._viewReported = true
      track('user_journey_view', this.data.mode, this.properties.from)
    },

    _go(url, navType, key) {
      if (!url) return
      track('user_journey_go', key, this.properties.from)
      if (navType === 'tab') {
        wx.switchTab({ url: url.split('?')[0] })
        return
      }
      wx.navigateTo({
        url,
        fail: () => wx.redirectTo({ url, fail: () => {} })
      })
    },

    onNext() {
      const n = this.data.j && this.data.j.next
      if (n) this._go(n.url, n.navType, n.key)
    },

    onStage(e) {
      const key = e.currentTarget.dataset.key
      const s = (this.data.j && this.data.j.stages || []).find((x) => x.key === key)
      if (s) this._go(s.url, s.navType, s.key)
    }
  }
})
