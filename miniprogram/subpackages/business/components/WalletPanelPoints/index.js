const {
  RULE_TEXT_FALLBACK,
  STORE_RULE_FALLBACK,
  buildEarnRuleText,
  EXCHANGE_RULE_TEXT,
  STORE_POINTS_NOTICE,
  POINT_TYPE_TEXT,
  EXCHANGE_CONFIRM_HINT
} = require('../../utils/storePoints');
const { pagedGet } = require('../../../../utils/pagedGet')
const { ensureOpenId } = require('../../../../utils/orderScope');
const { fetchUserSession } = require('../../../../utils/userSession');
const { drawMemberQr } = require('../../utils/qrCanvas');
const { buildPointsTimeline, pointsCapText } = require('./points-ledger');
const { openAppModal } = require('../../../../utils/appModal')
const app = getApp();
const db = wx.cloud.database();

/** 积分明细分页大小（与储值账单一致：一屏多一点，翻页不卡） */
const RECORDS_PAGE_SIZE = 20;

function parsePoints(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.floor(n));
}

function newRequestId() {
  return `ex_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * 积分面板（原 subpackages/business/points 页，2026-09-17 并入钱包枢纽）
 *
 * 搬迁原则：**页面交互一字不改**。下面 _pageCfg 就是原来的 Page 配置原文，
 * 只做了一层「Page → Component」的机械包装：
 *   · 非 data 的键（含 onShow / onPullRefresh）原样搬进 methods → WXML 里
 *     bindtap="onXxx" 的解析行为与页面完全一致
 *   · 首次进入由本组件 lifetimes.ready 触发（等价于原页面首次 onShow）
 *   · 之后每次「页面重新显示」由宿主页 onShow 转发，宿主跳过首屏那一次
 *     —— 两条路各管一段，任何时序下 onShow 都只跑一遍（onShow = refreshAll，跑两遍会重复取数）
 *   · onPullDownRefresh / onReachBottom 保留为普通方法，由宿主页转发
 */
const _pageCfg = {
  data: {
    curTab: 0,
    points: 0,
    pointsText: '—',
    pointsReady: false,
    pointsError: false,
    levelName: '加载中',
    rewards: [],
    myRewards: [],
    loading: true,
    loadError: false,
    myRewardsError: false,
    showQrModal: false,
    currentCode: '',
    currentTitle: '',

    // 积分明细
    records: [],
    /** 时间轴（月带 + 日组 + 组内行）——由 points-ledger 纯函数派生 */
    recordsTimeline: [],
    recordsLoading: false,
    recordsLoadingMore: false,
    recordsError: false,
    recordsHasMore: false,
    recordsTotal: 0,
    recordsPage: 1,
    /** '' = 全部 / 'earn' = 获得 / 'spend' = 消耗（服务端过滤，计数才准） */
    recordsFilter: '',
    recordsCap: '',
    recordsEarn: 0,
    recordsSpend: 0,
    storeRuleText: RULE_TEXT_FALLBACK,
    storeNotice: STORE_POINTS_NOTICE,
    storeSpendTotal: 0,
    storePointsTotal: 0,
    /** 线上消费累计（确认收货赠分口径，与门店消费分列） */
    onlineSpendTotal: 0,
    /** 外部平台订单累计（绑定兑积分口径，不计入门店消费） */
    platformSpendTotal: 0,
    /** 规则结构化（云端 storeRule；缺省用兜底），用于分别展示线上/门店两条规则 */
    storeRule: STORE_RULE_FALLBACK,
    /** 通用赠分句式：线上与门店同规则，仅前置场景词不同 */
    earnRuleText: buildEarnRuleText(STORE_RULE_FALLBACK),
    /** 线上口径补充：确认收货后到账 */
    onlineEarnRuleText: `${buildEarnRuleText(STORE_RULE_FALLBACK)}，确认收货后到账`,
    /** 兑换说明 */
    exchangeRuleText: EXCHANGE_RULE_TEXT,
    /** 资产卡翻转态：正面=积分余额，背面=积分规则 */
    cardFlipped: false,

    exchanging: false,

    // 兑换二次确认
    showExchangeConfirm: false,
    exchangeTarget: null,
    exchangeConfirmHint: EXCHANGE_CONFIRM_HINT,

    // 兑券成功打印动效
    showCouponPrint: false,
    printCoupon: {
      title: '',
      value: 0,
      minSpend: 0,
      expireDate: '',
      channel: 'all'
    }
  },

  onShow() {
    this.refreshAll();
  },

  onPullDownRefresh() {
    this.refreshAll().finally(() => wx.stopPullDownRefresh());
  },

  switchTab(e) {
    const idx = parseInt(e.currentTarget.dataset.idx, 10);
    this.setData({ curTab: idx });
    if (idx === 1 && this.data.myRewards.length === 0) this.loadMyRewards();
    if (idx === 2 && this.data.records.length === 0) this.loadRecords();
  },

  /** 顶部资产卡：轻触翻转（正面积分余额 → 背面积分规则），与预约票据卡同一交互 */
  toggleCard() {
    wx.vibrateShort({ type: 'light' });
    this.setData({ cardFlipped: !this.data.cardFlipped });
  },

  async refreshAll() {
    // 余额、权益、明细互不依赖，一起取
    this.loadRecords();
    await Promise.all([
      this.loadData(),
      this.loadRewards(),
      this.data.curTab === 1 ? this.loadMyRewards() : null
    ]);
  },

  /**
   * 积分明细与门店累计。getPointRecords 按 userOpenid 归属过滤，
   * 门店赠分的 _openid 是店员，不能靠前端直查 point_records。
   *
   * 2026-09-18（需求 8）：改为**时间轴 + 分页 + 筛选**。
   *   · 时间轴：月带 → 日组（组头给当日净积分）→ 组内逐笔；日期/时分走 points-ledger 纯函数
   *     （`$date` 兼容、分页未完那天不给净额，都有单测钉住）；
   *   · 分页：page/pageSize + hasMore（服务端已有），「加载更多」或触底续拉；
   *   · 筛选：全部 / 获得 / 消耗 —— 走服务端 `type`，否则「共 N 笔」会算错。
   */
  async loadRecords(opts = {}) {
    const append = !!(opts && opts.append);
    const filter = opts && opts.filter != null ? String(opts.filter) : String(this.data.recordsFilter || '');
    if (append && (this.data.recordsLoading || this.data.recordsLoadingMore)) return;
    const seq = (this._recSeq = (this._recSeq || 0) + 1); // 只认最后一次
    if (append && !this.data.recordsHasMore) return;

    const page = append ? (Number(this.data.recordsPage) || 1) + 1 : 1;
    this.setData(append
      ? { recordsLoadingMore: true }
      : { recordsLoading: true, recordsLoadingMore: false, recordsError: false });

    try {
      const res = await wx.cloud.callFunction({
        name: 'getPointRecords',
        data: {
          page,
          pageSize: RECORDS_PAGE_SIZE,
          ...(filter ? { type: filter } : {})
        }
      });
      if (seq !== this._recSeq) return;
      const result = (res && res.result) || {};
      if (!result.success) {
        this.setData(append
          ? { recordsLoadingMore: false }
          : { recordsLoading: false, recordsError: true });
        return;
      }
      const incoming = Array.isArray(result.list) ? result.list : [];
      // 类型文案（获得/消耗/扣回/调整）由 storePoints 统一提供，纯模块只负责排版
      const withType = incoming.map((row) => ({
        ...row,
        typeText: POINT_TYPE_TEXT[row && row.type] || ''
      }));
      const rows = append ? (this.data.records || []).concat(withType) : withType;
      const hasMore = !!result.hasMore;
      const total = Number(result.total) || 0;
      const built = buildPointsTimeline(rows, { hasMore });
      const summary = result.summary || {};
      const storeRule = result.storeRule || STORE_RULE_FALLBACK;
      this.setData({
        recordsLoading: false,
        recordsLoadingMore: false,
        recordsError: false,
        records: rows,
        recordsPage: page,
        recordsHasMore: hasMore,
        recordsTotal: total,
        recordsFilter: filter,
        recordsTimeline: built.timeline,
        recordsEarn: built.earn,
        recordsSpend: built.spend,
        recordsCap: pointsCapText(built.count, hasMore, total),
        storeSpendTotal: summary.storeSpendTotal || 0,
        storePointsTotal: summary.storePointsTotal || 0,
        onlineSpendTotal: summary.onlineSpendTotal || 0,
        platformSpendTotal: summary.platformSpendTotal || 0,
        storeRuleText: result.storeRuleText || RULE_TEXT_FALLBACK,
        storeRule,
        earnRuleText: buildEarnRuleText(storeRule),
        onlineEarnRuleText: `${buildEarnRuleText(storeRule)}，确认收货后到账`
      });
    } catch (e) {
      if (seq !== this._recSeq) return;
      console.warn('loadRecords', e);
      this.setData(append
        ? { recordsLoadingMore: false }
        : { recordsLoading: false, recordsError: true });
    }
  },

  /** 明细筛选：全部 / 获得 / 消耗（服务端过滤后重新拉第一页） */
  setRecordsFilter(e) {
    const next = String((e.currentTarget.dataset && e.currentTarget.dataset.type) || '');
    if (next === this.data.recordsFilter && (this.data.records || []).length) return;
    this.setData({
      recordsFilter: next,
      records: [],
      recordsTimeline: [],
      recordsPage: 1,
      recordsHasMore: false,
      recordsError: false,
      recordsCap: '',
      recordsEarn: 0,
      recordsSpend: 0
    });
    this.loadRecords({ filter: next });
  },

  loadMoreRecords() {
    this.loadRecords({ append: true });
  },

  /** 宿主页把「触底」转发进来；只有停在明细 tab 时才续拉 */
  onReachBottom() {
    if (this.data.curTab === 2) this.loadMoreRecords();
  },

  async loadData() {
    this.setData({
      pointsReady: false,
      pointsError: false,
      pointsText: '—',
      levelName: '加载中'
    });

    try {
      const session = await fetchUserSession(app);
      if (session && session.success && session.stats) {
        this.applyStats(session.stats);
        return;
      }

      const statsRes = await wx.cloud.callFunction({ name: 'getUserStats' });
      const stats = (statsRes && statsRes.result) || {};
      if (!stats.error && (stats.levelName || Number.isFinite(Number(stats.points)))) {
        this.applyStats(stats);
        return;
      }

      this.setData({
        pointsReady: false,
        pointsError: true,
        pointsText: '—',
        levelName: session && session.msg === '未登录' ? '未登录' : '加载失败'
      });
    } catch (e) {
      console.warn('loadData points', e);
      this.setData({
        pointsReady: false,
        pointsError: true,
        pointsText: '—',
        levelName: '加载失败'
      });
    }
  },

  applyStats(stats) {
    const points = parsePoints(stats.points);
    this.setData({
      points,
      pointsText: String(points),
      pointsReady: true,
      pointsError: false,
      levelName: stats.levelName || '原木·见习者'
    });
  },

  retryPoints() {
    this.loadData();
  },

  async loadRewards() {
    try {
      // 不用 where+orderBy 复合查询（缺 isOffShelf+cost 索引会整表失败）。
      // isOffShelf !== true：兼容缺字段的旧文档 / Admin 新建后尚未回填的文档。
      const rows = await pagedGet(() => db.collection('rewards').orderBy('_id', 'asc'), 100);
      const rewards = rows
        .filter((row) => row && row.isOffShelf !== true)
        .sort((a, b) => (Number(a.cost) || 0) - (Number(b.cost) || 0));
      this.setData({ rewards, loading: false, loadError: false });
    } catch (err) {
      console.error(err);
      this.setData({ rewards: [], loading: false, loadError: true });
      wx.showToast({ title: '权益加载失败', icon: 'none' });
    }
  },

  async loadMyRewards() {
    try {
      const openid = await ensureOpenId(app);
      if (!openid) {
        this.setData({ myRewards: [], myRewardsError: true });
        return;
      }

      const rows = await pagedGet(() => db.collection('orders')
        .where({ _openid: openid, source: 'exchange' })
        .orderBy('createTime', 'desc'), 100);
      const list = rows.map(item => ({
        ...item,
        formatTime: new Date(item.createTime).toLocaleDateString()
      }));
      this.setData({ myRewards: list, myRewardsError: false });
    } catch (e) {
      console.error(e);
      this.setData({ myRewards: [], myRewardsError: true });
      wx.showToast({ title: '兑换记录加载失败', icon: 'none' });
    }
  },

  goToWallet() {
    wx.navigateTo({
      url: '/subpackages/business/coupons/index',
      fail: () => wx.showToast({ title: '礼券夹暂不可用', icon: 'none' })
    });
  },

  closeCouponPrint() {
    this.setData({ showCouponPrint: false });
  },

  goWalletFromPrint() {
    this.setData({ showCouponPrint: false });
    this.goToWallet();
  },

  goOrderClaim() {
    wx.navigateTo({
      url: '/subpackages/business/order-claim/index',
      fail: () => wx.showToast({ title: '页面暂不可用', icon: 'none' })
    });
  },

  redeem(e) {
    const { id, cost, type, title, image } = e.currentTarget.dataset;
    if (!id) {
      wx.showToast({ title: '权益信息缺失', icon: 'none' });
      return;
    }
    if (!this.data.pointsReady) {
      wx.showToast({ title: '积分加载中', icon: 'none' });
      return;
    }
    const rewardRow = (this.data.rewards || []).find((row) => row._id === id) || {};
    // 已售罄：此前仅用 CSS class 表现 disabled，点击仍会走到兑换并且弹「积分不足」，
    // 与卡片上显示的 SOLD OUT 自相矛盾
    if (Number(rewardRow.stock) <= 0) {
      wx.showToast({ title: '该权益已兑完', icon: 'none' });
      return;
    }
    if (this.data.points < Number(cost)) {
      wx.showToast({ title: '积分不足', icon: 'none' });
      return;
    }
    // 代金券：二次确认后再走 exchangeCoupon
    if (type === 'coupon') {
      const reward = (this.data.rewards || []).find((row) => row._id === id) || {};
      const expireDays = parseInt(reward.expireDays, 10) > 0 ? parseInt(reward.expireDays, 10) : 30;
      const value = Number(reward.value) || 0;
      const minSpend = Number(reward.minSpend);
      const safeMin = Number.isFinite(minSpend) && minSpend >= 0 ? minSpend : (Number.isFinite(value) ? value : 0);
      this.setData({
        showExchangeConfirm: true,
        exchangeTarget: {
          id,
          title: title || reward.title || '礼券',
          cost: Number(cost) || 0,
          value,
          minSpend: safeMin,
          expireDays,
          usageText: String(reward.description || reward.usageNote || '').trim(),
          clientRequestId: newRequestId()
        }
      });
      return;
    }
    this.doRedeem(id, cost, type, title, image);
  },

  closeExchangeConfirm() {
    this.setData({ showExchangeConfirm: false, exchangeTarget: null });
  },

  confirmExchangeCoupon() {
    const target = this.data.exchangeTarget;
    if (!target || !target.id) return;
    this.setData({ showExchangeConfirm: false });
    this.doExchangeCoupon(target.id, target.title, target.clientRequestId);
  },

  async doExchangeCoupon(rewardId, title, clientRequestId) {
    if (this.data.exchanging) return;
    this.setData({ exchanging: true });
    wx.showLoading({ title: '兑换中…', mask: true });
    try {
      const requestId = String(clientRequestId || '').trim() || newRequestId();
      const res = await wx.cloud.callFunction({
        name: 'exchangeCoupon',
        data: { rewardId, clientRequestId: requestId }
      });
      wx.hideLoading();
      this.setData({ exchanging: false });
      const result = (res && res.result) || {};
      if (!result.success) {
        // 云端明确答复失败（已退回）→ 换新请求号；「处理中」保留原号，避免重复兑换
        const prev = this.data.exchangeTarget;
        if (prev && prev.id === rewardId) {
          this.setData({
            showExchangeConfirm: true,
            exchangeTarget: { ...prev, clientRequestId: /处理中/.test(result.msg || '') ? requestId : newRequestId() }
          });
        }
        openAppModal({
          title: '兑换失败',
          content: result.msg || '请稍后重试',
          showCancel: false,
          confirmColor: '#C4A76C'
        }, this);
        return;
      }
      this.setData({ exchangeTarget: null });
      try {
        const { invalidateAfterCoupon } = require('../../utils/cacheInvalidate');
        invalidateAfterCoupon();
      } catch (err) { /* ignore */ }
      const coupon = result.coupon || {};
      const reward = (this.data.rewards || []).find((row) => row._id === rewardId) || {};
      this.setData({
        showCouponPrint: true,
        printCoupon: {
          title: title || coupon.title || reward.title || '礼券',
          value: Number(coupon.value != null ? coupon.value : reward.value) || 0,
          minSpend: Number(coupon.minSpend != null ? coupon.minSpend : reward.minSpend) || 0,
          expireDate: coupon.expireDate || '',
          channel: coupon.channel || reward.channel || 'all'
        }
      });
      this.refreshAll();
    } catch (e) {
      wx.hideLoading();
      this.setData({ exchanging: false });
      const prev = this.data.exchangeTarget;
      if (prev && prev.id === rewardId) {
        this.setData({
          showExchangeConfirm: true,
          exchangeTarget: {
            ...prev,
            clientRequestId: String(clientRequestId || prev.clientRequestId || '').trim() || newRequestId()
          }
        });
      }
      wx.showToast({ title: '网络错误', icon: 'none' });
    }
  },

  async doRedeem(id, cost, type, title, image, address) {
    // 在途守卫：同类兑换请求未返回前不再受理，避免双击重复扣分/重复发货
    if (this._redeeming) return;
    this._redeeming = true;
    // 幂等键：网络重试复用同一个 key，云端据此去重
    if (!this._redeemRequestId) this._redeemRequestId = newRequestId();
    wx.showLoading({ title: '兑换中…', mask: true });
    wx.cloud.callFunction({
      name: 'redeemReward',
      data: { rewardId: id, cost: cost, type: type, title: title, image: image, address: address, clientRequestId: this._redeemRequestId },
      success: (res) => {
        wx.hideLoading();
        const result = (res && res.result) || {};
        if (result.success) {
          this._redeemRequestId = '';
          wx.showToast({ title: '兑换成功', icon: 'success' });
          this.refreshAll();
          this.setData({ curTab: 1 });
        } else {
          // 云端已明确答复没兑成：换新的请求号，否则下次会被当成重复提交
          this._redeemRequestId = '';
          wx.showToast({ title: result.msg || '兑换失败', icon: 'none' });
        }
      },
      fail: () => { wx.hideLoading(); wx.showToast({ title: '网络错误', icon: 'none' }); },
      complete: () => { this._redeeming = false; }
    });
  },

  showCode(e) {
    const code = e.currentTarget.dataset.id;
    const title = e.currentTarget.dataset.title;
    this.setData({ showQrModal: true, currentCode: code, currentTitle: title }, () => {
      drawMemberQr('#redeemQrCanvas', `REDEEM:${code}`, this, 400, { bg: '#FAF6ED', fg: '#1A1814', margin: 8 }).catch(() => {});
    });
  },
  closeCode() { this.setData({ showQrModal: false }); },
  goToOrder(e) {
    const id = e.currentTarget.dataset.id;
    if (!id) {
      wx.showToast({ title: '订单信息缺失', icon: 'none' });
      return;
    }
    wx.navigateTo({
      url: `/subpackages/business/order-detail/index?id=${id}`,
      fail: () => wx.showToast({ title: '无法打开订单', icon: 'none' })
    });
  },

  noop() {}
}

const _methods = {}
Object.keys(_pageCfg).forEach((k) => { if (k !== 'data') _methods[k] = _pageCfg[k] })

Component({
  options: { addGlobalClass: true },
  data: _pageCfg.data,
  methods: _methods,
  lifetimes: {
    /** 本组件被创建（首次进入、或切 tab 新建实例）时的首次取数 */
    ready() {
      if (typeof _methods.onShow === 'function') _methods.onShow.call(this)
    }
  }
})
