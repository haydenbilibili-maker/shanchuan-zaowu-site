/**
 * 博物日历 · 集章册（2026-12-07）
 *
 * 一年 365 枚日戳、24 枚节气印、27 枚纪念邮票：当天打开日签才盖（服务端判日期），不能补盖。
 * 每月一页宣纸：盖过的日子是一枚小日戳，交节日叠节气印，节日与纪念日贴一枚小邮票；一个月盖满钤「月满」。
 * 2027 年之前是预览：一月页上放几枚「示例」，说明怎么集。
 */
const { DAYS, YEAR, todayCst } = require('../utils/calendarData')
const { TERM_SEALS, FEST_STAMPS, STAMP_INK } = require('../data/almanacConfig')
const { readStamps, fetchStamps, summarize } = require('../utils/stampBook')
const { renderStampPage } = require('../utils/stampPoster')

const MONTH_CN = ['一月', '二月', '三月', '四月', '五月', '六月', '七月', '八月', '九月', '十月', '十一月', '十二月']
const MONTH_EN = ['JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE', 'JULY', 'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER']
const DEMO = { '0101': 1, '0102': 1, '0103': 1, '0105': 1, '0107': 1, '0110': 1 }

Page({
  data: {
    preview: false,
    month: 1,
    months: [],
    page: null,
    sum: null,
    saving: false,
    notice: ''
  },

  onLoad(query) {
    const today = todayCst()
    this._today = today
    const preview = today < `${YEAR}-01-01`
    const m = Math.max(1, Math.min(12, Number(query && query.month) || (preview ? 1 : Number(today.slice(5, 7)) || 1)))
    this.setData({ preview, month: m })
    this.apply(readStamps())
    fetchStamps().then((s) => this.apply(s))
  },

  apply(stamps) {
    this._stamps = this.data.preview ? Object.assign({}, DEMO) : stamps || {}
    const sum = summarize(this._stamps)
    this.setData({
      sum,
      months: MONTH_CN.map((cn, i) => ({ m: i + 1, cn, count: sum.monthCount[i], total: sum.monthTotal[i], full: sum.monthFull.indexOf(i + 1) >= 0 })),
      page: this.buildPage(this.data.month)
    })
  },

  buildPage(m) {
    const s = this._stamps || {}
    const first = new Date(Date.UTC(YEAR, m - 1, 1)).getUTCDay()
    const cells = []
    for (let k = 0; k < first; k++) cells.push({ key: `e${k}`, empty: true })
    const terms = []
    DAYS.forEach((d) => {
      if (Number(d.d.slice(0, 2)) !== m) return
      const date = `${YEAR}-${d.d.slice(0, 2)}-${d.d.slice(2)}`
      const got = !!s[d.d]
      const term = d.j && TERM_SEALS[d.j] ? TERM_SEALS[d.j] : null
      if (term) terms.push(d.j)
      const fest = FEST_STAMPS[d.d] || null
      cells.push({
        key: d.d,
        date,
        day: Number(d.d.slice(2)),
        got,
        future: !this.data.preview && date > this._today,
        label: `${d.d.slice(0, 2)}.${d.d.slice(2)}`,
        term: term ? { chars: Array.from(term.name), shape: term.shape } : null,
        fest: fest ? { title: fest.title.length > 4 ? fest.title.slice(0, 4) : fest.title, ink: STAMP_INK[fest.kind] } : null,
        name: d.n
      })
    })
    const count = cells.filter((c) => c.got).length
    const total = cells.filter((c) => !c.empty).length
    return { m, cn: MONTH_CN[m - 1], en: MONTH_EN[m - 1], terms: terms.join(' · '), cells, count, total, full: count === total }
  },

  onPickMonth(e) {
    const m = Number(e.currentTarget.dataset.m)
    if (!m) return
    this.setData({ month: m, page: this.buildPage(m), notice: '' })
  },

  onOpenDay(e) {
    const date = e.currentTarget.dataset.date
    if (!date) return
    wx.navigateTo({ url: `/subpackages/content/calendar/index/index?date=${date}` })
  },

  onSavePage() {
    if (this.data.saving || !this.data.page) return
    this.setData({ saving: true, notice: '' })
    renderStampPage('#stampCanvas', this, this.data.page, this.data.sum, this.data.preview).then((path) => {
      if (!path) {
        this.setData({ saving: false, notice: '这一页没有画出来，稍后再试一次。' })
        return
      }
      wx.saveImageToPhotosAlbum({
        filePath: path,
        success: () => this.setData({ saving: false, notice: '这一页集章已存进相册。' }),
        fail: () => {
          this.setData({ saving: false, notice: '没有保存成功，可以长按预览图保存。' })
          wx.previewImage({ urls: [path], current: path })
        }
      })
    })
  },

  onShareAppMessage() {
    const p = this.data.page
    return {
      title: `山海造物 · 博物日历集章册｜${p ? p.cn : ''}已集 ${p ? p.count : 0} 枚`,
      path: '/subpackages/content/calendar/index/index'
    }
  }
})
