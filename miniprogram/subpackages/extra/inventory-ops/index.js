/**
 * 库存管理 — 观测台 + 明细
 *   总览：成品 + 原材料聚合信号灯
 *   明细 Tab1 成品：studio_inventory / 飞书「成品库存」
 *   明细 Tab2 原材料：studio_raw_inventory / 飞书「库存管理」
 */
const { guardStaffPage } = require('../utils/staffAuth')
const { formatCloudFnError } = require('../utils/memberScan')
const { parseStudioInventoryText } = require('../utils/studioInventoryParse')

const FN_FINISHED = 'manageStudioInventory'
const FN_RAW = 'manageStudioRawInventory'

const FINISHED_NOTE =
  '已做好的藏品成品台账。粘贴群公告盘点 → 按盘点日快照覆盖；对应飞书「成品库存」。'
const RAW_NOTE =
  '多平台进货的原材料台账。对应飞书「库存管理」，与成品库存分柜存放。'

function money(n) {
  const v = Number(n)
  if (!Number.isFinite(v)) return '0'
  return v.toLocaleString('zh-CN', { maximumFractionDigits: 2 })
}

function withPct(list, mode) {
  const rows = Array.isArray(list) ? list : []
  const max = Math.max(
    1,
    ...rows.map((r) => {
      if (mode === 'count') return Number(r.count) || 0
      if (mode === 'qty') return Number(r.qty) || 0
      return Number(r.amount) || Number(r.qty) || Number(r.count) || 0
    })
  )
  return rows.map((r) => {
    const amount = Number(r.amount) || 0
    const qty = Number(r.qty) || 0
    const count = Number(r.count) || 0
    const base = mode === 'count' ? count : mode === 'qty' ? qty : amount || qty || count
    return {
      key: r.key || r.label,
      label: r.label || r.key || '',
      amount,
      qty,
      count,
      amountText:
        mode === 'count'
          ? String(count)
          : mode === 'qty'
            ? String(qty)
            : amount
              ? money(amount)
              : String(qty || count),
      pct: Math.round((base / max) * 100)
    }
  })
}

function formatUpdatedAt(ts) {
  const n = Number(ts) || 0
  if (!n) return ''
  const d = new Date(n)
  if (Number.isNaN(d.getTime())) return ''
  const pad = (x) => (x < 10 ? `0${x}` : String(x))
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function buildLocalGroups(list) {
  const map = Object.create(null)
  const order = []
  ;(list || []).forEach((row) => {
    const key = String((row && row.groupName) || '').trim() || '未分组'
    if (!map[key]) {
      map[key] = {
        key,
        name: key,
        items: [],
        totalQty: 0,
        skuCount: 0,
        collapsed: false
      }
      order.push(key)
    }
    map[key].items.push(row)
    map[key].totalQty += Number(row.qty) || 0
    map[key].skuCount += 1
  })
  return order.map((k) => map[k])
}

function normalizeTab(raw) {
  const s = String(raw || '').trim().toLowerCase()
  if (s === 'raw' || s === '原材料' || s === 'raw_materials') return 'raw'
  return 'finished'
}

Page({
  data: {
    ready: false,
    loading: false,
    dashLoading: false,
    tipTone: 'info',
    tipText: '',
    dashError: '',
    finishedListError: false,
    rawListError: false,
    formTip: '',
    commitPending: false,
    snapTip: '',
    committing: false,
    saving: false,
    viewMode: 'overview',
    activeTab: 'finished',
    finishedNote: FINISHED_NOTE,
    rawNote: RAW_NOTE,
    keyword: '',

    // 成品
    groupFilter: '',
    groupFilterIndex: 0,
    groupFilterNames: ['全部分组'],
    groupFilterValues: [''],
    dateFilter: '',
    dateFilterIndex: 0,
    dateFilterNames: ['当前台账'],
    dateFilterValues: [''],
    list: [],
    groups: [],
    summary: {
      count: 0,
      skuCount: 0,
      totalQty: 0,
      groupCount: 0,
      inventoryDate: '',
      fromSnapshot: false
    },
    metaNote: '',
    sourceLabel: '',
    snapshots: [],
    showPaste: false,
    // 2026-11-27 出入库流水：盘点差异 / 单品流水 / 唯一件登记
    diff: null,
    diffLoading: false,
    showMoves: false,
    movesRow: null,
    movesList: [],
    movesLoading: false,
    adjustDelta: '',
    adjustReason: '',
    adjustBusy: false,
    showUnique: false,
    uniqueForm: { itemName: '', spec: '', serialNo: '', note: '' },
    uniqueBusy: false,
    pasteText: '',
    preview: null,
    previewError: '',

    // 原材料
    rawList: [],
    rawSummary: {
      count: 0,
      totalQty: 0,
      stockValue: 0,
      stockValueText: '0',
      lowStockCount: 0
    },
    rawCategoryIndex: 0,
    rawCategoryNames: ['全部分类', '工具', '藏品'],
    rawCategoryValues: ['', '工具', '藏品'],
    showRawForm: false,
    rawEditingId: '',
    formCategoryIndex: 0,
    formCategoryNames: ['工具', '藏品'],
    rawForm: {
      itemName: '',
      spec: '',
      category: '工具',
      qty: '0',
      unitPrice: '',
      locationText: '',
      note: ''
    },

    // dashboard
    sourceOpen: false,
    legendOpen: false,
    detailOpen: false,
    sectionOpen: {
      finished: true,
      raw: false,
      low: false
    },
    listMore: { finished: false, raw: false },
    sourceNote: '',
    verdict: null,
    signalBoard: {
      items: [],
      summary: { ok: 0, warn: 0, danger: 0 },
      rulesNote: ''
    },
    kpis: null,
    structure: [],
    charts: {
      byFinishedGroup: [],
      byRawCategory: [],
      topFinished: [],
      topFinishedView: [],
      topFinishedMore: 0,
      topRawByValue: [],
      topRawView: [],
      topRawMore: 0,
      lowStockItems: []
    },
    dashLoaded: false
  },

  _keywordTimer: null,
  _collapseMap: {},

  async onLoad(query) {
    const role = await guardStaffPage('manager')
    if (!role) return
    const tab = normalizeTab((query && (query.tab || query.type)) || 'finished')
    const openDetail = !!(query && (query.tab || query.type))
    this.setData({
      ready: true,
      activeTab: tab,
      viewMode: openDetail ? 'detail' : 'overview'
    })
    if (openDetail) {
      await this.reloadActive()
    } else {
      await Promise.all([this.loadDashboard(), this.reloadActive()])
    }
  },

  onUnload() {
    if (this._keywordTimer) clearTimeout(this._keywordTimer)
  },

  onPullDownRefresh() {
    const tasks =
      this.data.viewMode === 'overview'
        ? [this.loadDashboard(), this.reloadActive()]
        : [this.reloadActive()]
    Promise.all(tasks).finally(() => wx.stopPullDownRefresh())
  },

  switchView(e) {
    const mode = String((e.currentTarget.dataset || {}).mode || '')
    if (!mode || mode === this.data.viewMode) return
    this.setData({ viewMode: mode })
    if (mode === 'overview') this.loadDashboard()
    else this.reloadActive()
  },

  async reloadActive() {
    if (this.data.activeTab === 'raw') {
      await this.loadRawList()
      return
    }
    await this.loadFinishedMeta()
    await Promise.all([this.loadFinishedList(), this.loadSnapshots()])
  },

  switchTab(e) {
    const tab = normalizeTab(e && e.currentTarget && e.currentTarget.dataset.tab)
    if (tab === this.data.activeTab && this.data.viewMode === 'detail') return
    this.setData({
      viewMode: 'detail',
      activeTab: tab,
      keyword: '',
      loading: true,
      showPaste: false,
      showRawForm: false
    })
    this.reloadActive()
  },

  toggleSource() {
    this.setData({ sourceOpen: !this.data.sourceOpen })
  },

  toggleLegend() {
    this.setData({ legendOpen: !this.data.legendOpen })
  },

  toggleDetail() {
    const next = !this.data.detailOpen
    const patch = { detailOpen: next }
    if (next) {
      patch.sectionOpen = { finished: true, raw: false, low: false }
      patch.listMore = { finished: false, raw: false }
    }
    this.setData(patch, () => {
      if (next) this.refreshListViews()
    })
  },

  toggleSection(e) {
    const key = String((e.currentTarget.dataset || {}).key || '')
    if (!key) return
    const sectionOpen = Object.assign({}, this.data.sectionOpen)
    sectionOpen[key] = !sectionOpen[key]
    this.setData({ sectionOpen })
  },

  toggleListMore(e) {
    const key = String((e.currentTarget.dataset || {}).key || '')
    if (!key) return
    const listMore = Object.assign({}, this.data.listMore)
    listMore[key] = !listMore[key]
    this.setData({ listMore }, () => this.refreshListViews())
  },

  refreshListViews() {
    const charts = this.data.charts || {}
    const listMore = this.data.listMore || {}
    const fin = Array.isArray(charts.topFinished) ? charts.topFinished : []
    const raw = Array.isArray(charts.topRawByValue) ? charts.topRawByValue : []
    const patch = {}
    if (listMore.finished || fin.length <= 5) {
      patch['charts.topFinishedView'] = fin
      patch['charts.topFinishedMore'] = 0
    } else {
      patch['charts.topFinishedView'] = fin.slice(0, 5)
      patch['charts.topFinishedMore'] = fin.length - 5
    }
    if (listMore.raw || raw.length <= 5) {
      patch['charts.topRawView'] = raw
      patch['charts.topRawMore'] = 0
    } else {
      patch['charts.topRawView'] = raw.slice(0, 5)
      patch['charts.topRawMore'] = raw.length - 5
    }
    this.setData(patch)
  },

  async loadDashboard() {
    this.setData({ dashLoading: true, dashError: '' })
    try {
      const result = await this.callFinished({ action: 'dashboard' })
      const k = result.kpis || {}
      const charts = result.charts || {}
      const signalsPack = result.signals || {}
      const items = Array.isArray(signalsPack.items) ? signalsPack.items : []
      const verdictRaw = result.verdict || signalsPack.verdict || {}

      this.setData({
        dashLoaded: true,
        sourceNote: result.sourceNote || '',
        verdict: {
          title: verdictRaw.title || '库存总览',
          label: verdictRaw.label || '—',
          tone: verdictRaw.tone || 'flat',
          className: verdictRaw.className || 'lamp-muted',
          insight: verdictRaw.insight || '',
          updatedAt: formatUpdatedAt(result.generatedAt)
        },
        signalBoard: {
          items,
          summary: signalsPack.summary || { ok: 0, warn: 0, danger: 0 },
          rulesNote: signalsPack.rulesNote || ''
        },
        kpis: {
          finishedSku: k.finishedSku || 0,
          finishedQty: k.finishedQty || 0,
          rawSku: k.rawSku || 0,
          rawQty: k.rawQty || 0,
          rawStockValueText: money(k.rawStockValue),
          lowStockCount: k.lowStockCount || 0,
          zeroPctText: k.finishedZeroPct != null ? `${k.finishedZeroPct}%` : '—',
          inventoryDate: k.inventoryDate || '—',
          ageText: k.inventoryAgeDays != null ? `${k.inventoryAgeDays} 天前` : '—',
          finishedShareText: k.finishedSharePct != null ? `${k.finishedSharePct}%` : '—'
        },
        structure: (charts.mixStructure || []).map((s) => ({
          key: s.key,
          label: s.label,
          amountText: s.key === 'raw' ? money(s.amount) : `${s.qty}件`,
          pct: s.pct,
          widthPct: s.widthPct || Math.max(2, Math.round(s.pct || 0)),
          tone: s.tone || 'used'
        })),
        charts: {
          byFinishedGroup: withPct(charts.byFinishedGroup, 'qty'),
          byRawCategory: withPct(charts.byRawCategory),
          topFinished: withPct(charts.topFinished, 'qty'),
          topFinishedView: [],
          topFinishedMore: 0,
          topRawByValue: withPct(charts.topRawByValue),
          topRawView: [],
          topRawMore: 0,
          lowStockItems: charts.lowStockItems || []
        }
      })
      this.refreshListViews()
    } catch (e) {
      this.setData({
        dashError: formatCloudFnError(e, '观测台未能展开'),
        tipTone: 'warn',
        tipText: formatCloudFnError(e, '观测台未能展开')
      })
    } finally {
      this.setData({ dashLoading: false })
    }
  },

  async callFinished(data) {
    const res = await wx.cloud.callFunction({ name: FN_FINISHED, data: data || {} })
    const result = (res && res.result) || {}
    if (!result.success) {
      const err = new Error(result.msg || '操作失败')
      err.code = result.code
      throw err
    }
    return result
  },

  async callRaw(data) {
    const res = await wx.cloud.callFunction({ name: FN_RAW, data: data || {} })
    const result = (res && res.result) || {}
    if (result.success === false) {
      throw new Error(formatCloudFnError(result) || result.msg || '请求失败')
    }
    return result
  },

  formatTime(ts) {
    const n = Number(ts)
    if (!Number.isFinite(n) || n <= 0) return '—'
    const d = new Date(n)
    const pad = (x) => String(x).padStart(2, '0')
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
  },

  applyCollapseState(groups) {
    const map = this._collapseMap || {}
    return (groups || []).map((g) => ({
      ...g,
      collapsed: map[g.key] != null ? !!map[g.key] : !!g.collapsed
    }))
  },

  // ——— 成品 ———

  async loadFinishedMeta() {
    try {
      const result = await this.callFinished({ action: 'meta' })
      const current = result.current || {}
      const rawGroups = current.groups || []
      const groupNames = ['全部分组']
      const groupValues = ['']
      rawGroups.forEach((g) => {
        if (!g || g === '未分组') {
          if (groupValues.indexOf('__ungrouped__') === -1) {
            groupNames.push('未分组')
            groupValues.push('__ungrouped__')
          }
          return
        }
        groupNames.push(g)
        groupValues.push(g)
      })
      const dates = [''].concat(result.snapshotDates || [])
      const dateNames = ['当前台账'].concat(
        (result.snapshotDates || []).map((d) => `盘点 ${d}`)
      )
      this.setData({
        groupFilterNames: groupNames,
        groupFilterValues: groupValues,
        dateFilterNames: dateNames,
        dateFilterValues: dates,
        metaNote: result.schemaNote || result.roleHint || '',
        sourceLabel: current.sourceLabel || ''
      })
    } catch (e) {
      /* 首次无集合 */
    }
  },

  async loadFinishedList() {
    const seq = (this._finishedSeq = (this._finishedSeq || 0) + 1) // 只认最后一次
    this.setData({ loading: true, finishedListError: false, tipText: '' })
    try {
      const result = await this.callFinished({
        action: 'list',
        keyword: this.data.keyword,
        groupName: this.data.groupFilter === '__ungrouped__' ? '' : this.data.groupFilter,
        ungrouped: this.data.groupFilter === '__ungrouped__',
        inventoryDate: this.data.dateFilter || ''
      })
      if (seq !== this._finishedSeq) return
      const list = result.list || []
      const groups = this.applyCollapseState(buildLocalGroups(list))
      const summary = result.summary || {}
      this.setData({
        finishedListError: false,
        list,
        groups,
        summary: {
          count: summary.count || list.length,
          skuCount: summary.skuCount || list.length,
          totalQty: summary.totalQty || 0,
          groupCount: groups.length,
          inventoryDate: summary.inventoryDate || '',
          fromSnapshot: !!this.data.dateFilter
        },
        sourceLabel: summary.sourceLabel || this.data.sourceLabel || ''
      })
    } catch (e) {
      if (seq !== this._finishedSeq) return
      this.setData({
        finishedListError: true,
        tipTone: 'warn',
        tipText: formatCloudFnError(e, '成品列表加载失败')
      })
    } finally {
      if (seq === this._finishedSeq) this.setData({ loading: false })
    }
  },

  async loadSnapshots() {
    try {
      const result = await this.callFinished({ action: 'listSnapshots', limit: 12 })
      const snapshots = (result.list || []).map((s) => ({
        ...s,
        createdAtText: this.formatTime(s.createdAt)
      }))
      this.setData({ snapshots })
    } catch (e) {
      /* ignore */
    }
  },

  // ——— 原材料 ———

  async loadRawList() {
    const seq = (this._rawSeq = (this._rawSeq || 0) + 1) // 只认最后一次
    this.setData({ loading: true, rawListError: false, tipText: '' })
    try {
      const category = this.data.rawCategoryValues[this.data.rawCategoryIndex] || ''
      const result = await this.callRaw({
        action: 'list',
        keyword: this.data.keyword,
        category
      })
      if (seq !== this._rawSeq) return
      const summary = result.summary || {}
      this.setData({
        rawListError: false,
        rawList: result.list || [],
        rawSummary: {
          count: summary.count || 0,
          totalQty: summary.totalQty || 0,
          stockValue: summary.stockValue || 0,
          stockValueText: String(summary.stockValue != null ? summary.stockValue : 0),
          lowStockCount: summary.lowStockCount || 0
        }
      })
    } catch (e) {
      if (seq !== this._rawSeq) return
      this.setData({
        rawListError: true,
        tipTone: 'warn',
        tipText: formatCloudFnError(e, '原材料列表加载失败')
      })
    } finally {
      if (seq === this._rawSeq) this.setData({ loading: false })
    }
  },

  onKeywordInput(e) {
    const keyword = (e.detail && e.detail.value) || ''
    this.setData({ keyword })
    if (this._keywordTimer) clearTimeout(this._keywordTimer)
    this._keywordTimer = setTimeout(() => {
      if (this.data.activeTab === 'raw') this.loadRawList()
      else this.loadFinishedList()
    }, 320)
  },

  clearKeyword() {
    this.setData({ keyword: '' })
    if (this.data.activeTab === 'raw') this.loadRawList()
    else this.loadFinishedList()
  },

  onGroupFilter(e) {
    const idx = parseInt(e.detail.value, 10) || 0
    const groupFilter = this.data.groupFilterValues[idx] || ''
    this.setData({ groupFilterIndex: idx, groupFilter })
    this.loadFinishedList()
  },

  onDateFilter(e) {
    const idx = parseInt(e.detail.value, 10) || 0
    const dateFilter = this.data.dateFilterValues[idx] || ''
    this.setData({ dateFilterIndex: idx, dateFilter })
    this.loadFinishedList()
  },

  onRawCategory(e) {
    this.setData({ rawCategoryIndex: Number(e.detail.value) || 0 })
    this.loadRawList()
  },

  toggleGroupCollapse(e) {
    const idx = Number(e.currentTarget.dataset.idx)
    const groups = (this.data.groups || []).slice()
    if (!groups[idx]) return
    groups[idx] = Object.assign({}, groups[idx], { collapsed: !groups[idx].collapsed })
    this._collapseMap = this._collapseMap || {}
    this._collapseMap[groups[idx].key] = groups[idx].collapsed
    this.setData({ groups })
  },

  openPaste() {
    this.setData({
      showPaste: true,
      pasteText: '',
      preview: null,
      previewError: '',
      commitPending: false,
      diff: null
    })
  },

  closePaste() {
    if (this.data.committing) return
    this.setData({ showPaste: false, commitPending: false })
  },

  onPasteInput(e) {
    this.setData({ pasteText: (e.detail && e.detail.value) || '' })
  },

  buildPreviewGroupBlocks(lines) {
    const map = Object.create(null)
    const order = []
    ;(lines || []).forEach((l) => {
      const key = String(l.groupName || '').trim() || '未分组'
      if (!map[key]) {
        map[key] = {
          key,
          name: key,
          items: [],
          totalQty: 0,
          skuCount: 0,
          collapsed: false
        }
        order.push(key)
      }
      map[key].items.push(l)
      map[key].totalQty += Number(l.qty) || 0
      map[key].skuCount += 1
    })
    return order.map((k) => map[k])
  },

  runPreview() {
    const parsed = parseStudioInventoryText(this.data.pasteText)
    if (!parsed.ok) {
      this.setData({ preview: null, previewError: parsed.error || '解析失败' })
      return
    }
    const lines = (parsed.lines || []).map((l) => ({
      ...l,
      groupLabel: l.groupName || '未分组'
    }))
    this.setData({
      previewError: '',
      preview: {
        inventoryDate: parsed.inventoryDate || '（未识别，提交时需补）',
        sourceLabel: parsed.sourceLabel,
        lineCount: parsed.stats.lineCount,
        totalQty: parsed.stats.totalQty,
        groupCount: parsed.stats.groupCount,
        groups: parsed.groups,
        groupBlocks: this.buildPreviewGroupBlocks(lines),
        skippedCount: (parsed.skipped || []).length
      }
    })
    this.loadDiff()
  },

  /** 盘点差异（云端只读）：这次盘点会给台账带来什么变化 —— 写入前先看清，不再盲覆盖 */
  async loadDiff() {
    this.setData({ diffLoading: true, diff: null })
    try {
      const out = await this.callFinished({ action: 'diffSnapshot', text: this.data.pasteText })
      this.setData({ diff: out, diffLoading: false })
    } catch (e) {
      this.setData({ diffLoading: false, diff: null })
    }
  },

  /** 单品流水：点台账行看「这件货怎么来的、怎么走的」，并可手工调整（报损 / 更正，必须写原因） */
  async openMoves(e) {
    const id = String((e.currentTarget.dataset || {}).id || '')
    // 历史快照行是只读拼出来的（id 形如 <快照>_<行号>），没有流水
    const row = this.findFinishedRow(id)
    if (!id || (row && row.readOnly)) return
    this.setData({ showMoves: true, movesRow: row || { _id: id }, movesList: [], movesLoading: true, adjustDelta: '', adjustReason: '' })
    try {
      const out = await this.callFinished({ action: 'listMoves', ledgerId: id, limit: 50 })
      this.setData({ movesList: (out.list || []).map((m) => Object.assign({}, m, {
        deltaText: (m.delta > 0 ? '+' : '') + m.delta,
        timeText: m.createdAt ? new Date(m.createdAt + 8 * 3600000).toISOString().slice(5, 16).replace('T', ' ') : ''
      })), movesLoading: false })
    } catch (err) {
      this.setData({ movesLoading: false, tipTone: 'warn', tipText: formatCloudFnError(err, '流水未能取回') })
    }
  },

  findFinishedRow(id) {
    for (const g of this.data.groups || []) {
      const hit = (g.items || []).find((x) => x._id === id)
      if (hit) return hit
    }
    return null
  },

  closeMoves() {
    if (this.data.adjustBusy) return
    this.setData({ showMoves: false, movesRow: null, movesList: [] })
  },

  onAdjustInput(e) {
    const field = String((e.currentTarget.dataset || {}).field || '')
    if (field === 'delta') this.setData({ adjustDelta: e.detail.value || '' })
    if (field === 'reason') this.setData({ adjustReason: e.detail.value || '' })
  },

  async submitAdjust() {
    if (this.data.adjustBusy || !this.data.movesRow) return
    const delta = Math.round(Number(this.data.adjustDelta))
    const reason = String(this.data.adjustReason || '').trim()
    if (!delta) { this.setData({ tipTone: 'warn', tipText: '调整数量填 +N 或 -N' }); return }
    if (!reason) { this.setData({ tipTone: 'warn', tipText: '请写调整原因（报损 / 更正 / 自用…）' }); return }
    this.setData({ adjustBusy: true })
    try {
      const out = await this.callFinished({ action: 'adjust', ledgerId: this.data.movesRow._id, delta, reason })
      this.setData({ adjustBusy: false, tipTone: 'info', tipText: out.msg || '已调整' })
      await this.loadFinishedList()
      this.openMoves({ currentTarget: { dataset: { id: this.data.movesRow._id } } })
    } catch (err) {
      this.setData({ adjustBusy: false, tipTone: 'warn', tipText: formatCloudFnError(err, '调整未成') })
    }
  },

  openUnique() {
    this.setData({ showUnique: true, uniqueForm: { itemName: '', spec: '', serialNo: '', note: '' } })
  },

  closeUnique() {
    if (this.data.uniqueBusy) return
    this.setData({ showUnique: false })
  },

  onUniqueInput(e) {
    const field = String((e.currentTarget.dataset || {}).field || '')
    if (!field) return
    this.setData({ [`uniqueForm.${field}`]: field === 'serialNo' ? String(e.detail.value || '').toUpperCase() : (e.detail.value || '') })
  },

  /** 唯一件（孤品）登记：一件一条，带序列号入库（产品负责人 2026-11-27「引入 serialNo」） */
  async submitUnique() {
    if (this.data.uniqueBusy) return
    const f = this.data.uniqueForm || {}
    if (!String(f.itemName || '').trim()) { this.setData({ tipTone: 'warn', tipText: '请填品名' }); return }
    if (!/^[A-Z0-9][A-Z0-9-]{2,39}$/.test(String(f.serialNo || '').trim())) { this.setData({ tipTone: 'warn', tipText: '序列号 3–40 位字母 / 数字 / 短横线' }); return }
    this.setData({ uniqueBusy: true })
    try {
      const out = await this.callFinished(Object.assign({ action: 'registerUnique' }, f))
      this.setData({ uniqueBusy: false, showUnique: false, tipTone: 'info', tipText: out.msg || '已登记' })
      await this.loadFinishedList()
    } catch (err) {
      this.setData({ uniqueBusy: false, tipTone: 'warn', tipText: formatCloudFnError(err, '登记未成') })
    }
  },

  togglePreviewGroup(e) {
    const idx = Number(e.currentTarget.dataset.idx)
    const preview = JSON.parse(JSON.stringify(this.data.preview || {}))
    if (!preview.groupBlocks || !preview.groupBlocks[idx]) return
    preview.groupBlocks[idx].collapsed = !preview.groupBlocks[idx].collapsed
    this.setData({ preview })
  },

  async confirmCommit() {
    if (this.data.committing) return
    const parsed = parseStudioInventoryText(this.data.pasteText)
    if (!parsed.ok) {
      this.setData({ previewError: parsed.error || '解析失败', commitPending: false })
      return
    }
    if (!parsed.inventoryDate) {
      this.setData({ previewError: '文本需含盘点日期', commitPending: false })
      return
    }

    if (!this.data.commitPending) {
      const c = this.data.diff && this.data.diff.counts
      this.setData({
        commitPending: true,
        previewError: c
          ? `再点一次即写入：${parsed.inventoryDate} · 新增 ${c.added} / 清零 ${c.cleared} / 改数 ${c.changed}（不变 ${c.unchanged}），差额记入出入库流水`
          : `再点一次即写入：${parsed.inventoryDate} · ${parsed.stats.lineCount} SKU / ${parsed.stats.totalQty} 件，差额记入出入库流水`
      })
      if (!this.data.diff) this.loadDiff()
      return
    }

    this.setData({ committing: true, commitPending: false, previewError: '正在写入…' })
    try {
      const result = await this.callFinished({
        action: 'commitSnapshot',
        text: this.data.pasteText
      })
      this.setData({
        showPaste: false,
        pasteText: '',
        preview: null,
        previewError: '',
        tipTone: 'info',
        tipText: result.msg || '已写入成品盘点'
      })
      this._collapseMap = {}
      await Promise.all([this.loadFinishedMeta(), this.loadFinishedList(), this.loadSnapshots()])
    } catch (e) {
      this.setData({ previewError: formatCloudFnError(e, '写入失败') })
    } finally {
      this.setData({ committing: false })
    }
  },

  async openSnapshot(e) {
    const id = e.currentTarget.dataset.id
    const date = e.currentTarget.dataset.date
    if (!id) return

    if (date) {
      const idx = this.data.dateFilterValues.indexOf(date)
      this.setData({
        dateFilter: date,
        dateFilterIndex: idx >= 0 ? idx : 0
      })
      await this.loadFinishedList()
    }

    try {
      const result = await this.callFinished({ action: 'getSnapshot', snapshotId: id })
      const snap = result.snapshot || {}
      const lines = (snap.lines || [])
        .slice(0, 6)
        .map((l) => `${l.groupName ? l.groupName + '·' : ''}${l.skuName} ${l.qty}个`)
        .join('；')
      this.setData({
        tipTone: 'info',
        tipText: `快照 ${snap.inventoryDate || ''} · ${snap.lineCount || 0} SKU / ${snap.totalQty || 0} 件 · ${lines}${(snap.lines || []).length > 6 ? '…' : ''}`
      })
    } catch (err) {
      this.setData({
        tipTone: 'warn',
        tipText: formatCloudFnError(err, '快照读取失败')
      })
    }
  },

  openRawForm() {
    this.setData({
      showRawForm: true,
      rawEditingId: '',
      formTip: '',
      formCategoryIndex: 0,
      rawForm: {
        itemName: '',
        spec: '',
        category: '工具',
        qty: '0',
        unitPrice: '',
        locationText: '',
        note: ''
      }
    })
  },

  openRawEdit(e) {
    const id = e.currentTarget.dataset.id
    const item = (this.data.rawList || []).find((x) => x._id === id)
    if (!item) return
    const catIdx = Math.max(0, this.data.formCategoryNames.indexOf(item.category || '工具'))
    this.setData({
      showRawForm: true,
      rawEditingId: id,
      formTip: '',
      formCategoryIndex: catIdx,
      rawForm: {
        itemName: item.itemName || '',
        spec: item.spec || '',
        category: item.category || '工具',
        qty: String(item.qty != null ? item.qty : 0),
        unitPrice: item.unitPrice != null ? String(item.unitPrice) : '',
        locationText: item.locationText || '',
        note: item.note || ''
      }
    })
  },

  closeRawForm() {
    if (this.data.saving) return
    this.setData({ showRawForm: false })
  },

  onRawForm(e) {
    const key = e.currentTarget.dataset.key
    const value = (e.detail && e.detail.value) || ''
    this.setData({ [`rawForm.${key}`]: value })
  },

  onFormCategory(e) {
    const idx = Number(e.detail.value) || 0
    this.setData({
      formCategoryIndex: idx,
      'rawForm.category': this.data.formCategoryNames[idx] || '工具'
    })
  },

  async saveRawForm() {
    if (this.data.saving) return
    const form = this.data.rawForm
    if (!String(form.itemName || '').trim()) {
      this.setData({ formTip: '请填写物品名称' })
      return
    }
    this.setData({ saving: true, formTip: '正在保存…' })
    try {
      const payload = {
        itemName: form.itemName,
        spec: form.spec,
        category: form.category,
        qty: Number(form.qty) || 0,
        unitPrice: Number(form.unitPrice) || 0,
        locationText: form.locationText,
        note: form.note
      }
      if (this.data.rawEditingId) {
        await this.callRaw({ action: 'update', id: this.data.rawEditingId, item: payload })
      } else {
        await this.callRaw({ action: 'create', item: payload })
      }
      this.setData({
        showRawForm: false,
        tipTone: 'info',
        tipText: '原材料已保存'
      })
      await this.loadRawList()
    } catch (e) {
      this.setData({ formTip: formatCloudFnError(e, '保存失败') })
    } finally {
      this.setData({ saving: false })
    }
  }
})
