// subpackages/feature/articles/index.js
const app = getApp()
const { getWindowInfo } = require('../../../utils/systemInfo')
const { cdnPath } = require('../../../config/cloudEnv')
const { pageShareAppMessage, pageShareTimeline } = require('../../../utils/brandShareCard')

const FALLBACK_COVER = cdnPath('stores/store_shanhaizaowu.png')

const CATEGORY_LABELS = {
  knowledge: '标本知识',
  art: '艺术鉴赏',
  craft: '制作工艺',
  story: '标本故事'
}

Page({
  data: {
    statusBarHeight: 20,
    categories: [],
    currentCategory: 'all',
    keyword: '',
    articles: [],
    loading: true,
    loadError: false,
    hasMore: true,
    page: 1,
    pageSize: 10,
    sortBy: 'createTime', // createTime, views, likes
    showSearch: false,
    fallbackCover: FALLBACK_COVER
  },

  onLoad() {
    const win = getWindowInfo()
    this.setData({ statusBarHeight: win.statusBarHeight || 20 })
    this.loadCategories()
    this.loadArticles({ reset: true })
  },

  goBack() {
    wx.navigateBack({
      fail: () => wx.navigateTo({
        url: '/subpackages/feature/community/index',
        fail: () => wx.switchTab({ url: '/pages/index/index' })
      })
    })
  },

  _mapArticle(item) {
    const images = Array.isArray(item.images) ? item.images : []
    return {
      ...item,
      categoryLabel: CATEGORY_LABELS[item.category] || '标本知识',
      coverImage: item.coverImage || images[0] || FALLBACK_COVER,
      stats: item.stats || { views: 0, likes: 0, comments: 0 }
    }
  },

  onPullDownRefresh() {
    // 旧内容留着，新的到了再换
    this.loadArticles({ reset: true }).then(() => {
      wx.stopPullDownRefresh()
    })
  },

  onReachBottom() {
    if (this.data.hasMore && !this.data.loading && !this.data.loadError) {
      this.loadMore()
    }
  },

  // 加载分类
  async loadCategories() {
    try {
      const res = await wx.cloud.callFunction({
        name: 'getArticles',
        data: { action: 'get_categories' }
      })
      if (res.result && res.result.success) {
        this.setData({ categories: res.result.data || [] })
      }
    } catch (e) {
      console.error('加载分类失败:', e)
    }
  },

  /**
   * 加载文章列表。reset = 从第一页重取。
   * 只认最后一次发起的请求：连点分类时，慢回来的旧分类不再盖住当前分类。
   */
  async loadArticles({ reset = false } = {}) {
    const seq = this._seq = (this._seq || 0) + 1
    const page = reset ? 1 : this.data.page + 1
    this.setData({ loading: true, loadError: false })
    try {
      const res = await wx.cloud.callFunction({
        name: 'getArticles',
        data: {
          action: 'get_list',
          category: this.data.currentCategory === 'all' ? '' : this.data.currentCategory,
          keyword: this._keyword || '',
          page,
          pageSize: this.data.pageSize,
          sortBy: this.data.sortBy
        }
      })
      if (seq !== this._seq) return
      if (!res.result || !res.result.success) throw new Error((res.result && res.result.msg) || '加载失败')

      const rows = (res.result.data || []).map((item) => this._mapArticle(item))
      const articles = page === 1 ? rows : this.data.articles.concat(rows)
      const total = (res.result.pagination && res.result.pagination.total) || articles.length
      // 页码只在取到之后才前进，失败重试不会跳过一页
      this.setData({ articles, page, hasMore: rows.length > 0 && articles.length < total, loading: false })
    } catch (e) {
      if (seq !== this._seq) return
      console.error('加载文章失败:', e)
      this._retryReset = reset
      this.setData({ loading: false, loadError: true })
    }
  },

  // 加载更多
  loadMore() {
    this.loadArticles()
  },

  retryLoad() {
    this.loadArticles({ reset: this._retryReset || !this.data.articles.length })
  },

  /** 换了条件：清掉旧列表从头取 */
  reload(patch) {
    this.setData({ ...patch, articles: [], hasMore: true })
    this.loadArticles({ reset: true })
  },

  // 切换分类
  switchCategory(e) {
    const category = e.currentTarget.dataset.category || 'all'
    if (category === this.data.currentCategory) return
    this.reload({ currentCategory: category })
  },

  // 搜索
  onSearchInput(e) {
    this.setData({ keyword: e.detail.value })
    // 删空即回到全部，不用再点一次搜索
    if (!e.detail.value && this._keyword) this.onSearch()
  },

  onSearch() {
    // 翻页用的是「已提交」的词；框里打了一半的字不参与
    this._keyword = String(this.data.keyword || '').trim()
    this.reload({})
  },

  // 切换排序
  switchSort(e) {
    const sortBy = e.currentTarget.dataset.sort || 'createTime'
    if (sortBy === this.data.sortBy) return
    this.reload({ sortBy })
  },

  // 跳转详情
  goToDetail(e) {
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

  // 跳转到视频列表
  goToVideos() {
    wx.navigateTo({
      url: '/subpackages/content/videos/index',
      fail: () => wx.showToast({ title: '无法打开影像', icon: 'none' })
    })
  },

  onCoverError(e) {
    const idx = e.currentTarget.dataset.index
    if (idx == null) return
    this.setData({ [`articles[${idx}].coverImage`]: FALLBACK_COVER })
  },

  // 切换搜索框显示
  toggleSearch() {
    this.setData({ showSearch: !this.data.showSearch })
  },

  onShareAppMessage() { return pageShareAppMessage('山海造物 · 知识文章', '/subpackages/feature/articles/index') },
  onShareTimeline() { return pageShareTimeline('山海造物 · 知识文章') }
})

