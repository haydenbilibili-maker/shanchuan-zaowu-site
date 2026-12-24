/**
 * HorseMotion —— 「马上有」动画（长春店镇店黑马的品牌形象）
 *
 *   state="run"   奔跑，用于加载；进场晚 180ms，秒开的请求不会闪一下
 *   state="idle"  静立，甩尾两次后停住，用于空状态
 *   state="nod"   抬头再低头应一声（只一次），用于成功提示
 *   state="pass"  驮着一张心愿签从屏幕左侧跑到右侧，只跑一次；跑完触发 bind:done
 *
 * 约定：
 *   - 纯装饰，读屏不念；加载文案由 label 给出（或由页面自己写），不能只有动画没有字
 *   - 全程不拦点击；系统开了「减弱动态效果」时：run / idle / nod 停在一帧，pass 整段不出现
 *   - 一屏最多一匹；用于错误、支付、售后、伴宠纪念等场合不合适，不要接
 * 精灵图由 scripts/make-horse-sprites.mjs 生成，画源 scripts/horse/rig.mjs。
 */
const PASS_MS = 1500

Component({
  properties: {
    state: { type: String, value: 'run' },
    /** 宽（rpx）；高固定为宽的 0.8 */
    size: { type: Number, value: 200 },
    label: { type: String, value: '' }
  },
  data: { width: 200, height: 160 },
  observers: {
    size(n) {
      const width = Number(n) > 0 ? Number(n) : 200
      this.setData({ width, height: Math.round(width * 0.8) })
    },
    state(s) {
      this.clearPass()
      // 不靠 animationend：减弱动态效果时没有动画，事件永远不来，宿主会一直等
      if (s === 'pass') this._passTimer = setTimeout(() => { this._passTimer = null; this.triggerEvent('done') }, PASS_MS)
    }
  },
  lifetimes: {
    detached() { this.clearPass() }
  },
  methods: {
    clearPass() {
      if (this._passTimer) { clearTimeout(this._passTimer); this._passTimer = null }
    }
  }
})
