// subpackages/feature/community/index.js
const app = getApp()
const { pagedGet } = require('../../../utils/pagedGet')
const { trackBehavior } = require('../../../utils/trackBehavior')
const { splitWaterfall } = require('../utils/communityWaterfall')
const { mapArticleItem } = require('../utils/communityPublish')
const easterEggHost = require('../../../utils/easterEggHost')
const { getPageNavInsets } = require('../utils/pageNav')
const { pageShareAppMessage, pageShareTimeline } = require('../../../utils/brandShareCard')

Page({
  behaviors: [easterEggHost],
  data: {
    statusBarHeight: 20,
    navPaddingRight: 96,
    showBack: false,
    currentTab: 0,
    tabs: [
      { name: '发现', en: 'FEED', value: 'notes' },
      { name: '影像', en: 'FILMS', value: 'videos' },
      { name: '专题', en: 'EXHIBITION', value: 'exhibitions' }
    ],
    articles: [],
    leftCol: [],
    rightCol: [],
    loadingArticles: false,
    videos: [],
    videoLeftCol: [],
    videoRightCol: [],
    loadingVideos: false,
    exhibitions: [],
    loadingExhibitions: false,
    /** 各标签最近一次是否没取到（下标同 tabs） */
    failed: [false, false, false]
  },

  onLoad(options) {
    const nav = getPageNavInsets({ nativeNav: true })
    this.setData({
      statusBarHeight: nav.statusBarHeight || 20,
      navPaddingRight: nav.navPaddingRight,
      showBack: options.from === 'user' || options.from === 'search' || options.from === 'publish'
    })
    trackBehavior('community_view', 'community', app.globalData.openid || 'guest', { from: options.from || 'direct' })
    this.loadContent()
  },

  onShow() {
    // 超管在「工作台 → 内容 → 种子同步」灌库后（跨分包，不能 require 通知模块），
    // 会挂 app.globalData.communityNeedsRefresh；此前该信号无人设置，
    // 导致灌库后社区列表要手动下拉才更新。
    let globalNeed = false
    try {
      const app = getApp()
      if (app && app.globalData && app.globalData.communityNeedsRefresh) {
        app.globalData.communityNeedsRefresh = false
        globalNeed = true
      }
    } catch (e) { /* ignore */ }
    if (this._needRefresh || globalNeed) {
      this._needRefresh = false
      this.loadTabContent(this.data.currentTab, true)
    }
  },

  onPullDownRefresh() {
    this.loadTabContent(this.data.currentTab, true).finally(() => wx.stopPullDownRefresh())
  },

  goBack() {
    wx.navigateBack({ fail: () => wx.switchTab({ url: '/pages/user/index' }) })
  },

  switchTab(e) {
    this.pickTab(parseInt(e.currentTarget.dataset.index, 10))
  },

  /** 内容区左右滑（utils/swipeTabs.wxs） */
  onSwipeTab(e) {
    this.pickTab(this.data.currentTab + e.delta)
  },

  pickTab(index) {
    const tab = this.data.tabs[index]
    if (!tab || index === this.data.currentTab) return
    trackBehavior('community_tab_switch', 'community', tab.value, { tab: tab.value })
    this.setData({ currentTab: index })
    this.loadTabContent(index)
  },

  retryTab() {
    this.loadTabContent(this.data.currentTab, true)
  },

  /** 已有内容时刷新失败：内容留着，只说一声；没有内容时由页面上的「重新加载」交代 */
  toastStale() {
    const { currentTab, articles, videos, exhibitions } = this.data
    if ([articles, videos, exhibitions][currentTab].length) wx.showToast({ title: '没能更新，先看上次的', icon: 'none' })
  },

  async loadContent() {
    return this.loadTabContent(this.data.currentTab)
  },

  async loadTabContent(tabIndex, force = false) {
    if (tabIndex === 0 && (force || !this.data.articles.length)) {
      await this.loadArticles()
    } else if (tabIndex === 1 && (force || !this.data.videos.length)) {
      await this.loadVideos()
    } else if (tabIndex === 2 && (force || !this.data.exhibitions.length)) {
      await this.loadExhibitions()
    }
  },

  _mapFeedItem(item) {
    const mapped = mapArticleItem(item)
    const name = String(mapped.author || '山海')
    mapped.authorInitial = name.slice(0, 1)
    return mapped
  },

  async loadArticles() {
    this.setData({ loadingArticles: true, 'failed[0]': false })
    try {
      const res = await wx.cloud.callFunction({
        name: 'getArticles',
        data: { action: 'get_list', page: 1, pageSize: 40, sortBy: 'createTime' }
      })

      if (res.result && res.result.success) {
        const notes = (res.result.data || [])
          .filter((item) => !item.videoUrl || !String(item.videoUrl).trim())
          .map((item) => this._mapFeedItem(item))
        const wf = splitWaterfall(notes)
        this.setData({
          articles: notes,
          leftCol: wf.leftCol,
          rightCol: wf.rightCol,
          loadingArticles: false
        })
      } else {
        this.setData({ loadingArticles: false, 'failed[0]': true })
        this.toastStale()
      }
    } catch (e) {
      console.error('加载笔记失败:', e)
      this.setData({ loadingArticles: false, 'failed[0]': true })
      this.toastStale()
    }
  },

  async loadVideos() {
    this.setData({ loadingVideos: true, 'failed[1]': false })
    try {
      const db = wx.cloud.database()
      const _ = db.command
      const rows = await pagedGet(() => db.collection('articles')
        .where({ videoUrl: _.exists(true), status: 'published' })
        .orderBy('_createTime', 'desc'), 40)

      const videos = rows
        .filter((item) => item.videoUrl && String(item.videoUrl).trim())
        .map((item) => this._mapFeedItem(item))
      const wf = splitWaterfall(videos)
      this.setData({
        videos,
        videoLeftCol: wf.leftCol,
        videoRightCol: wf.rightCol,
        loadingVideos: false
      })
    } catch (e) {
      console.error('加载视频失败:', e)
      this.setData({ loadingVideos: false, 'failed[1]': true })
      this.toastStale()
    }
  },

  async loadExhibitions() {
    this.setData({ loadingExhibitions: true, 'failed[2]': false })
    try {
      const db = wx.cloud.database()
      const res = await db.collection('cms_wikis')
        .where({ type: 'exhibition', status: 'published' })
        .orderBy('_createTime', 'desc')
        .limit(20)
        .get()
      this.setData({ exhibitions: res.data || [], loadingExhibitions: false })
    } catch (e) {
      console.error('加载专题失败:', e)
      this.setData({ loadingExhibitions: false, 'failed[2]': true })
      this.toastStale()
    }
  },

  goToArticle(e) {
    const id = e.currentTarget.dataset.id
    if (!id) {
      wx.showToast({ title: '内容不存在', icon: 'none' })
      return
    }
    wx.navigateTo({
      url: `/subpackages/feature/articles/detail/index?id=${id}`,
      fail: () => wx.showToast({ title: '无法打开笔记', icon: 'none' })
    })
  },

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

  goToExhibition(e) {
    const id = e.currentTarget.dataset.id
    if (!id) {
      wx.showToast({ title: '专题不存在', icon: 'none' })
      return
    }
    wx.navigateTo({
      url: `/subpackages/feature/detail/wiki-detail/index?id=${id}`,
      fail: () => wx.showToast({ title: '无法打开专题', icon: 'none' })
    })
  },

  goToSearch() {
    wx.navigateTo({
      url: '/subpackages/feature/search/index',
      fail: () => wx.showToast({ title: '无法打开搜索', icon: 'none' })
    })
  },

  openPublishEntry() {
    wx.vibrateShort({ type: 'light' })
    trackBehavior('community_publish_entry_click', 'community', 'fab')
    wx.showActionSheet({
      itemList: ['发图文笔记', '发视频笔记'],
      success: (res) => {
        const type = res.tapIndex === 1 ? 'video' : 'note'
        trackBehavior('community_publish_type_pick', 'community', type)
        wx.navigateTo({
          url: `/subpackages/feature/community/publish/index?type=${type}`,
          fail: () => wx.showToast({ title: '无法打开发布页', icon: 'none' })
        })
      }
    })
  },
  onShareAppMessage() { return pageShareAppMessage("山海造物 · 社区", "/subpackages/feature/community/index") },
  onShareTimeline() { return pageShareTimeline("山海造物 · 社区") }
})
