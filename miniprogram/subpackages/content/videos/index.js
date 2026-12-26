// subpackages/feature/videos/index.js
const app = getApp()
const db = wx.cloud.database()
const _ = db.command
const { getWindowInfo } = require('../../../utils/systemInfo')
const { cdnPath } = require('../../../config/cloudEnv')
const { pageShareAppMessage, pageShareTimeline } = require('../../../utils/brandShareCard')

const FALLBACK_COVER = cdnPath('stores/store_shanhaizaowu.png')

// 续播进度（2026-10-18）：与 feature/articles/detail/videoResume.js 同一个本机 KEY 与结构；跨分包不能 require，只读不写
const RESUME_KEY = 'video_resume_v1'
function readResume() {
  try {
    const raw = wx.getStorageSync(RESUME_KEY)
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
  } catch (e) {
    return {}
  }
}
function withResume(list, map) {
  return list.map((item) => {
    const hit = map[item._id]
    const pct = hit && hit.d > 0 ? Math.min(100, Math.round((hit.t / hit.d) * 100)) : 0
    const t = Math.floor((hit && hit.t) || 0)
    return { ...item, resumePct: pct, resumeLabel: t >= 5 ? `看到 ${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}` : '' }
  })
}

/** 一次至少凑够几条再停：双列三行，保证能滑动、能触底 */
const ENOUGH = 6

const TYPE_LABELS = {
  all: '全部',
  craft: '制作过程',
  display: '标本展示',
  course: '课程录播',
  knowledge: '知识科普'
}

Page({
  data: {
    statusBarHeight: 20,
    videos: [],
    categories: [
      { name: '全部', value: 'all' },
      { name: '制作过程', value: 'craft' },
      { name: '标本展示', value: 'display' },
      { name: '课程录播', value: 'course' },
      { name: '知识科普', value: 'knowledge' }
    ],
    activeCategory: 'all',
    loading: false,
    loadError: false,
    fallbackCover: FALLBACK_COVER,
    page: 1,
    pageSize: 10,
    noMore: false
  },

  onLoad() {
    const win = getWindowInfo()
    this.setData({ statusBarHeight: win.statusBarHeight || 20 })
    this.loadVideos(true)
  },

  onShow() {
    // 从播放页回来：刷新「看到哪」
    // 只按路径改进度字段，不把整列（含正文 content）重新 setData（2026-10-19 核查）
    const list = this.data.videos || []
    if (!list.length) return
    const fresh = withResume(list, readResume())
    const patch = {}
    fresh.forEach((v, i) => {
      if (v.resumePct !== list[i].resumePct) patch[`videos[${i}].resumePct`] = v.resumePct
      if (v.resumeLabel !== list[i].resumeLabel) patch[`videos[${i}].resumeLabel`] = v.resumeLabel
    })
    if (Object.keys(patch).length) this.setData(patch)
  },

  onReachBottom() {
    if (!this.data.loading && !this.data.noMore && !this.data.loadError) {
      this.loadVideos(false)
    }
  },

  onPullDownRefresh() {
    this.loadVideos(true).then(() => {
      wx.stopPullDownRefresh()
    })
  },

  /**
   * 加载视频列表。refresh = 从第一页重取。
   * 类型是按标题 / 标签在本机判的，一页里可能一条都不是所选类型 —— 接着往后翻，凑够一屏或到底为止；
   * 只认最后一次发起的请求，加载途中换分类不会留下空白页。
   */
  async loadVideos(refresh = false) {
    if (!refresh && this.data.loading) return
    const seq = this._seq = (this._seq || 0) + 1
    this.setData({ loading: true, loadError: false })

    try {
      const { activeCategory, pageSize } = this.data
      let page = refresh ? 1 : this.data.page
      let noMore = false
      const picked = []
      while (!noMore && picked.length < ENOUGH) {
        const res = await db.collection('articles')
          .where({ videoUrl: _.exists(true), status: 'published' })
          .orderBy('_createTime', 'desc')
          .skip((page - 1) * pageSize)
          .limit(pageSize)
          .get()
        if (seq !== this._seq) return
        const rows = ((res && res.data) || []).map((item) => this._mapVideo(item))
        picked.push(...rows.filter((item) => activeCategory === 'all' || item.videoType === activeCategory))
        page += 1
        noMore = rows.length < pageSize
      }

      const videos = withResume(picked, readResume())
      this.setData({ videos: refresh ? videos : this.data.videos.concat(videos), page, noMore, loading: false })
    } catch (e) {
      if (seq !== this._seq) return
      console.error('加载视频失败:', e)
      this._retryRefresh = refresh
      this.setData({ loading: false, loadError: true })
    }
  },

  _mapVideo(item) {
    const videoType = this.getVideoType(item)
    const images = Array.isArray(item.images) ? item.images : []
    return {
      ...item,
      coverImage: item.coverImage || images[0] || FALLBACK_COVER,
      stats: item.stats || { views: 0, likes: 0 },
      videoType,
      typeLabel: TYPE_LABELS[videoType] || '标本展示',
      duration: item.duration || '00:00',
      playCount: item.playCount || (item.stats && item.stats.views) || 0
    }
  },

  // 判断视频类型
  getVideoType(item) {
    const tags = (Array.isArray(item.tags) ? item.tags : []).join(',').toLowerCase()
    const category = (item.category || '').toLowerCase()
    const title = (item.title || '').toLowerCase()
    
    if (tags.includes('制作') || tags.includes('工艺') || title.includes('制作')) {
      return 'craft'
    }
    if (tags.includes('展示') || tags.includes('标本') || title.includes('展示')) {
      return 'display'
    }
    if (tags.includes('课程') || tags.includes('教学') || title.includes('课程')) {
      return 'course'
    }
    if (category === 'knowledge' || tags.includes('知识') || tags.includes('科普')) {
      return 'knowledge'
    }
    return 'display' // 默认
  },

  // 切换分类
  switchCategory(e) {
    const category = e.currentTarget.dataset.category
    if (category === this.data.activeCategory) return
    
    this.setData({ activeCategory: category, videos: [], noMore: false })
    this.loadVideos(true)
  },

  // 跳转视频详情（使用文章详情页）
  goToVideo(e) {
    const id = e.currentTarget.dataset.id
    if (!id) {
      wx.showToast({ title: '内容不存在', icon: 'none' })
      return
    }
    wx.navigateTo({
      url: `/subpackages/feature/articles/detail/index?id=${id}`,
      fail: () => wx.showToast({ title: '无法打开视频', icon: 'none' })
    })
  },

  onCoverError(e) {
    const idx = e.currentTarget.dataset.index
    if (idx == null) return
    this.setData({ [`videos[${idx}].coverImage`]: FALLBACK_COVER })
  },

  retryLoad() {
    this.loadVideos(this._retryRefresh || !this.data.videos.length)
  },

  onShareAppMessage() { return pageShareAppMessage('山海造物 · 影像', '/subpackages/content/videos/index') },
  onShareTimeline() { return pageShareTimeline('山海造物 · 影像') },

  // 返回
  goBack() {
    wx.navigateBack({
      fail: () => wx.redirectTo({
        url: '/subpackages/feature/articles/index',
        fail: () => wx.switchTab({ url: '/pages/index/index' })
      })
    })
  }
})





