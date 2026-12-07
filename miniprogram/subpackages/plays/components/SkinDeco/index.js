/**
 * 节日皮肤装饰（2026-12-07 多皮肤模式 · 首套：圣诞）
 *
 * variant：
 *   hero  首页问候区上方：松枝花环 + 轻雪（仅首页，雪花 14 片、慢落；系统「减弱动态效果」时静止）
 *   card  首页节日卡：刻版冬青 + 一句话 + 去礼赠（礼赠关闭时去馆藏）
 *   strip 其它 Tab 页顶：一条细花环
 * 皮肤由 utils/skin 决定（服务端北京时间档期 / 超管本机预览）；默认皮肤时整个组件不渲染任何节点。
 * 放在 plays 分包：主包只留 utils/skin（id 与订阅），图与样式都在这里。
 */
const { currentSkinId, subscribeSkin, ensureSkin } = require('../../../../utils/skin')
const art = require('./art')

let GARLAND = ''
let HOLLY = ''

function flakes(n) {
  const out = []
  for (let i = 0; i < n; i++) {
    const left = (i * 53 + 7) % 100
    const size = 6 + ((i * 7) % 4) * 3
    const dur = 9 + ((i * 5) % 6)
    const delay = -((i * 13) % 11)
    out.push({ key: `f${i}`, style: `left:${left}%;width:${size}rpx;height:${size}rpx;animation-duration:${dur}s;animation-delay:${delay}s;` })
  }
  return out
}

Component({
  options: { addGlobalClass: true },
  properties: {
    variant: { type: String, value: 'strip' }
  },
  data: {
    skin: '',
    garland: '',
    holly: '',
    flakes: []
  },
  lifetimes: {
    attached() {
      this.apply(currentSkinId())
      this._unsub = subscribeSkin((id) => this.apply(id))
      ensureSkin()
    },
    detached() {
      if (this._unsub) this._unsub()
    }
  },
  methods: {
    apply(id) {
      if (id !== 'christmas') {
        if (this.data.skin) this.setData({ skin: '' })
        return
      }
      if (!GARLAND) GARLAND = art.garland()
      const v = this.properties.variant
      if (v === 'card' && !HOLLY) HOLLY = art.holly()
      this.setData({
        skin: id,
        garland: v === 'card' ? '' : GARLAND,
        holly: v === 'card' ? HOLLY : '',
        flakes: v === 'hero' ? flakes(14) : []
      })
    },

    /** 个别机型解不出 SVG：收起图位，不留空框（节日卡文字照常） */
    onArtError() {
      this.setData({ garland: '', holly: '' })
    },

    onCardTap() {
      let gift = false
      try {
        const c = require('../../../../utils/contentDisplayFlags').getCachedContentDisplayFlags()
        gift = !!(c && c.flags && c.flags.showGift)
      } catch (e) { /* ignore */ }
      if (gift) {
        wx.navigateTo({ url: '/subpackages/feature/gift/hub/index?from=skin_christmas' })
      } else {
        wx.switchTab({ url: '/pages/category/index' })
      }
    }
  }
})
