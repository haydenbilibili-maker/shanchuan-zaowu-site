/**
 * 节日皮肤装饰（2026-12-07 多皮肤模式）：圣诞 / 新年 / 春节 / 节气四季
 *
 * variant：
 *   hero  首页问候区上方：圣诞花环 + 轻雪 / 新年烟花 + 星光闪烁 / 春节宫灯（逐盏轻摆）+ 红梅 / 四季一枝
 *   card  首页节日卡：每套皮肤一句话 + 去处（礼赠 / 馆藏 / 博物日历）；四季底只在交节日出卡
 *   strip 其它 Tab 页顶：一条细花边
 * 皮肤由 utils/skin 决定（服务端北京时间 + 自动切换策略 / 超管本机预览）；默认皮肤时整个组件不渲染任何节点。
 * 动效（落雪 / 闪烁 / 摆灯）在系统「减弱动态效果」时全部静止。
 */
const { currentSkinId, currentSkinInfo, subscribeSkin, ensureSkin } = require('../../../../utils/skin')
const art = require('./art')

const cache = {}
const once = (k, fn) => (cache[k] || (cache[k] = fn()))

const CALENDAR = '/subpackages/content/calendar/index/index'

function cardCopy(id, info) {
  if (id === 'christmas') return { en: 'MERRY CHRISTMAS · 12.25', title: '圣诞季 · 送一份山海', sub: '冬至与新年之间，把一只蝴蝶、一枚螺装进礼盒。', go: '去挑礼物 ›', to: 'gift' }
  if (id === 'newyear') return { en: `HAPPY NEW YEAR · ${info.label || ''}`, title: '新年 · 翻开新的一页', sub: '博物日历每天一页：一种动植物、一幅线描、一枚日戳。', go: '翻开日历 ›', to: 'calendar' }
  if (id === 'chunjie') return { en: `SPRING FESTIVAL · ${info.label || ''}`, title: '新春 · 把山海带回家过年', sub: '年货里放一件标本：一只蝴蝶、一枚螺，挂在新年的墙上。', go: '去挑年礼 ›', to: 'gift' }
  if (id === 'season' && info.term) return { en: `SOLAR TERM · ${info.label}`, title: `${info.term} · 今日交节`, sub: `翻开今天的博物日历，看${info.term}这一天的物候。`, go: '看日签 ›', to: 'calendar' }
  return null
}

function particles(n, kind) {
  const out = []
  for (let i = 0; i < n; i++) {
    const size = kind === 'spark' ? 8 + ((i * 7) % 3) * 4 : 6 + ((i * 7) % 4) * 3
    const dur = kind === 'spark' ? 2.4 + ((i * 5) % 4) * 0.6 : 9 + ((i * 5) % 6)
    const top = kind === 'spark' ? `top:${(i * 37) % 120}rpx;` : ''
    out.push({ key: `p${i}`, style: `left:${(i * 53 + 7) % 100}%;${top}width:${size}rpx;height:${size}rpx;animation-duration:${dur}s;animation-delay:${-((i * 13) % 11) / (kind === 'spark' ? 4 : 1)}s;` })
  }
  return out
}

function build(id, info, variant) {
  const tone = info.tone || ''
  const base = { skin: id, tone, heroImg: '', stripImg: '', cardImg: '', card: null, particles: [], fx: '', lanterns: [] }
  if (variant === 'card') {
    const card = cardCopy(id, info)
    if (!card) return Object.assign(base, { skin: '' })
    const img = id === 'christmas' ? once('holly', art.holly) : id === 'newyear' ? once('clock', art.clock) : id === 'chunjie' ? once('cjCard', art.chunjieCard) : once(`sprig${info.label}`, () => art.seasonSprig(info.label, 240, 120))
    return Object.assign(base, { card, cardImg: img })
  }
  if (variant === 'strip') {
    const img = id === 'christmas' ? once('garland', art.garland) : id === 'newyear' ? once('spStrip', art.sparkleStrip) : id === 'chunjie' ? once('lnStrip', art.lanternStrip) : once(`sprig${info.label}`, () => art.seasonSprig(info.label))
    return Object.assign(base, { stripImg: img })
  }
  if (id === 'christmas') return Object.assign(base, { heroImg: once('garland', art.garland), particles: particles(14, 'snow'), fx: 'is-snow' })
  if (id === 'newyear') return Object.assign(base, { heroImg: once('fireworks', art.fireworks), particles: particles(10, 'spark'), fx: 'is-spark' })
  if (id === 'chunjie') {
    const l = once('lantern', art.lantern)
    return Object.assign(base, { heroImg: once('plum', art.plum), lanterns: [6, 24, 76, 92].map((x, i) => ({ key: `l${i}`, src: l, style: `left:${x}%;animation-delay:${-i * 0.7}s;${i % 2 ? 'height:120rpx;width:60rpx;' : ''}` })) })
  }
  return Object.assign(base, { heroImg: once(`sprig${info.label}`, () => art.seasonSprig(info.label)) })
}

Component({
  options: { addGlobalClass: true },
  properties: {
    variant: { type: String, value: 'strip' }
  },
  data: {
    skin: '',
    tone: '',
    heroImg: '',
    stripImg: '',
    cardImg: '',
    card: null,
    particles: [],
    fx: '',
    lanterns: []
  },
  lifetimes: {
    attached() {
      currentSkinId()
      this.apply(currentSkinInfo())
      this._unsub = subscribeSkin((id, info) => this.apply(info || { id }))
      ensureSkin()
    },
    detached() {
      if (this._unsub) this._unsub()
    }
  },
  methods: {
    apply(info) {
      const id = info && info.id
      if (!id) {
        if (this.data.skin) this.setData({ skin: '' })
        return
      }
      this.setData(build(id, info, this.properties.variant))
    },

    /** 个别机型解不出 SVG：收起图位，不留空框（节日卡文字照常） */
    onArtError() {
      this.setData({ heroImg: '', stripImg: '', cardImg: '', lanterns: [] })
    },

    onCardTap() {
      const card = this.data.card
      if (!card) return
      if (card.to === 'calendar') {
        wx.navigateTo({ url: CALENDAR })
        return
      }
      let gift = false
      try {
        const c = require('../../../../utils/contentDisplayFlags').getCachedContentDisplayFlags()
        gift = !!(c && c.flags && c.flags.showGift)
      } catch (e) { /* ignore */ }
      if (gift) {
        wx.navigateTo({ url: `/subpackages/feature/gift/hub/index?from=skin_${this.data.skin}` })
      } else {
        wx.switchTab({ url: '/pages/category/index' })
      }
    }
  }
})
