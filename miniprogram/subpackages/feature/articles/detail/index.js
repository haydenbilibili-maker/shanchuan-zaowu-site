// subpackages/feature/articles/detail/index.js
const app = getApp()
const db = wx.cloud.database()
const _ = db.command
const uiIcons = require('../../utils/uiIcons')
const { getWindowInfo } = require('../../../../utils/systemInfo')
const { cdnPath } = require('../../../../config/cloudEnv')
const { openAppModal } = require('../../../../utils/appModal')
const { estimateReadMinutes, progressOf } = require('./readingMeta')
const videoResume = require('./videoResume')
const { blockIfSinglePage } = require('../../../../utils/singlePageMode')

const FALLBACK_COVER = cdnPath('stores/store_shanhaizaowu.png')

function normalizeArticle(article) {
  const item = article || {}
  const images = Array.isArray(item.images) ? item.images.filter(Boolean) : []
  return {
    ...item,
    title: item.title || '山海笔记',
    author: item.author || '山海造物',
    coverImage: item.coverImage || images[0] || FALLBACK_COVER,
    images,
    tags: Array.isArray(item.tags) ? item.tags : [],
    stats: item.stats || { views: 0, likes: 0, comments: 0 }
  }
}

Page({
  data: {
    statusBarHeight: 20,
    categoryIcon: uiIcons.categoryIcon('knowledge'),
    iconView: uiIcons.view,
    iconLike: uiIcons.like,
    iconLikeActive: uiIcons.likeActive,
    iconCollect: uiIcons.collect,
    iconCollectActive: uiIcons.collectActive,
    iconShare: '/assets/icons/share.png',
    fallbackCover: FALLBACK_COVER,
    articleId: '',
    loadError: false,
    article: { stats: { views: 0, likes: 0, comments: 0 }, images: [], tags: [] },
    // 阅读仪式（2026-10-18）：预计时长 / 顶部进度线 / 读到末尾盖「读毕」
    readMinutes: 0,
    readProgress: 0,
    readDone: false,
    readSpent: 0,
    /** 已解析成 https 的分享封面（coverImage 是 cloud:// fileID，分享卡片渲染不了） */
    shareImageUrl: '',
    relatedArticles: [],
    isCollected: false,
    isLiked: false,
    showVideoControls: false,
    /** 续播（2026-10-18）：本机记得上次看到哪 → { t, label }；点了或看过那个位置就收起 */
    videoResumeAt: null,
    videoSpeed: 1.0,
    videoContext: null,
    savingCard: false,
    tagStyle: {
      p: 'margin-bottom: 20px; line-height: 1.8; color: #D5D1C8; text-align: justify;',
      h1: 'font-size: 22px; font-weight: bold; color: #C4A76C; margin: 30px 0 15px;',
      h2: 'font-size: 20px; font-weight: bold; color: #eee; margin: 25px 0 12px; border-left: 4px solid #C4A76C; padding-left: 12px;',
      h3: 'font-size: 18px; font-weight: bold; color: #ddd; margin: 20px 0 10px;',
      img: 'border-radius: 8px; margin: 20px 0; width: 100% !important; height: auto !important; max-width: 100%;',
      blockquote: 'background: rgba(255,255,255,0.04); border-left: 6px solid #C4A76C; padding: 16px; margin: 20px 0; color: #A09A90; font-family: Georgia, "Times New Roman"; font-style: italic;',
      strong: 'color: #fff; font-weight: bold;',
      ul: 'padding-left: 20px; margin: 15px 0;',
      ol: 'padding-left: 20px; margin: 15px 0;',
      li: 'margin: 8px 0; line-height: 1.8;'
    }
  },

  onUnload() {
    if (this._readObserver) this._readObserver.disconnect()
    this.saveVideoSpot()
    if (this._progressTimer) clearTimeout(this._progressTimer)
  },

  /** 阅读进度线：滚动节流 120ms，读视口滚动量（mp-html 异步排版，页高会变，每次现量） */
  onPageScroll() {
    this._scrolled = true
    if (this._endVisible && !this.data.readDone) {
      this.setData({ readDone: true, readSpent: Math.max(1, Math.round((Date.now() - (this._openedAt || Date.now())) / 60000)) })
      if (this._readObserver) this._readObserver.disconnect()
    }
    if (this._progressTimer) return
    this._progressTimer = setTimeout(() => {
      this._progressTimer = null
      if (!this._viewH) {
        try { this._viewH = (wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync()).windowHeight } catch (e) { this._viewH = 600 }
      }
      wx.createSelectorQuery().selectViewport().scrollOffset().exec((res) => {
        const r = res && res[0]
        if (!r) return
        const p = Math.round(progressOf(r.scrollTop, r.scrollHeight, this._viewH) * 100) / 100
        if (p !== this.data.readProgress) this.setData({ readProgress: p })
      })
    }, 120)
  },

  /** 正文末尾标记进入视口（且读者滚动过）→ 盖「读毕」并记用时；每次进页只盖一次 */
  watchReadEnd() {
    if (this._readObserver) this._readObserver.disconnect()
    if (!this.data.readMinutes) return
    wx.nextTick(() => {
      this._readObserver = this.createIntersectionObserver().relativeToViewport({ bottom: 0 })
      this._readObserver.observe('.read-end', (res) => {
        // 记下末尾是否已在视口：短文一打开就整篇可见，之后小幅滚动不会再触发相交回调 → 由 onPageScroll 补盖（2026-10-19 核查）
        if (res) this._endVisible = res.intersectionRatio > 0
        if (!res || !(res.intersectionRatio > 0) || this.data.readDone || !this._scrolled) return
        this.setData({ readDone: true, readSpent: Math.max(1, Math.round((Date.now() - (this._openedAt || Date.now())) / 60000)) })
        if (this._readObserver) this._readObserver.disconnect()
      })
    })
  },

  onLoad(options) {
    this._openedAt = Date.now()
    const win = getWindowInfo()
    this.setData({ statusBarHeight: win.statusBarHeight || 20 })

    if (options.id) {
      this.setData({ articleId: options.id })
      this.loadDetail(options.id)
      this.checkCollectionStatus(options.id)
      this.checkLikeStatus(options.id)
    } else {
      this.setData({ loadError: true })
    }
  },

  onReady() {
    this.videoContext = wx.createVideoContext('article-video', this)
  },

  // 加载文章详情
  async loadDetail(id) {
    wx.showLoading({ title: '加载中…' })
    this.setData({ loadError: false, articleId: id })
    
    try {
      const res = await wx.cloud.callFunction({
        name: 'getArticles',
        data: { action: 'get_detail', articleId: id }
      })
      wx.hideLoading() // 先收遮罩再提示，否则提示会被一起关掉

      if (res.result && res.result.success) {
        const article = normalizeArticle(res.result.data)
        const related = (res.result.relatedArticles || []).map((item) => normalizeArticle(item))
        this.setData({
          article,
          readMinutes: estimateReadMinutes(article && article.content),
          relatedArticles: related,
          categoryIcon: uiIcons.categoryIcon(article.category || 'knowledge'),
          loadError: false
        })
        this.watchReadEnd()
        if (article && article.videoUrl) this.setData({ videoResumeAt: videoResume.resumeOf(wx, article._id || id) })
        // 封面（含 FALLBACK_COVER）是 cloud:// → 预解析成 https，否则分享卡片是黑块
        this.hydrateShareImage(article && article.coverImage)
      } else {
        this.setData({ loadError: true })
        wx.showToast({ title: (res.result && res.result.msg) || '加载失败', icon: 'none' })
      }
    } catch (e) {
      console.error('加载文章失败:', e)
      wx.hideLoading()
      this.setData({ loadError: true })
      wx.showToast({ title: '加载失败', icon: 'none' })
    }
  },

  retryLoad() {
    const id = this.data.articleId
    if (!id) {
      this.goBack()
      return
    }
    this.loadDetail(id)
    this.checkCollectionStatus(id)
    this.checkLikeStatus(id)
  },

  // 检查收藏状态
  async checkCollectionStatus(articleId) {
    try {
      const user = app.globalData.userInfo
      if (!user) return

      const res = await db.collection('collections')
        .where({
          _openid: user._openid,
          targetType: 'article',
          targetId: articleId
        })
        .get()

      this.setData({ isCollected: !!(res.data && res.data.length) })
    } catch (e) {
      console.error('检查收藏状态失败:', e)
    }
  },

  // 检查点赞状态
  async checkLikeStatus(articleId) {
    try {
      const user = app.globalData.userInfo
      if (!user) return

      const res = await db.collection('likes')
        .where({
          _openid: user._openid,
          targetType: 'article',
          targetId: articleId
        })
        .get()

      this.setData({ isLiked: !!(res.data && res.data.length) })
    } catch (e) {
      console.error('检查点赞状态失败:', e)
    }
  },

  // 收藏/取消收藏（经 toggleCollection，避免直写）
  async toggleCollect() {
    if (blockIfSinglePage()) return // 朋友圈单页预览：无登录态，先去完整小程序
    if (this._collecting) return // 连点会收藏又取消
    this._collecting = true
    try {
      const user = app.globalData.userInfo
      if (!user) {
        wx.showToast({ title: '请先登录', icon: 'none' })
        return
      }

      const articleId = this.data.article._id
      if (!articleId) {
        wx.showToast({ title: '内容不存在', icon: 'none' })
        return
      }

      const res = await wx.cloud.callFunction({
        name: 'toggleCollection',
        data: {
          engage: 'articleCollect',
          type: 'article',
          targetId: articleId,
          snapshot: {
            title: this.data.article.title,
            coverImage: this.data.article.coverImage
          }
        }
      })
      const result = (res && res.result) || {}
      if (!result.success) {
        throw new Error(result.msg || '操作失败')
      }
      const collected = result.collected === true || result.action === 'added'
      this.setData({ isCollected: collected })
      wx.showToast({
        title: collected ? '已收藏' : '已取消',
        icon: 'success'
      })
    } catch (e) {
      console.error('收藏操作失败:', e)
      wx.showToast({ title: '操作失败', icon: 'none' })
    } finally {
      this._collecting = false
    }
  },

  // 点赞/取消点赞（经云函数；articles.write:false 不可客户端改 stats）
  async toggleLike() {
    if (blockIfSinglePage()) return // 朋友圈单页预览：无登录态，先去完整小程序
    if (this._liking) return // 连点会点赞又取消，数字也会加两次
    this._liking = true
    try {
      const user = app.globalData.userInfo
      if (!user) {
        wx.showToast({ title: '请先登录', icon: 'none' })
        return
      }

      const articleId = this.data.article._id
      if (!articleId) {
        wx.showToast({ title: '内容不存在', icon: 'none' })
        return
      }
      const currentLikes = (this.data.article.stats && this.data.article.stats.likes) || 0

      const res = await wx.cloud.callFunction({
        name: 'toggleCollection',
        data: {
          engage: 'articleLike',
          targetId: articleId
        }
      })
      const result = (res && res.result) || {}
      if (!result.success) {
        throw new Error(result.msg || '操作失败')
      }
      const liked = result.liked === true || result.action === 'added'
      this.setData({
        isLiked: liked,
        'article.stats.likes': liked
          ? currentLikes + 1
          : Math.max(0, currentLikes - 1)
      })
      wx.vibrateShort({ type: 'light' })
    } catch (e) {
      console.error('点赞操作失败:', e)
      wx.showToast({ title: '操作失败', icon: 'none' })
    } finally {
      this._liking = false
    }
  },

  async saveShareCard() {
    if (this.data.savingCard) return
    if (blockIfSinglePage()) return
    const src = (this.data.article && this.data.article.coverImage) || FALLBACK_COVER
    if (!src) {
      wx.showToast({ title: '暂无可保存的封面', icon: 'none' })
      return
    }
    this.setData({ savingCard: true })
    wx.showLoading({ title: '生成分享卡', mask: true })
    try {
      let filePath = src
      if (src.indexOf('cloud://') === 0) {
        const tmp = await wx.cloud.getTempFileURL({ fileList: [src] })
        filePath = (tmp.fileList && tmp.fileList[0] && tmp.fileList[0].tempFileURL) || ''
      }
      if (!filePath) throw new Error('no url')
      const info = await wx.getImageInfo({ src: filePath })
      wx.hideLoading()
      await new Promise((resolve, reject) => {
        wx.saveImageToPhotosAlbum({
          filePath: info.path,
          success: resolve,
          fail: reject
        })
      })
      wx.showToast({ title: '已保存到相册', icon: 'success' })
    } catch (e) {
      wx.hideLoading()
      const msg = (e && e.errMsg) || ''
      if (msg.indexOf('auth') > -1 || msg.indexOf('authorize') > -1) {
        openAppModal({ title: '需要相册权限', content: '请在设置中允许保存到相册，以便保存分享卡。', showCancel: false }, this)
      } else {
        wx.showToast({ title: '分享卡保存失败', icon: 'none' })
      }
    } finally {
      this.setData({ savingCard: false })
    }
  },

  /** 转载内容：复制原文链接（小程序内不便直接外跳，复制后由用户自行打开） */
  copySourceUrl() {
    const url = (this.data.article && this.data.article.sourceUrl) || ''
    if (!url) return
    wx.setClipboardData({
      data: url,
      success: () => wx.showToast({ title: '原文链接已复制', icon: 'none' }),
      fail: () => wx.showToast({ title: '复制失败，请长按选择', icon: 'none' })
    })
  },

  /** 封面 / 多图点开看整张；兜底封面不开 */
  onZoomImage(e) {
    const src = e.currentTarget.dataset.src
    if (!src || src === this.data.fallbackCover) return
    const list = (this.data.article.images || []).filter(Boolean)
    wx.previewImage({ current: src, urls: list.indexOf(src) >= 0 ? list : [src] })
  },

  onCoverError() {
    if (this.data.article.coverImage !== FALLBACK_COVER) {
      this.setData({ 'article.coverImage': FALLBACK_COVER })
    }
  },

  onRelatedCoverError(e) {
    const idx = e.currentTarget.dataset.index
    if (idx == null) return
    this.setData({ [`relatedArticles[${idx}].coverImage`]: FALLBACK_COVER })
  },

  /** 分享封面预解析：cloud:// → https；失败留空，让微信截图而不是显示黑块 */
  async hydrateShareImage(src) {
    const { resolveShareImage } = require('../../../../utils/util')
    const url = await resolveShareImage(src)
    if (url) this.setData({ shareImageUrl: url })
  },

  onShareAppMessage() {
    const id = this.data.article && this.data.article._id
    return {
      title: (this.data.article && this.data.article.title) || '山海造物',
      path: id ? `/subpackages/feature/articles/detail/index?id=${id}` : '/subpackages/feature/articles/index',
      // coverImage（含 FALLBACK_COVER）是 cloud:// fileID，分享卡片渲染不了 → 用已解析的
      imageUrl: this.data.shareImageUrl || undefined
    }
  },

  // 分享到朋友圈（2026-11-30 审计 L）：打开为单页预览，上面的互动都已拦截并提示「前往小程序」
  onShareTimeline() {
    const a = this.data.article || {}
    const id = a._id || this.data.articleId || ''
    return {
      title: `${a.title || '山海笔记'} | 山海造物`,
      query: id ? `id=${encodeURIComponent(id)}` : '',
      imageUrl: this.data.shareImageUrl || undefined
    }
  },

  // 跳转相关文章
  goToRelatedArticle(e) {
    if (blockIfSinglePage()) return // 单页预览不支持页面跳转
    const id = e.currentTarget.dataset.id
    if (!id) {
      wx.showToast({ title: '内容不存在', icon: 'none' })
      return
    }
    wx.redirectTo({
      url: `/subpackages/feature/articles/detail/index?id=${id}`,
      fail: () => wx.showToast({ title: '无法打开笔记', icon: 'none' })
    })
  },

  // 视频播放事件
  onVideoPlay() {
    this.setData({ showVideoControls: true })
    // 记录视频播放行为
    if (app.globalData.userInfo) {
      wx.cloud.callFunction({
        name: 'trackUserBehavior',
        data: {
          action: 'video_play',
          targetType: 'article',
          targetId: this.data.article._id
        }
      }).catch(() => {})
    }
  },

  onVideoPause() {
    // 暂停时不隐藏控制栏，方便操作；顺手记下看到哪
    this.saveVideoSpot()
  },

  /** 播放进度：只记在内存，每过 5 秒落一次盘；看过续播点就收起「继续」条 */
  onVideoTime(e) {
    const d = (e && e.detail) || {}
    this._videoSpot = { t: Number(d.currentTime) || 0, d: Number(d.duration) || 0 }
    const resume = this.data.videoResumeAt
    if (resume && this._videoSpot.t >= resume.t) this.setData({ videoResumeAt: null })
    if (Math.abs(this._videoSpot.t - (this._videoSavedAt || 0)) >= 5) this.saveVideoSpot()
  },

  saveVideoSpot() {
    const spot = this._videoSpot
    const id = this.data.article && this.data.article._id
    if (!spot || !id) return
    // 「上次看到」条还在、而这次是从头在看（还没看到那个位置）：不覆盖原续播点（2026-10-19 核查）
    const resume = this.data.videoResumeAt
    if (resume && spot.t < resume.t) return
    this._videoSavedAt = spot.t
    videoResume.record(wx, id, spot.t, spot.d)
  },

  /** 一键续播：跳到上次的位置并播放 */
  resumeVideo() {
    const resume = this.data.videoResumeAt
    if (!resume) return
    this.setData({ videoResumeAt: null })
    if (!this.videoContext) this.videoContext = wx.createVideoContext('article-video', this)
    this.videoContext.seek(resume.t)
    this.videoContext.play()
  },

  onVideoEnd() {
    // 看完：不再续播
    this._videoSpot = null
    if (this.data.article && this.data.article._id) videoResume.clear(wx, this.data.article._id)
    this.setData({ videoResumeAt: null })
    // 播放结束，记录完整播放
    if (app.globalData.userInfo) {
      wx.cloud.callFunction({
        name: 'trackUserBehavior',
        data: {
          action: 'video_complete',
          targetType: 'article',
          targetId: this.data.article._id
        }
      }).catch(() => {})
    }
  },

  // 切换播放速度
  toggleVideoSpeed() {
    const speeds = [1.0, 1.25, 1.5, 2.0]
    const currentIndex = speeds.indexOf(this.data.videoSpeed)
    const nextIndex = (currentIndex + 1) % speeds.length
    const nextSpeed = speeds[nextIndex]
    
    this.setData({ videoSpeed: nextSpeed })
    if (this.videoContext) {
      this.videoContext.playbackRate(nextSpeed)
    }
    wx.showToast({
      title: `播放速度 ${nextSpeed}x`,
      icon: 'none',
      duration: 1000
    })
  },

  // 返回
  goBack() {
    if (blockIfSinglePage()) return
    wx.navigateBack({
      fail: () => wx.redirectTo({
        url: '/subpackages/feature/articles/index',
        fail: () => wx.switchTab({ url: '/pages/index/index' })
      })
    })
  }
})

