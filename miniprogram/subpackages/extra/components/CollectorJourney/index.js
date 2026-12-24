/**
 * 藏家成长线 · 藏家护照（2026-11-30 全局扫描审计 J；2026-12-01 产品负责人点名「各功能串联、继续深度做」）
 *
 * 2026-12-01 升级：
 *   - 全量改为「藏家护照」：六站各一枚邮戳（与订单邮戳同一套油印系统，图在主包 assets/postmarks/st-*.png），
 *     走到的站盖戳并写上首次到达的日子，没走到的是虚线空位 + 「去盖章」；
 *   - 里程碑：本机记下已见过的站，新走完一站时，邮戳落印一次，并在紧凑行里写「新盖一枚「x」· 下一站 y」；
 *     第一次看到护照时不补庆祝（以免一次性把旧站全部「新盖」）；
 *   - 紧凑行左半（称号）进护照、右半（下一步）去下一站；在成就页本身不出「进护照」。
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
const SEEN_KEY = 'collector_journey_seen_v1'
const PASSPORT_URL = '/subpackages/extra/user/achievements/index?from=journey'

/**
 * 开关门禁（2026-12-01 产品负责人：AI / 博物君关闭后，护照与「继续探索」都不得保留入口）。
 * 组件会读本地缓存（关闭之前写下的六站）→ 渲染前按当前开关再裁一次；服务端已 fail-closed，
 * 这里只兜缓存与取数失败时的旧数据。函数内 require，避免把顶层依赖带进宿主页。
 */
function gateByFlags (j) {
  try {
    const flags = (require('../../../../utils/contentDisplayFlags').getCachedContentDisplayFlags() || {}).flags || {}
    const closed = { identify: flags.showAiIdentify !== true, guide: flags.museumGuideOpen !== true }
    if (!closed.identify && !closed.guide) return j
    const stages = (j.stages || []).filter((s) => s && !closed[s.key])
    if (!stages.length) return j
    const total = stages.length
    const doneCount = stages.filter((s) => s.done).length
    let next = j.next
    if (next && closed[next.key]) {
      const first = stages.find((s) => !s.done)
      next = first
        ? { key: first.key, title: first.title, hint: first.hint, cta: first.cta, url: first.url, navType: first.navType }
        : { key: 'atlas_more', title: '继续点亮图鉴', hint: '把认识的物种收进山海图鉴', cta: '翻开图鉴', url: '/subpackages/feature/collection/index', navType: 'page' }
    }
    return Object.assign({}, j, {
      stages,
      total,
      doneCount,
      percent: Math.round((doneCount / total) * 100),
      next,
      revisit: (j.revisit || []).filter((it) => it && !closed[it.key])
    })
  } catch (e) { return j }
}




function currentRoute() {
  try {
    const ps = getCurrentPages()
    const p = ps && ps[ps.length - 1]
    return p && p.route ? `/${p.route}` : ''
  } catch (e) { return '' }
}

const samePage = (url, route) => !!(url && route && String(url).split('?')[0] === route)

/**
 * 「下一站」不得指回当前页（2026-12-01 真机：山海图鉴页提示「继续点亮图鉴」→ 点了还在图鉴页，死循环）。
 * 云端给的 next 指向当前页时：改取下一个没走完、且不在当前页的站；都没有就「翻开藏家护照」；
 * 本身就在护照（成就页）时返回 null（不出下一站）。
 */
function resolveNext(raw, route) {
  const next = raw && raw.next
  if (next && !samePage(next.url, route)) return next
  const other = ((raw && raw.stages) || []).find((s) => !s.done && !samePage(s.url, route))
  if (other) {
    return { key: other.key, title: other.title, hint: other.hint, cta: other.cta, url: other.url, navType: other.navType }
  }
  if (samePage(PASSPORT_URL, route)) return null
  return { key: 'passport', title: '翻开藏家护照', hint: '看看你盖过的邮戳', cta: '翻开护照', url: PASSPORT_URL, navType: 'page' }
}

/** 新走完的站：和本机记下的「已见过的站」比；第一次见护照只记不庆祝 */
function diffFresh(stages) {
  const done = stages.filter((s) => s.done).map((s) => s.key)
  let seen = null
  try {
    const raw = wx.getStorageSync(SEEN_KEY)
    if (raw && Array.isArray(raw.keys)) seen = raw.keys
  } catch (e) { /* ignore */ }
  try { wx.setStorageSync(SEEN_KEY, { keys: done, at: Date.now() }) } catch (e) { /* ignore */ }
  if (!seen) return []
  return done.filter((k) => seen.indexOf(k) === -1)
}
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
    trackInset: 8.333,
    milestone: null,
    showPassportLink: true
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
      this.setData({ showPassportLink: this.properties.from !== 'achievements' })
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
    _apply(raw) {
      raw = gateByFlags(raw)
      const fresh = diffFresh(raw.stages || [])
      // 旧版云函数没有 stamp / date 字段时补默认（邮戳无日期）
      const stages = (raw.stages || []).map((s) => Object.assign({}, s, {
        stamp: s.stamp || `st-${s.key}`,
        date: s.date || '',
        fresh: fresh.indexOf(s.key) !== -1
      }))
      const j = Object.assign({}, raw, { stages, next: resolveNext(Object.assign({}, raw, { stages }), currentRoute()) })
      const total = stages.length || 1
      const firstFresh = stages.find((s) => s.fresh) || null
      const patch = { j, fill: lineFill(j), trackInset: Math.round((50 / total) * 1000) / 1000 }
      if (firstFresh) {
        patch.milestone = { key: firstFresh.key, short: firstFresh.short, title: firstFresh.title, stamp: firstFresh.stamp, date: firstFresh.date }
        track('user_journey_milestone', firstFresh.key, this.properties.from)
        try { wx.vibrateShort({ type: 'light' }) } catch (e) { /* ignore */ }
      }
      this.setData(patch)
    },

    onPassport() {
      if (!this.data.showPassportLink) return
      track('user_journey_go', 'passport', this.properties.from)
      wx.navigateTo({ url: PASSPORT_URL, fail: () => {} })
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
      // 告诉宿主有没有东西可显示（没有时宿主要给别的入口）
      this.triggerEvent('state', { ready: !!this.data.j })
      if (this._viewReported || !this.data.j) return
      this._viewReported = true
      track('user_journey_view', this.data.mode, this.properties.from)
    },

    _go(url, navType, key) {
      if (!url) return
      // 去往的就是当前页：不再 navigateTo 自己（叠一层同样的页面 = 死循环）
      if (samePage(url, currentRoute())) return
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

    onRevisit(e) {
      const i = Number((e.currentTarget.dataset || {}).i) || 0
      const it = ((this.data.j && this.data.j.revisit) || [])[i]
      if (it) this._go(it.url, it.navType, it.key)
    },

    onStage(e) {
      const key = e.currentTarget.dataset.key
      const s = (this.data.j && this.data.j.stages || []).find((x) => x.key === key)
      if (s) this._go(s.url, s.navType, s.key)
    }
  }
})

// 供守卫 test:collector-journey 直接校验「下一站不指回当前页」
if (typeof module !== 'undefined' && module.exports) module.exports.resolveNext = resolveNext
