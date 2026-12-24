/**
 * EmptyState —— 顾客端统一空状态 / 失败态（2026-12-01 全局扫描审计 H）
 *
 * 一套语言：一枚黄铜标本框记号 → 英文眉题 → 中文标题 → 一句说明 → 至多一个按钮。
 *   - tone="empty"（默认）：还没有内容；tone="error"：读取失败，按钮默认文案「重新加载」
 *   - action 不传则不出按钮；按钮默认描边（页面已有实心主操作时不抢），actionKind="primary" 才是金底
 *   - size="inline"：嵌在卡片 / 分栏里，留白减半，不出记号
 *   - mark="horse"：记号换成静立的「马上有」，只用于「还没有内容」
 *   - 可用 slot 放页面自带的记号（如订单页保险箱），传 custom-mark 后不画默认记号
 *
 * 点击按钮触发 bind:action；页面自己决定去哪（不在组件里写跳转，避免把路由写死）。
 */
Component({
  options: { multipleSlots: true, addGlobalClass: false },
  externalClasses: ['ext-class'],
  properties: {
    tone: { type: String, value: 'empty' },
    eyebrow: { type: String, value: '' },
    title: { type: String, value: '' },
    desc: { type: String, value: '' },
    action: { type: String, value: '' },
    actionKind: { type: String, value: 'outline' },
    size: { type: String, value: 'block' },
    customMark: { type: Boolean, value: false },
    /** 'horse' = 用静立的「马上有」代替标本框记号；失败态不生效（出错时不放动画） */
    mark: { type: String, value: '' }
  },
  data: { eyebrowText: '' },
  observers: {
    'eyebrow, tone': function (eyebrow, tone) {
      this.setData({ eyebrowText: eyebrow || (tone === 'error' ? 'NOT LOADED' : 'NOTHING HERE YET') })
    }
  },
  methods: {
    onAction() {
      this.triggerEvent('action')
    }
  }
})
