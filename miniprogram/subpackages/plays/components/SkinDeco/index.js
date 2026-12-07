/**
 * 节日皮肤装饰（2026-12-07 多皮肤模式 · 第二轮）
 *
 * 每套皮肤 = 一张 SKINS 配置：头图 hero、细条 strip、节日卡 card、粒子 fx（种类 × 数量 × 色板）。
 * variant：
 *   hero  首页问候区上方：头图 + 粒子层（落雪 / 花瓣 / 银杏 / 萤火 / 桂花 / 蝴蝶 / 升腾火星 / 星光）；
 *         点一下头图，从点按处绽开一小簇同款粒子（1.4 秒后收起）
 *   card  首页节日卡：一句话 + 去处（礼赠 / 博物日历）；四季底只在交节日出卡
 *   strip 其它 Tab 页：头部内一条细花边（在流内，页面量头部高度时算进去，不遮列表）
 * 默认皮肤时整个组件不渲染任何节点；系统「减弱动态效果」时粒子全部静止、不出绽开。
 * 皮肤切换后 triggerEvent('skinchange')：放在吸顶头部里的页面借此重量头部高度。
 */
const { currentSkinId, currentSkinInfo, subscribeSkin, ensureSkin } = require('../../../../utils/skin')
const art = require('./art')

const cache = {}
const once = (k, fn) => (cache[k] || (cache[k] = fn()))
const CALENDAR = '/subpackages/content/calendar/index/index'

/** 粒子色板 */
const C = {
  snow: ['rgba(244,239,230,.8)'],
  gold: ['#E0C48A', '#C4A76C', '#F1DDA8'],
  plum: ['#B23A2E', '#D46A5C', '#E7A79B'],
  peach: ['#E8B4B0', '#F0CFC8', '#E3A3A0'],
  catkin: ['rgba(244,239,230,.7)'],
  firefly: ['#D8E98A'],
  ginkgo: ['#D9A24E', '#E6BE5A', '#C9773A'],
  ai: ['#7E9C6A', '#9DB585', '#5F7A55'],
  gui: ['#E0A93E', '#F0C35A'],
  qixi: ['#8FA3C8', '#C98AA0', '#E8E2D6']
}

/** 四季底：每季一种粒子 */
const SEASON_FX = {
  春: [['petal', 9, C.peach], ['catkin', 5, C.catkin]],
  夏: [['firefly', 10, C.firefly]],
  秋: [['leaf', 10, C.ginkgo]],
  冬: [['snow', 12, C.snow]]
}

const SKINS = {
  christmas: {
    hero: () => once('garland', art.garland), strip: () => once('garland', art.garland), cardImg: () => once('holly', art.holly),
    fx: [['snow', 14, C.snow]], burst: ['snow', C.snow],
    card: () => ({ en: 'MERRY CHRISTMAS · 12.25', title: '圣诞季 · 送一份山海', sub: '冬至与新年之间，把一只蝴蝶、一枚螺装进礼盒。', go: '去挑礼物 ›', to: 'gift' })
  },
  newyear: {
    hero: () => once('fireworks', art.fireworks), strip: () => once('spStrip', art.sparkleStrip), cardImg: () => once('clock', art.clock),
    fx: [['spark', 8, C.gold], ['rise', 8, C.gold]], burst: ['spark', C.gold],
    card: (i) => ({ en: `HAPPY NEW YEAR · ${i.label || ''}`, title: '新年 · 翻开新的一页', sub: '博物日历每天一页：一种动植物、一幅线描、一枚日戳。', go: '翻开日历 ›', to: 'calendar' })
  },
  chunjie: {
    hero: () => once('plum', art.plum), strip: () => once('lnStrip', art.lanternStrip), cardImg: () => once('cjCard', art.chunjieCard),
    lanterns: true, fx: [['petal', 12, C.plum]], burst: ['petal', C.plum],
    card: (i) => ({ en: `SPRING FESTIVAL · ${i.label || ''}`, title: '新春 · 把山海带回家过年', sub: '年货里放一件标本：一只蝴蝶、一枚螺，挂在新年的墙上。', go: '去挑年礼 ›', to: 'gift' })
  },
  duanwu: {
    hero: () => once('duanwu', art.duanwu), strip: () => once('silk', art.silkStrip), cardImg: () => once('dwCard', art.duanwuCard),
    fx: [['leaf', 9, C.ai]], burst: ['leaf', C.ai],
    card: () => ({ en: 'DRAGON BOAT FESTIVAL', title: '端午 · 艾叶与五彩绳', sub: '门上挂一束艾，案头放一框草木，过一个有草木香的端午。', go: '去挑礼物 ›', to: 'gift' })
  },
  qixi: {
    hero: () => once('qixi', art.qixi), strip: () => once('starStrip', art.starStrip), cardImg: () => once('qxCard', art.qixiCard),
    fx: [['flutter', 4, C.qixi], ['spark', 8, C.qixi]], burst: ['spark', C.qixi],
    card: () => ({ en: 'QIXI · 七夕', title: '七夕 · 一对蝴蝶', sub: '把成对的蝴蝶标本装进同一只画框，送给那个人。', go: '去挑礼物 ›', to: 'gift' })
  },
  zhongqiu: {
    hero: () => once('zhongqiu', art.zhongqiu), strip: () => once('guiStrip', art.guiStrip), cardImg: () => once('zqCard', art.zhongqiuCard),
    fx: [['floret', 16, C.gui]], burst: ['floret', C.gui],
    card: () => ({ en: 'MID-AUTUMN · 中秋', title: '中秋 · 月下桂花', sub: '桂花落的时候，把一枝秋天装进玻璃罩带回家。', go: '去挑礼物 ›', to: 'gift' })
  },
  season: {
    hero: (i) => once(`sprig${i.label}`, () => art.seasonSprig(i.label)), strip: (i) => once(`sprig${i.label}`, () => art.seasonSprig(i.label)),
    cardImg: (i) => once(`sprigC${i.label}`, () => art.seasonSprig(i.label, 240, 120)),
    fx: (i) => SEASON_FX[i.label] || SEASON_FX.春,
    burst: (i) => { const f = (SEASON_FX[i.label] || SEASON_FX.春)[0]; return [f[0], f[2]] },
    card: (i) => (i.term ? { en: `SOLAR TERM · ${i.label}`, title: `${i.term} · 今日交节`, sub: `翻开今天的博物日历，看${i.term}这一天的物候。`, go: '看日签 ›', to: 'calendar' } : null)
  }
}

/** 粒子：种类决定起点与动画，序号决定位置 / 大小 / 节奏（确定性，不用随机数，前后两次渲染一致） */
const SIZE = { snow: [6, 3], spark: [8, 4], rise: [5, 2], petal: [14, 4], catkin: [10, 3], firefly: [7, 2], leaf: [18, 5], floret: [7, 2], flutter: [30, 6] }
const DUR = { snow: [9, 6], spark: [2.4, 2], rise: [4, 3], petal: [8, 5], catkin: [12, 6], firefly: [5, 4], leaf: [9, 5], floret: [7, 5], flutter: [14, 6] }
function particles(list, tone) {
  const out = []
  list.forEach(([kind, n, colors], k) => {
    for (let i = 0; i < n; i++) {
      const j = i + k * 7
      const size = SIZE[kind][0] + ((j * 7) % 4) * SIZE[kind][1] / 2
      const dur = DUR[kind][0] + ((j * 5) % 6) * DUR[kind][1] / 5
      const delay = -((j * 13) % 11) * dur / 11
      const top = kind === 'spark' || kind === 'firefly' ? `top:${(j * 37) % 130}rpx;` : kind === 'rise' ? 'top:150rpx;' : ''
      const bg = kind === 'flutter' ? '' : `background:${colors[j % colors.length]};`
      const glow = kind === 'firefly' ? `box-shadow:0 0 ${size * 2}rpx ${colors[0]};` : ''
      out.push({ key: `${kind}${i}`, cls: `is-${kind}${kind === 'flutter' ? ' f' + (j % 3) : ''}${kind === 'leaf' && tone ? ' ' + tone : ''}`, style: `left:${(j * 53 + 7) % 100}%;${top}width:${size}rpx;height:${kind === 'leaf' && tone === 'ai' ? size * 0.42 : size}rpx;${bg}${glow}animation-duration:${dur}s;animation-delay:${r2(delay)}s;` })
    }
  })
  return out
}
const r2 = (n) => Math.round(n * 100) / 100
const val = (v, info) => (typeof v === 'function' ? v(info) : v)

function build(id, info, variant) {
  const def = SKINS[id]
  const base = { skin: id, tone: info.tone || '', heroImg: '', stripImg: '', cardImg: '', card: null, particles: [], lanterns: [] }
  if (!def) return Object.assign(base, { skin: '' })
  if (variant === 'card') {
    const card = def.card(info)
    if (!card) return Object.assign(base, { skin: '' })
    return Object.assign(base, { card, cardImg: def.cardImg(info) })
  }
  if (variant === 'strip') return Object.assign(base, { stripImg: def.strip(info) })
  const out = Object.assign(base, { heroImg: def.hero(info), particles: particles(val(def.fx, info), id === 'duanwu' ? 'ai' : '') })
  if (def.lanterns) {
    const l = once('lantern', art.lantern)
    out.lanterns = [6, 24, 76, 92].map((x, i) => ({ key: `l${i}`, src: l, style: `left:${x}%;animation-delay:${-i * 0.7}s;${i % 2 ? 'height:120rpx;width:60rpx;' : ''}` }))
  }
  return out
}

let reduceMotion = null
function motionOk() {
  if (reduceMotion === null) {
    reduceMotion = false
    try {
      const s = wx.getSystemInfoSync ? wx.getSystemInfoSync() : null
      reduceMotion = !!(s && s.reduceMotion)
    } catch (e) { /* ignore */ }
  }
  return !reduceMotion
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
    lanterns: [],
    bursts: []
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
      clearTimeout(this._burstTimer)
    }
  },
  methods: {
    apply(info) {
      const id = (info && info.id) || ''
      this._info = info || {}
      const before = this.data.skin
      if (!id) {
        if (before) this.setData({ skin: '', bursts: [] }, () => this.triggerEvent('skinchange', { skin: '' }))
        return
      }
      const next = build(id, info, this.properties.variant)
      this.setData(next, () => { if (next.skin !== before) this.triggerEvent('skinchange', { skin: next.skin }) })
    },

    /** 点一下头图：从点按处绽开 8 粒同款粒子（外层定方向，内层飞出去再淡掉） */
    onBurst(e) {
      const def = SKINS[this.data.skin]
      if (!def || !motionOk()) return
      const [kind, colors] = val(def.burst, this._info)
      const x = (e && e.detail && e.detail.x) || 180
      const sys = this._winW || (this._winW = (wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync()).windowWidth || 375)
      const left = Math.max(4, Math.min(96, (x / sys) * 100))
      const seed = (this._seed = ((this._seed || 0) + 1) % 1000)
      const fresh = Array.from({ length: 8 }, (_, i) => ({
        key: `b${seed}-${i}`,
        wrap: `left:${left}%;top:60rpx;transform:rotate(${i * 45 + (seed % 4) * 11}deg);`,
        cls: `is-${kind === 'flutter' ? 'spark' : kind}`,
        style: `width:${kind === 'leaf' ? 16 : 10}rpx;height:${kind === 'leaf' ? 10 : 10}rpx;background:${colors[i % colors.length]};`
      }))
      this.setData({ bursts: this.data.bursts.concat(fresh).slice(-24) })
      clearTimeout(this._burstTimer)
      this._burstTimer = setTimeout(() => this.setData({ bursts: [] }), 1500)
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
