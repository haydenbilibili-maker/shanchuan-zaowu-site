/**
 * 节日皮肤装饰（2026-12-07 多皮肤模式 · 第二轮）
 *
 * 每套皮肤 = 一张 SKINS 配置：头图 hero、细条 strip、节日卡 card、粒子 fx（种类 × 数量 × 色板）。
 * variant：
 *   hero  overlay=true（首页有头图时）：叠在头图顶缘，不占任何版面高度；挂饰与粒子落在照片上，
 *         挂饰下方一枚玻璃小签（节日卡的精简版，点了去礼赠 / 日历 / 馆藏）。
 *         overlay=false（头图关了时的回退）：在问候区上方占位，同第一版
 *   hero  首页问候区上方：头图（出场淡入）+ 粒子层（落雪 / 花瓣 / 银杏 / 萤火 / 桂花 / 蝴蝶 / 升腾火星 / 星光 /
 *         蒲公英种子 / 光束里的金尘 / 气泡 / 标本签）；
 *         点一下头图，从点按处绽开一小簇同款粒子（1.4 秒后收起）
 *   card  首页节日卡：一句话 + 去处（礼赠 / 博物日历）；四季底只在交节日出卡
 *   strip 其它 Tab 页：头部内一条细花边（在流内，页面量头部高度时算进去，不遮列表）
 * 默认皮肤时整个组件不渲染任何节点；系统「减弱动态效果」时粒子全部静止、不出绽开。
 * 超管「动效强度」：full 标准 / lite 粒子减半、不出绽开 / off 不出粒子（头图、卡片照常）。
 * 第四轮（2026-12-07 晚）：
 *   景深  粒子分远 / 中 / 近三层：远处小、慢、淡，近处大、快、略虚 —— 像在空间里落，不是贴在一张纸上
 *   夜色  19:00–05:59（本机时间）宫灯透光、雪与星更亮，花环 / 金线 / 宫灯处多几点闪光
 *   摇一摇 首页头图叠层在、动效强度「标准」、没开减弱动态时监听加速度：摇一下手机下一阵同款粒子雨（2.5 秒内只认一次）；
 *         每套皮肤在这台手机上第一次出现时，小签下提示一次「摇一摇手机 · 下一场雪」。页面隐藏 / 组件卸载即停听
 *   门楣  花边在风里轻轻摆；点花边（只有花边那一条，不挡照片）从点按处绽开一簇
 * 第五轮（2026-12-27，产品负责人「节制但有格调、视觉焦点明确」）：
 *   入场有动静，随后安静 —— 粒子走两遍即止，花边与宫灯摆几下停稳；四季换成一枝随节气开合的花木（见 art.js）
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
  qixi: ['#8FA3C8', '#C98AA0', '#E8E2D6'],
  seed: ['rgba(244,239,230,.85)'],
  mote: ['#F1DDA8', '#E0C48A'],
  bubble: ['rgba(159,178,214,.5)', 'rgba(232,183,200,.5)', 'rgba(141,178,122,.5)'],
  tag: ['#D9C9A4', '#C9B68A', '#E6D9B8']
}

/** 四季底：每季一种粒子 */
const SEASON_FX = {
  春: [['petal', 9, C.peach], ['catkin', 5, C.catkin]],
  夏: [['firefly', 10, C.firefly]],
  秋: [['leaf', 10, C.ginkgo]],
  冬: [['snow', 12, C.snow]]
}

/** 节气在本季里排第几（0–5）：花枝的开合跟着它走 */
const TERMS = { 春: ['立春', '雨水', '惊蛰', '春分', '清明', '谷雨'], 夏: ['立夏', '小满', '芒种', '夏至', '小暑', '大暑'], 秋: ['立秋', '处暑', '白露', '秋分', '寒露', '霜降'], 冬: ['立冬', '小雪', '大雪', '冬至', '小寒', '大寒'] }
/** 每季首日（立春 / 立夏 / 立秋 / 立冬，公历相差不超过一天） */
const SEASON_FROM = { 春: [1, 4], 夏: [4, 5], 秋: [7, 7], 冬: [10, 7] }
function stageOf(info) {
  const label = TERMS[info.label] ? info.label : '春'
  const at = TERMS[label].indexOf(info.term)
  if (at >= 0) return at
  // 交节日以外不下发节气名：按北京日期推算到第几个（误差一天，只影响花开几朵）
  const now = info.now || Date.now()
  const bj = new Date(now + 8 * 3600 * 1000)
  let from = Date.UTC(bj.getUTCFullYear(), SEASON_FROM[label][0], SEASON_FROM[label][1])
  const today = Date.UTC(bj.getUTCFullYear(), bj.getUTCMonth(), bj.getUTCDate())
  if (label === '冬' && bj.getUTCMonth() < 6) from = Date.UTC(bj.getUTCFullYear() - 1, 10, 7)
  const st = Math.floor((today - from) / 86400000 / 15.2)
  return st >= 0 && st <= 5 ? st : 3
}

const SKINS = {
  christmas: {
    hero: () => once('garland', art.garland), strip: () => once('garland', art.garland), cardImg: () => once('holly', art.holly),
    fx: [['snow', 14, C.snow]], burst: ['snow', C.snow],
    card: () => ({ en: 'MERRY CHRISTMAS · 12.25', title: '圣诞季 · 送一份山海', sub: '一只蝴蝶，或一枚螺。', go: '去挑礼物 ›', to: 'gift' })
  },
  newyear: {
    hero: () => once('fireworks', art.fireworks), strip: () => once('spStrip', art.sparkleStrip), cardImg: () => once('clock', art.clock),
    fx: [['spark', 8, C.gold], ['rise', 8, C.gold]], burst: ['spark', C.gold],
    card: (i) => ({ en: `HAPPY NEW YEAR · ${i.label || ''}`, title: '新年 · 翻开新的一页', sub: '博物日历，每天一种。', go: '翻开日历 ›', to: 'calendar' })
  },
  chunjie: {
    hero: () => once('plum', art.plum), strip: () => once('lnStrip', art.lanternStrip), cardImg: () => once('cjCard', art.chunjieCard),
    lanterns: true, fx: [['petal', 12, C.plum]], burst: ['petal', C.plum],
    card: (i) => ({ en: `SPRING FESTIVAL · ${i.label || ''}`, title: '新春 · 把山海带回家过年', sub: '年货里，放一件标本。', go: '去挑年礼 ›', to: 'gift' })
  },
  duanwu: {
    hero: () => once('duanwu', art.duanwu), strip: () => once('silk', art.silkStrip), cardImg: () => once('dwCard', art.duanwuCard),
    fx: [['leaf', 9, C.ai]], burst: ['leaf', C.ai],
    card: () => ({ en: 'DRAGON BOAT FESTIVAL', title: '端午 · 艾叶与五彩绳', sub: '案头放一框草木。', go: '去挑礼物 ›', to: 'gift' })
  },
  qixi: {
    hero: () => once('qixi', art.qixi), strip: () => once('starStrip', art.starStrip), cardImg: () => once('qxCard', art.qixiCard),
    fx: [['flutter', 4, C.qixi], ['spark', 8, C.qixi]], burst: ['spark', C.qixi],
    card: () => ({ en: 'QIXI · 七夕', title: '七夕 · 一对蝴蝶', sub: '装进同一只画框。', go: '去挑礼物 ›', to: 'gift' })
  },
  zhongqiu: {
    hero: () => once('zhongqiu', art.zhongqiu), strip: () => once('guiStrip', art.guiStrip), cardImg: () => once('zqCard', art.zhongqiuCard),
    fx: [['floret', 16, C.gui]], burst: ['floret', C.gui],
    card: () => ({ en: 'MID-AUTUMN · 中秋', title: '中秋 · 月下桂花', sub: '一枝秋天，装进玻璃罩。', go: '去挑礼物 ›', to: 'gift' })
  },
  midyear: {
    hero: () => once('midyear', art.midyear), strip: () => once('tagStrip', art.tagStrip), cardImg: () => once('myCard', art.midyearCard),
    fx: [['tag', 8, C.tag], ['spark', 6, C.gold]], burst: ['tag', C.tag],
    card: () => ({ en: 'MID-YEAR COLLECTORS · 06.18', title: '年中藏品节 · 给收藏添一件', sub: '每一件都有编号与档案。', go: '去馆藏 ›', to: 'category' })
  },
  double11: {
    hero: () => once('double11', art.double11), strip: () => once('pinStrip', art.pinStrip), cardImg: () => once('d11Card', art.double11Card),
    fx: [['tag', 8, C.tag], ['spark', 8, C.gold]], burst: ['spark', C.gold],
    card: () => ({ en: 'DOUBLE ELEVEN · 11.11', title: '双十一 · 囤一份山海', sub: '年末的礼，现在挑。', go: '去馆藏 ›', to: 'category' })
  },
  earthday: {
    hero: () => once('earthday', art.earthday), strip: () => once('seeds', art.seedStrip), cardImg: () => once('edCard', art.earthCard),
    fx: [['seed', 12, C.seed]], burst: ['seed', C.seed],
    card: () => ({ en: 'EARTH DAY · 04.22', title: '地球日 · 吹散一朵蒲公英', sub: '今天的日签，写给自然。', go: '看日签 ›', to: 'calendar' })
  },
  museumday: {
    hero: () => once('museumday', art.museumday), strip: () => once('labels', art.labelStrip), cardImg: () => once('mdCard', art.museumCard),
    beam: true, fx: [['mote', 18, C.mote]], burst: ['mote', C.mote],
    card: () => ({ en: 'MUSEUM DAY · 05.18', title: '博物馆日 · 一座口袋博物馆', sub: '一只玻璃罩，就是一间展厅。', go: '去馆藏 ›', to: 'category' })
  },
  kidsday: {
    hero: () => once('kidsday', art.kidsday), strip: () => once('bugs', art.bugStrip), cardImg: () => once('kdCard', art.kidsCard),
    fx: [['bubble', 12, C.bubble]], burst: ['bubble', C.bubble],
    card: () => ({ en: "CHILDREN'S DAY · 06.01", title: '儿童节 · 小小博物学家', sub: '送一只放大镜下的瓢虫。', go: '去挑礼物 ›', to: 'gift' })
  },
  season: {
    hero: (i) => once(`sprig${i.label}${stageOf(i)}`, () => art.seasonSprig(i.label, stageOf(i))),
    // 头图门楣与问候区同一枝；其他 Tab 页顶是矮一截的同一枝
    strip: (i) => (i.over ? once(`sprig${i.label}${stageOf(i)}`, () => art.seasonSprig(i.label, stageOf(i))) : once(`sprigS${i.label}${stageOf(i)}`, () => art.seasonSprig(i.label, stageOf(i), 750, 56))),
    cardImg: (i) => once(`sprigC${i.label}${stageOf(i)}`, () => art.seasonBadge(i.label, stageOf(i))),
    fx: (i) => SEASON_FX[i.label] || SEASON_FX.春,
    burst: (i) => { const f = (SEASON_FX[i.label] || SEASON_FX.春)[0]; return [f[0], f[2]] },
    card: (i) => (i.term ? { en: `SOLAR TERM · ${i.label}`, title: `${i.term} · 今日交节`, sub: `看今天的物候。`, go: '看日签 ›', to: 'calendar' } : null)
  }
}

/** 粒子：种类决定起点与动画，序号决定位置 / 大小 / 节奏（确定性，不用随机数，前后两次渲染一致） */
const SIZE = { snow: [6, 3], spark: [8, 4], rise: [5, 2], petal: [14, 4], catkin: [10, 3], firefly: [7, 2], leaf: [18, 5], floret: [7, 2], flutter: [30, 6], seed: [18, 4], mote: [4, 2], bubble: [16, 8], tag: [14, 4] }
const DUR = { snow: [9, 6], spark: [2.4, 2], rise: [4, 3], petal: [8, 5], catkin: [12, 6], firefly: [5, 4], leaf: [9, 5], floret: [7, 5], flutter: [14, 6], seed: [11, 6], mote: [7, 5], bubble: [6, 4], tag: [8, 5] }
/** 动效强度：full 全量 / lite 减半 / off 不出粒子（静态装饰照常） */
const FX_SCALE = { full: 1, lite: 0.5, off: 0 }
/** 景深三层：远 / 中 / 近 —— 个头、速度与淡度（远处 0.5 透明、近处略虚，见 wxss .d0 / .d2） */
const DEPTH = [{ s: 0.65, t: 1.35 }, { s: 1, t: 1 }, { s: 1.3, t: 0.8 }]
function particles(list, tone, fx, over) {
  const out = []
  // 叠在照片上：数量收到一半、个头收到七成，照片是主角
  const scale = (FX_SCALE[fx] === undefined ? 1 : FX_SCALE[fx]) * (over ? 0.5 : 1)
  list.forEach(([kind, total, colors], k) => {
    const n = Math.round(total * scale)
    for (let i = 0; i < n; i++) {
      const j = i + k * 7
      const dp = kind === 'flutter' ? 1 : j % 3
      const size = r2((SIZE[kind][0] + ((j * 7) % 4) * SIZE[kind][1] / 2) * (over ? 0.7 : 1) * DEPTH[dp].s)
      const dur = r2((DUR[kind][0] + ((j * 5) % 6) * DUR[kind][1] / 5) * DEPTH[dp].t)
      const delay = -((j * 13) % 11) * dur / 11
      const top = kind === 'spark' || kind === 'firefly' || kind === 'mote' ? `top:${(j * 37) % 130}rpx;` : kind === 'rise' || kind === 'bubble' || kind === 'seed' ? `top:${150 + (j % 4) * 30}rpx;` : ''
      const bg = kind === 'flutter' || kind === 'seed' ? '' : kind === 'bubble' ? `border-color:${colors[j % colors.length]};` : `background:${colors[j % colors.length]};`
      const glow = kind === 'firefly' ? `box-shadow:0 0 ${size}rpx rgba(216,233,138,.45);` : ''
      out.push({ key: `${kind}${i}`, cls: `is-${kind} d${dp}${kind === 'flutter' ? ' f' + (j % 3) : ''}${kind === 'leaf' && tone ? ' ' + tone : ''}`, style: `left:${(j * 53 + 7) % 100}%;${top}width:${size}rpx;height:${kind === 'leaf' && tone === 'ai' ? size * 0.42 : kind === 'tag' ? size * 1.4 : size}rpx;${bg}${glow}animation-duration:${dur}s;animation-delay:${r2(delay)}s;` })
    }
  })
  return out
}
const r2 = (n) => Math.round(n * 100) / 100
const val = (v, info) => (typeof v === 'function' ? v(info) : v)

function build(id, info, variant, overlay) {
  const def = SKINS[id]
  info = Object.assign({}, info, { over: overlay })
  const base = { skin: id, tone: info.tone || '', heroImg: '', stripImg: '', cardImg: '', card: null, particles: [], lanterns: [], beam: false }
  if (!def) return Object.assign(base, { skin: '' })
  if (variant === 'card') {
    const card = def.card(info)
    if (!card) return Object.assign(base, { skin: '' })
    return Object.assign(base, { card, cardImg: def.cardImg(info) })
  }
  if (variant === 'strip') return Object.assign(base, { stripImg: def.strip(info) })
  const pillCard = overlay ? def.card(info) : null
  if (pillCard) Object.assign(base, { card: pillCard, cardImg: def.cardImg(info) })
  // 叠在头图上只挂「门楣」：一条细花边从照片顶缘垂下（春节是四盏宫灯），整幅头图留给没有头图时的回退
  const heroImg = overlay ? (def.lanterns ? '' : def.strip(info)) : def.hero(info)
  const night = isNight()
  const list = val(def.fx, info).concat(night && GLINT[id] ? [['spark', 4, GLINT[id]]] : [])
  const out = Object.assign(base, { heroImg, night, beam: !overlay && !!def.beam, particles: particles(list, id === 'duanwu' ? 'ai' : '', info.fx, overlay) })
  if (def.lanterns) {
    const l = once('lantern', art.lantern)
    // 右侧一大一小两盏，左边留给小签（原来四盏等距排开，和照片抢眼）
    out.lanterns = [82, 93].map((x, i) => ({ key: `l${i}`, src: l, style: `left:${x}%;animation-delay:${i * 0.4}s;${i ? '' : 'height:120rpx;width:60rpx;'}` }))
  }
  return out
}

/** 夜里花环 / 金线 / 宫灯处多几点闪光 */
const GLINT = { christmas: C.gold, newyear: C.gold, chunjie: ['#F6C36B', '#E0C48A'], zhongqiu: ['#F1DDA8'], qixi: ['#E8E2D6'], double11: C.gold }
function isNight() {
  const h = new Date().getHours()
  return h >= 19 || h < 6
}

/** 摇一摇的那阵雨叫什么（提示用） */
const SHOWER_WORD = { snow: '一场雪', petal: '一阵花瓣雨', floret: '一阵桂花雨', leaf: '一阵落叶', spark: '一阵星光', seed: '一阵蒲公英', bubble: '一串泡泡', tag: '一阵签纸雨', mote: '一阵金尘', firefly: '一群萤火', rise: '一阵火星', catkin: '一阵柳絮' }
const SHAKE_TIP_KEY = 'SKIN_SHAKE_TIPS'
const SHAKE_DELTA = 1.6 // 相邻两帧 |x|+|y|+|z| 的差（单位 g）；走路晃动约 0.3–0.6
const SHAKE_GAP = 2500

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
    variant: { type: String, value: 'strip' },
    overlay: { type: Boolean, value: false }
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
    beam: false,
    night: false,
    bursts: [],
    shower: [],
    shakeTip: ''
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
      clearTimeout(this._showerTimer)
      clearTimeout(this._tipTimer)
      this.stopShake()
    }
  },
  pageLifetimes: {
    show() {
      // 回到首页：夜色可能变了（白天进、晚上回来），重算一次；摇一摇重新开听
      if (this.data.skin && this.data.night !== isNight()) this.apply(this._info)
      this.startShake()
    },
    hide() {
      this.stopShake()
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
      const next = build(id, info, this.properties.variant, this.properties.overlay)
      this.setData(next, () => { if (next.skin !== before) this.triggerEvent('skinchange', { skin: next.skin }) })
      if (next.skin !== before) {
        this.startShake()
        this.maybeShakeTip()
      }
    },

    /** 摇一摇只在：首页头图叠层 + 有皮肤 + 动效强度标准 + 没开减弱动态 */
    shakeOk() {
      return this.properties.overlay && this.properties.variant === 'hero' && !!SKINS[this.data.skin] && motionOk() && (!this._info || !this._info.fx || this._info.fx === 'full')
    },

    startShake() {
      if (this._shakeOn || !this.shakeOk() || !wx.onAccelerometerChange || !wx.offAccelerometerChange) return
      this._shakeOn = true
      this._prevG = null
      this._onAcc = (r) => {
        const g = Math.abs(r.x) + Math.abs(r.y) + Math.abs(r.z)
        const jump = this._prevG === null ? 0 : Math.abs(g - this._prevG)
        this._prevG = g
        if (jump < SHAKE_DELTA) return
        const now = Date.now()
        if (now - (this._lastShake || 0) < SHAKE_GAP) return
        this._lastShake = now
        this.shower()
      }
      wx.onAccelerometerChange(this._onAcc)
      wx.startAccelerometer({ interval: 'ui', fail: () => {} })
    },

    stopShake() {
      if (!this._shakeOn) return
      this._shakeOn = false
      if (this._onAcc && wx.offAccelerometerChange) wx.offAccelerometerChange(this._onAcc)
      this._onAcc = null
      if (wx.stopAccelerometer) wx.stopAccelerometer({ fail: () => {} })
    },

    /** 一阵粒子雨：14 粒同款，1.2–2 秒落完，2.6 秒后收起 */
    shower() {
      const def = SKINS[this.data.skin]
      if (!def) return
      const [kind, colors] = val(def.burst, this._info)
      const k = kind === 'flutter' ? 'spark' : kind
      const seed = (this._seed = ((this._seed || 0) + 1) % 1000)
      const fresh = Array.from({ length: 14 }, (_, i) => {
        const sz = (k === 'leaf' ? 18 : k === 'bubble' ? 20 : k === 'petal' ? 16 : 10) * (0.7 + (i % 3) * 0.25)
        return {
          key: `s${seed}-${i}`,
          cls: `is-${k}${k === 'leaf' && this.data.skin === 'duanwu' ? ' ai' : ''}`,
          style: `left:${(i * 47 + seed * 13) % 100}%;width:${sz}rpx;height:${k === 'tag' ? sz * 1.4 : sz}rpx;${k === 'bubble' ? 'border-color' : 'background'}:${colors[i % colors.length]};animation-duration:${r2(1.2 + (i % 5) * 0.2)}s;animation-delay:${r2((i % 7) * 0.09)}s;`
        }
      })
      this.setData({ shower: fresh, shakeTip: '' })
      try { wx.vibrateShort({ type: 'light', fail: () => {} }) } catch (e) { /* ignore */ }
      clearTimeout(this._showerTimer)
      this._showerTimer = setTimeout(() => this.setData({ shower: [] }), 2600)
    },

    /** 每套皮肤在这台手机上第一次出现时提示一次（4 秒后收起） */
    maybeShakeTip() {
      if (!this.shakeOk() || !wx.onAccelerometerChange) return
      const id = this.data.skin
      let seen = {}
      try { seen = wx.getStorageSync(SHAKE_TIP_KEY) || {} } catch (e) { /* ignore */ }
      if (seen[id]) return
      seen[id] = 1
      try { wx.setStorageSync(SHAKE_TIP_KEY, seen) } catch (e) { /* ignore */ }
      const kind = val(SKINS[id].burst, this._info)[0]
      this.setData({ shakeTip: `摇一摇手机 · 下${SHOWER_WORD[kind] || '一阵'}` })
      clearTimeout(this._tipTimer)
      this._tipTimer = setTimeout(() => this.setData({ shakeTip: '' }), 4200)
    },

    /** 点一下头图：从点按处绽开 5 粒同款粒子（外层定方向，内层飞出去再淡掉） */
    onBurst(e) {
      const def = SKINS[this.data.skin]
      if (!def || !motionOk() || (this._info && this._info.fx && this._info.fx !== 'full')) return
      const [kind, colors] = val(def.burst, this._info)
      const x = (e && e.detail && e.detail.x) || 180
      const sys = this._winW || (this._winW = (wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync()).windowWidth || 375)
      const left = Math.max(4, Math.min(96, (x / sys) * 100))
      const seed = (this._seed = ((this._seed || 0) + 1) % 1000)
      const fresh = Array.from({ length: 5 }, (_, i) => ({
        key: `b${seed}-${i}`,
        wrap: `left:${left}%;top:60rpx;transform:rotate(${i * 34 - 68 + (seed % 4) * 6}deg);`,
        cls: `is-${kind === 'flutter' ? 'spark' : kind}`,
        style: `width:${kind === 'leaf' ? 16 : kind === 'bubble' ? 18 : 10}rpx;height:${kind === 'tag' ? 14 : kind === 'bubble' ? 18 : 10}rpx;${kind === 'bubble' ? 'border-color' : 'background'}:${colors[i % colors.length]};`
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
      if (card.to === 'category') {
        wx.switchTab({ url: '/pages/category/index' })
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
