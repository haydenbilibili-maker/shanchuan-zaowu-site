/**
 * HorseMotion —— 「马上有」动画（长春店镇店黑马的品牌形象）
 *
 *   state="run"   奔跑，用于加载；进场晚 180ms，秒开的请求不会闪一下
 *   state="idle"  静立：甩尾、刨两下前蹄，演两遍后停住，用于空状态
 *                 加 tappable：点它会抬头应一声（轻震一下），应完回到静立
 *   state="nod"   抬头再低头应一声（只一次），用于成功提示
 *   state="pass"  驮着一张心愿签从屏幕左侧跑到右侧，只跑一次；跑完触发 bind:done
 *
 * 约定：
 *   - 纯装饰，读屏不念；加载文案由 label 给出（或由页面自己写），不能只有动画没有字
 *   - 除 tappable 外不拦点击；系统开了「减弱动态效果」时：run / idle / nod 停在一帧，pass 整段不出现
 *   - 一屏最多一匹；用于错误、支付、售后、伴宠纪念等场合不合适，不要接
 * 精灵图由 scripts/make-horse-sprites.mjs 生成，画源 scripts/horse/rig.mjs。
 */
const PASS_MS = 1500
/** 点头 0.2s 起步 + 1.6s 动作，留一点余量再换回静立 */
const GREET_MS = 1900

Component({
  properties: {
    state: { type: String, value: 'run' },
    /** 宽（rpx）；高固定为宽的 0.8 */
    size: { type: Number, value: 200 },
    label: { type: String, value: '' },
    /** 只对 idle 生效 */
    tappable: { type: Boolean, value: false }
  },
  /** greeting：'' 没在应 · 'wait' 等点头图加载 · 'on' 正在应 */
  data: { width: 200, height: 160, greeting: '' },
  observers: {
    size(n) {
      const width = Number(n) > 0 ? Number(n) : 200
      this.setData({ width, height: Math.round(width * 0.8) })
    },
    state(s) {
      this.clearPass()
      this.endGreet()
      // 不靠 animationend：减弱动态效果时没有动画，事件永远不来，宿主会一直等
      if (s === 'pass') this._passTimer = setTimeout(() => { this._passTimer = null; this.triggerEvent('done') }, PASS_MS)
    }
  },
  lifetimes: {
    detached() {
      this.clearPass()
      if (this._greetTimer) clearTimeout(this._greetTimer)
    }
  },
  methods: {
    onTap() {
      if (!this.data.tappable || this.data.state !== 'idle' || this.data.greeting) return
      try { wx.vibrateShort({ type: 'light' }) } catch (e) { /* 旧基础库 */ }
      this.setData({ greeting: 'wait' })
      // 图一直没加载出来也要能收场，下次还能再点
      this._greetTimer = setTimeout(() => this.endGreet(), GREET_MS)
    },
    onNodReady() {
      if (this.data.greeting !== 'wait') return
      clearTimeout(this._greetTimer)
      this.setData({ greeting: 'on' })
      this._greetTimer = setTimeout(() => this.endGreet(), GREET_MS)
    },
    endGreet() {
      if (this._greetTimer) { clearTimeout(this._greetTimer); this._greetTimer = null }
      if (this.data.greeting) this.setData({ greeting: '' })
    },
    clearPass() {
      if (this._passTimer) { clearTimeout(this._passTimer); this._passTimer = null }
    }
  }
})
