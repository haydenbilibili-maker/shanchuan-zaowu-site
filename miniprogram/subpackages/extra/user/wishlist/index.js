const app = getApp();
const { ensureOpenId } = require('../../../../utils/cartHelper');
const { cdnPath } = require('../../../../config/cloudEnv');
const { pagedGet } = require('../../../../utils/pagedGet');
const { navigateToProductDetail } = require('../../../../utils/productDetailNav');

/** 记下的日子：「10.12 记下」（读不到不写，不编造） */
function formatSavedDay(raw) {
  if (!raw) return '';
  const d = raw instanceof Date ? raw : new Date(raw);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getMonth() + 1}.${String(d.getDate()).padStart(2, '0')} 记下`;
}

Page({
  data: {
    tab: 'favorite',
    list: [],
    favoriteCount: 0,
    wishlistCount: 0,
    loading: true,
    /** guest = 没取到身份；error = 读取失败；空串 = 正常 */
    failed: '',
    fallbackImg: cdnPath('stores/store_shanhaizaowu.png')
  },

  onLoad(query) {
    // 2026-10-17 重构：内容改回页面滚动（原 scroll-view + 量出来的顶距），原生导航栏已写标题
    const tab = query && query.tab === 'wishlist' ? 'wishlist' : 'favorite';
    this.setData({ tab });
  },

  onShow() {
    this.loadLists();
  },

  switchTab(e) {
    this.pickTab(e.currentTarget.dataset.tab);
  },

  /** 列表上左右滑（utils/swipeTabs.wxs） */
  onSwipeTab(e) {
    this.pickTab(e.delta > 0 ? 'wishlist' : 'favorite');
  },

  pickTab(tab) {
    if (!tab || tab === this.data.tab) return;
    this.setData({ tab });
    this.applyTabList();
  },

  async loadLists() {
    // 从详情页回来静默更新，不闪骨架
    const first = !this._favorites;
    if (first) this.setData({ loading: true, failed: '' });
    const seq = this._loadSeq = (this._loadSeq || 0) + 1;
    try {
      const openid = await ensureOpenId(app);
      if (!openid) {
        this._favorites = this._wishlists = null;
        this.setData({ loading: false, failed: 'guest', list: [], favoriteCount: 0, wishlistCount: 0 });
        return;
      }
      const db = wx.cloud.database();
      const [favRes, wishRes, depositRes] = await Promise.all([
        pagedGet(() => db.collection('collections').where({ _openid: openid, type: 'favorite' }).orderBy('createTime', 'desc'), 200),
        pagedGet(() => db.collection('collections').where({ _openid: openid, type: 'wishlist' }).orderBy('createTime', 'desc'), 200),
        pagedGet(() => db.collection('deposit_intents').where({
          _openid: openid,
          status: db.command.in(['intent', 'pending_pay', 'paid'])
        })).catch(() => [])
      ]);
      if (seq !== this._loadSeq) return;

      const depositSet = {};
      depositRes.forEach((d) => {
        if (d && d.productId) depositSet[d.productId] = true;
      });

      const mapRow = (row) => ({
        _id: row._id,
        productId: row.productId,
        title: row.title || '',
        image: row.image || this.data.fallbackImg,
        price: row.price,
        latinName: row.latinName || '',
        soldOut: !!row.soldOut,
        hasDeposit: !!depositSet[row.productId],
        savedText: formatSavedDay(row.createTime)
      });

      this._favorites = favRes.map(mapRow);
      this._wishlists = wishRes.map(mapRow);
      this.setData({
        favoriteCount: this._favorites.length,
        wishlistCount: this._wishlists.length,
        loading: false,
        failed: ''
      });
      this.applyTabList();
    } catch (e) {
      console.error('load wishlist page failed', e);
      if (seq !== this._loadSeq) return;
      // 已有清单时留着，不用「还没有收藏」顶掉
      if (first) this.setData({ loading: false, failed: 'error', list: [] });
      else wx.showToast({ title: '没能更新，先看上次的', icon: 'none' });
    }
  },

  retryLoad() {
    this.setData({ loading: true });
    this.loadLists();
  },

  applyTabList() {
    const list = this.data.tab === 'wishlist' ? (this._wishlists || []) : (this._favorites || []);
    this.setData({ list });
  },

  onThumbError(e) {
    const idx = e.currentTarget.dataset.index;
    if (idx == null) return;
    this.setData({ [`list[${idx}].image`]: this.data.fallbackImg });
  },

  /** 移除成功：这一行就地收走，不整页重读 */
  dropItem(type, id) {
    this._loadSeq = (this._loadSeq || 0) + 1; // 途中的旧回包作废，免得把它带回来
    const keep = (rows) => (rows || []).filter((x) => x._id !== id);
    if (type === 'wishlist') this._wishlists = keep(this._wishlists);
    else this._favorites = keep(this._favorites);
    this.setData({ favoriteCount: (this._favorites || []).length, wishlistCount: (this._wishlists || []).length });
    this.applyTabList();
  },

  goDetail(e) {
    const id = e.currentTarget.dataset.id;
    if (!id) return;
    const seed = (this.data.list || []).find((x) => x && (x._id === id || x.productId === id || x.targetId === id));
    navigateToProductDetail(id, {
      seed: seed || { _id: id },
      failToast: '无法打开藏品'
    });
  },

  goExplore() {
    wx.switchTab({
      url: '/pages/index/index',
      fail: () => wx.navigateBack({ fail: () => {} })
    });
  },

  async removeItem(e) {
    const id = e.currentTarget.dataset.id;
    const productId = e.currentTarget.dataset.pid;
    if (!id || !productId) return;
    const type = this.data.tab === 'wishlist' ? 'wishlist' : 'favorite';
    try {
      wx.showLoading({ title: '移除中', mask: true });
      const res = await wx.cloud.callFunction({
        name: 'toggleCollection',
        data: {
          targetId: productId,
          type,
          action: 'remove'
        }
      });
      wx.hideLoading();
      const result = (res && res.result) || {};
      if (!result.success) {
        wx.showToast({ title: result.msg || '移除失败', icon: 'none' });
        return;
      }
      wx.showToast({ title: type === 'wishlist' ? '已取消候补' : '已取消收藏', icon: 'none' });
      this.dropItem(type, id);
    } catch (err) {
      wx.hideLoading();
      wx.showToast({ title: '网络异常', icon: 'none' });
    }
  }
});
