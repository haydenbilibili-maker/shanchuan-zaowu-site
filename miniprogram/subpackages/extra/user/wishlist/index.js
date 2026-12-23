const app = getApp();
const { ensureOpenId } = require('../../../../utils/cartHelper');
const { cdnPath } = require('../../../../config/cloudEnv');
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
    loadingMore: false,
    hasMore: false,
    loadError: '',
    depositUnknown: false,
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
    const tab = e.currentTarget.dataset.tab;
    if (!tab || tab === this.data.tab) return;
    this.setData({ tab });
    this.applyTabList();
  },

  async loadLists() {
    const version = this._version = (this._version || 0) + 1;
    const previousOwner = this._owner;
    this._checkingOwner = true;
    this.setData({ loading: true, loadError: '', loadingMore: false });
    let owner;
    try {
      owner = await ensureOpenId(app);
    } catch (e) {
      if (version !== this._version) return;
    }
    if (version !== this._version) return;
    this._checkingOwner = false;
    if (!owner || owner !== previousOwner) {
      this._pages = { favorite: { rows: [] }, wishlist: { rows: [] } };
      this.setData({ favoriteCount: 0, wishlistCount: 0, list: [], depositUnknown: false, hasMore: false });
    }
    this._owner = owner;
    if (!owner) {
      this.setData({ loading: false, loadError: owner === undefined ? '暂时无法确认登录状态' : '登录后查看收藏与候补' });
      return;
    }
    await Promise.all(['favorite', 'wishlist'].map(type => this.readPage(type, true)));
  },

  async readPage(type, reset) {
    const version = this._version;
    const page = this._pages[type];
    if (!reset && (page.busy || !page.more)) return;
    const offset = reset ? 0 : page.offset;
    const size = 20;
    page.busy = true;
    page.error = '';
    page.reset = reset;
    this.applyTabList();
    try {
      const db = wx.cloud.database();
      const res = await db.collection('collections').where({ _openid: this._owner, type })
        .orderBy('createTime', 'desc').orderBy('_id', 'desc').skip(offset).limit(size).get();
      if (version !== this._version) return;
      const rows = res.data || [];
      const ids = [...new Set(rows.map(row => row.productId).filter(Boolean))];
      const deposits = new Set();
      let unknown = false;
      try {
        // 限定为当前页商品；同一商品可能有多笔记录。
        for (let skip = 0; ids.length; skip += size) {
          const r = await db.collection('deposit_intents').where({
            _openid: this._owner, productId: db.command.in(ids),
            status: db.command.in(['intent', 'pending_pay', 'paid', 'deposit_paid', 'awaiting_balance'])
          }).orderBy('_id', 'asc').skip(skip).limit(size).get();
          if (version !== this._version) return;
          r.data.forEach(d => deposits.add(d.productId));
          if (r.data.length < size) break;
        }
      } catch (e) { unknown = true; }
      if (version !== this._version) return;
      const byId = new Map((reset ? [] : page.rows).map(row => [row._id, row]));
      for (const row of rows) {
        byId.set(row._id, {
          _id: row._id, productId: row.productId, title: row.title || '',
          image: row.image || this.data.fallbackImg, price: row.price,
          latinName: row.latinName || '', soldOut: !!row.soldOut,
          hasDeposit: deposits.has(row.productId), savedText: formatSavedDay(row.createTime)
        });
      }
      page.rows = Array.from(byId.values());
      page.offset = offset + rows.length;
      page.more = rows.length === size;
      page.unknown = unknown || (!reset && page.unknown);
      this.setData({ [type + 'Count']: page.rows.length ? String(page.rows.length) + (page.more ? '+' : '') : 0 });
    } catch (e) {
      page.error = page.rows.length ? (reset ? '刷新失败，当前显示上次内容' : '下一页未加载') : '清单暂时无法加载';
    } finally {
      if (version === this._version) {
        page.busy = false;
        this.applyTabList();
      }
    }
  },

  applyTabList() {
    if (!this._owner || this._checkingOwner) return;
    const page = this._pages[this.data.tab];
    this.setData({
      list: page.rows, loading: !!page.busy && !page.rows.length,
      loadingMore: !!page.busy && !!page.rows.length, hasMore: !!page.more,
      loadError: page.error || '', depositUnknown: !!page.unknown
    });
  },

  onReachBottom() {
    if (this._owner && !this._checkingOwner && !this.data.loadError) return this.readPage(this.data.tab, false);
  },

  retryList() {
    if (!this._owner) return this.loadLists();
    return this.readPage(this.data.tab, this._pages[this.data.tab].reset);
  },

  onThumbError(e) {
    const idx = e.currentTarget.dataset.index;
    if (idx == null) return;
    this.setData({ [`list[${idx}].image`]: this.data.fallbackImg });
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
    const owner = this._owner;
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
      if (owner !== this._owner || this._checkingOwner) return;
      const page = this._pages[type];
      page.rows = page.rows.filter(row => row._id !== id);
      this.setData({ [type + 'Count']: page.rows.length ? String(page.rows.length) + (page.more ? '+' : '') : 0 });
      this.loadLists();
    } catch (err) {
      wx.hideLoading();
      wx.showToast({ title: '网络异常', icon: 'none' });
    }
  }
});
