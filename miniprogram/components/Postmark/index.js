/**
 * Postmark —— 邮戳组件（2026-12-01，与订单邮戳同一套，规范见 docs/邮戳规范_2026-12-01.md）
 *
 * 用于「售罄」（商品卡、分类宫格、购物车缩略图、积分商城）与「藏家护照」六站（st-*）。订单页的邮戳仍在 order-detail 内联（位置规则特殊）。
 *   kind   邮戳种类；soldout 的图在主包 /assets/postmarks，其它在 business 分包
 *   label  圆心中文（≤4 字）；date 可选（MM·DD）
 *   size   sm 112rpx（缩略图）/ md 148rpx（商品卡）/ lg 188rpx（详情大图）
 * backed 用于压在照片上；图加载失败整枚不显示；不可点（pointer-events: none），读屏念「邮戳：<label>」。
 *
 * 2026-12-01 邮戳体系统一：全站状态戳 / 纪念戳都走这个组件（订单面单除外），图按 kind 去对应分包取：
 *   业务戳 · 圆   office / gift / transit / delivered / returns / admit（深色面）、admit-paper / delivered-paper（浅纸面：票根、码面）
 *   业务戳 · 矩形 void / arrive（深色面） —— 中文居中，宽度见 wxss 的 .pm--rect
 *   纪念戳        qian-red（今日一签）—— 中文已烤在图里，页面只叠日期（YYYY.MM.DD）到日期带
 */
const MAIN_KINDS = { soldout: true, 'st-identify': true, 'st-atlas': true, 'st-guide': true, 'st-badge': true, 'st-collect': true, 'st-visit': true }
const DIR_BUSINESS = '/subpackages/business/assets/postmarks/'
const DIR_PLAYS = '/subpackages/plays/assets/postmarks/'
const RECT = { void: true, arrive: true }
const COMMEM = { 'qian-red': true }

function dirOf(key) {
  if (MAIN_KINDS[key]) return '/assets/postmarks/'
  if (COMMEM[key]) return DIR_PLAYS
  return DIR_BUSINESS
}

Component({
  options: { addGlobalClass: false },
  externalClasses: ['ext-class'],
  properties: {
    kind: { type: String, value: 'soldout' },
    label: { type: String, value: '售罄' },
    date: { type: String, value: '' },
    size: { type: String, value: 'md' },
    still: { type: Boolean, value: false },
    // 压在照片上时垫一枚半透明深色圆底（照片花、红色主体时朱砂红会被吃掉）
    backed: { type: Boolean, value: false }
  },
  data: { src: '', failed: false, shape: 'round' },
  observers: {
    kind(k) {
      const key = String(k || 'soldout').replace(/[^a-z-]/g, '')
      this.setData({
        failed: false,
        shape: RECT[key] ? 'rect' : (COMMEM[key] ? 'commem' : 'round'),
        src: `${dirOf(key)}${key}.png`
      })
    }
  },
  methods: {
    onArtError() { this.setData({ failed: true }) }
  }
})
