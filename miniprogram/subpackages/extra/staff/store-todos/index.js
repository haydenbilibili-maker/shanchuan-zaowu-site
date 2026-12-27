const { formatCloudFnError } = require('../../utils/memberScan')
const { guardLeave } = require('../../../../utils/util')
const { withAppModal } = require('../../../../utils/appModal')
const { initStaffStores, applyStoreChange, formatTime, resolveStoreFromQuery } = require('../utils/pageSetup')

function ceremonyOf(shift) {
  return shift === 'evening' ? 'close' : 'open'
}

function clockText(d) {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

Page(withAppModal({
  data: {
    ready: false,
    bootError: '',
    storeOptions: [],
    storeNames: [],
    storeIndex: 0,
    storeId: '',
    storeName: '',
    shift: 'morning',
    items: [],
    progress: { done: 0, total: 0 },
    saving: false,
    loading: true,
    loadError: false,
    dirty: false,
    dateKey: '',
    lastSave: '',
    shiftStatus: 'none',
    shiftStatusLabel: '读取中…',
    // 仪式感：全部勾完 → 早班「开馆」（铜门推开）/ 晚班「闭馆」（灯熄）；live = 刚在本页亲手勾完（播动画），否则静态
    ceremony: '',
    ceremonyLive: false,
    ceremonyTime: ''
  },

  onLoad(options) {
    this._options = options
    return this.boot(options)
  },

  retryBoot() {
    return this.boot(this._options)
  },

  async boot(options) {
    this.setData({ bootError: '' })
    try {
      const setup = await initStaffStores('staff')
      if (!setup) return
      const store = resolveStoreFromQuery(options, setup)
      this.setData({
        ready: true,
        storeOptions: setup.storeOptions,
        storeNames: setup.storeNames,
        storeIndex: store.storeIndex,
        storeId: store.storeId,
        storeName: store.storeName,
        // 下午三点后默认看晚班，与工作台上的进度一致
        shift: new Date().getHours() >= 15 ? 'evening' : 'morning'
      })
      this.loadTodo()
    } catch (e) {
      console.warn('store-todos onLoad', e)
      this.setData({ bootError: '没有打开，请重试' })
    }
  },

  onPullDownRefresh() {
    if (this.data.dirty) {
      // 下拉会用云端的旧清单盖掉刚勾的
      wx.stopPullDownRefresh()
      wx.showToast({ title: '有没保存的勾选，先保存', icon: 'none' })
      return
    }
    const job = this.data.ready ? this.loadTodo() : this.retryBoot()
    job.finally(() => wx.stopPullDownRefresh())
  },

  async onStoreChange(e) {
    const index = parseInt(e.detail.value, 10) || 0
    if (index === this.data.storeIndex || !(await this.settleUnsaved())) return
    applyStoreChange(this, index)
    this.clearItems()
    this.loadTodo()
  },

  async setShift(e) {
    const shift = e.currentTarget.dataset.shift === 'evening' ? 'evening' : 'morning'
    if (shift === this.data.shift || !(await this.settleUnsaved())) return
    this.setData({ shift })
    this.clearItems()
    this.loadTodo()
  },

  /** 换班次 / 换店前先处理没保存的勾选；返回 false = 留在原处 */
  async settleUnsaved() {
    if (this.data.saving) return false
    if (!this.data.dirty) return true
    const res = await this.modal({
      title: '有没保存的勾选',
      actions: [
        { key: 'confirm', text: '保存并切换', type: 'primary' },
        { key: 'drop', text: '不保存', type: 'ghost' },
        { key: 'cancel', text: '取消', type: 'ghost' }
      ]
    })
    if (res.action === 'drop') return true
    return res.confirm ? this.saveTodo() : false
  },

  setDirty(dirty) {
    if (this.data.dirty !== dirty) this.setData({ dirty })
    guardLeave(this, dirty, '勾选还没有保存，确定离开？')
  },

  /** 换了班次 / 门店：先清掉上一份，免得读取期间把它勾到新的一份里 */
  clearItems() {
    this._ceremonyPending = false
    this.setDirty(false)
    this.setData({ items: [], progress: { done: 0, total: 0 }, shiftStatus: 'none', shiftStatusLabel: '读取中…', ceremony: '', ceremonyLive: false, lastSave: '' })
  },

  async loadTodo() {
    const seq = (this._todoSeq || 0) + 1
    this._todoSeq = seq
    this.setData({ loading: true, loadError: false })
    try {
      const res = await wx.cloud.callFunction({
        name: 'manageStaffWorkspace',
        data: {
          action: 'todoGet',
          storeId: this.data.storeId,
          shift: this.data.shift
        }
      })
      // 快速切换班次时只认最后一次读取
      if (seq !== this._todoSeq) return
      const result = (res && res.result) || {}
      if (!result.success) {
        this.setData({ loading: false, loadError: true, shiftStatusLabel: '清单没读到' })
        return
      }
      this.setDirty(false)
      const items = (result.items || []).map((item) => ({
        ...item,
        checkedAtText: item.checkedAt ? formatTime(item.checkedAt) : ''
      }))
      const progress = result.progress || { done: 0, total: items.length }
      const total = progress.total || items.length
      const done = progress.done || 0
      let shiftStatus = 'none'
      let shiftStatusLabel = '尚未勾选'
      if (!items.length) {
        shiftStatus = 'empty'
        shiftStatusLabel = '本班次暂无清单'
      } else if (total > 0 && done >= total) {
        shiftStatus = 'done'
        shiftStatusLabel = '本班次已全部完成'
      } else if (done > 0) {
        shiftStatus = 'in'
        shiftStatusLabel = `进行中 ${done} / ${total}`
      } else {
        shiftStatusLabel = `待开始 0 / ${total}`
      }
      this.setData({
        loading: false,
        items,
        progress,
        dateKey: result.dateKey || '',
        shiftStatus,
        shiftStatusLabel,
        ceremony: shiftStatus === 'done' ? ceremonyOf(this.data.shift) : '',
        ceremonyLive: false,
        ceremonyTime: ''
      })
    } catch (e) {
      if (seq === this._todoSeq) this.setData({ loading: false, loadError: true, shiftStatusLabel: '清单没读到' })
    }
  },

  toggleItem(e) {
    if (this.data.saving) return
    const id = String((e.currentTarget.dataset && e.currentTarget.dataset.id) || '')
    const items = (this.data.items || []).map((item) => {
      if (item.id !== id) return item
      const checked = !item.checked
      return {
        ...item,
        checked,
        checkedAtText: checked ? formatTime(new Date()) : ''
      }
    })
    const done = items.filter((i) => i.checked).length
    const total = items.length
    let shiftStatus = 'none'
    let shiftStatusLabel = `待开始 0 / ${total}`
    if (total > 0 && done >= total) {
      shiftStatus = 'done'
      shiftStatusLabel = '本班次已全部完成'
    } else if (done > 0) {
      shiftStatus = 'in'
      shiftStatusLabel = `进行中 ${done} / ${total}`
    }
    const justDone = shiftStatus === 'done' && this.data.shiftStatus !== 'done'
    this.setData({
      items,
      progress: { done, total },
      shiftStatus,
      shiftStatusLabel,
      lastSave: '',
      ceremony: shiftStatus === 'done' ? ceremonyOf(this.data.shift) : '',
      // 勾满只是「待保存」：开馆 / 闭馆仪式等保存成功才播（原先勾满即播，没保存离页会丢）（2026-10-19 核查）
      ceremonyLive: shiftStatus === 'done' && this.data.ceremonyLive && !justDone,
      ceremonyTime: shiftStatus === 'done' ? this.data.ceremonyTime : ''
    })
    this._ceremonyPending = shiftStatus === 'done' && (justDone || this._ceremonyPending)
    this.setDirty(true)
  },

  /** 返回是否存成功（换班次 / 换店前要等它） */
  saveTodo() {
    if (this.data.saving || !this.data.items.length) return Promise.resolve(false)
    this.setData({ saving: true })
    wx.showLoading({ title: '保存中…', mask: true })
    return wx.cloud.callFunction({
      name: 'manageStaffWorkspace',
      data: {
        action: 'todoSave',
        storeId: this.data.storeId,
        storeName: this.data.storeName,
        shift: this.data.shift,
        dateKey: this.data.dateKey,
        items: this.data.items
      }
    }).then((res) => {
      wx.hideLoading()
      this.setData({ saving: false })
      const result = (res && res.result) || {}
      if (!result.success) {
        wx.showToast({ title: formatCloudFnError(result, result.msg || '保存失败'), icon: 'none' })
        return false
      }
      this.setDirty(false)
      wx.showToast({ title: '清单已保存', icon: 'success' })
      const progress = result.progress || this.data.progress
      const done = (progress && progress.done) || 0
      const total = (progress && progress.total) || 0
      const playCeremony = !!this._ceremonyPending && total > 0 && done >= total
      this._ceremonyPending = false
      if (playCeremony) {
        try { wx.vibrateShort({ type: 'heavy' }) } catch (err) { /* 低版本基础库无 type 参数 */ }
      }
      this.setData({
        ...(playCeremony ? { ceremonyLive: true, ceremonyTime: clockText(new Date()) } : {}),
        progress,
        lastSave: `已保存 ${formatTime(new Date())} · ${done}/${total}`,
        shiftStatus: total > 0 && done >= total ? 'done' : (done > 0 ? 'in' : 'none'),
        shiftStatusLabel: total > 0 && done >= total ? '本班次已全部完成' : (done > 0 ? `进行中 ${done} / ${total}` : `待开始 0 / ${total}`)
      })
      return true
    }).catch((e) => {
      wx.hideLoading()
      this.setData({ saving: false })
      wx.showToast({ title: formatCloudFnError(e, '保存失败'), icon: 'none' })
      return false
    })
  }
}))
