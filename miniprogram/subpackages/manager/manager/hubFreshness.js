/**
 * 看板与功能页的「读到没有、要不要重读」（2026-12-27 从 managerPageConfig 拆出，展开进页面配置）。
 * 方法里的 this 是页面实例。
 */
module.exports = {
  /** 记下某个待办计数读到没有（key = 数据源字段名），并保住上次读到的数，不拿 0 冒充 */
  markHubSource(key, ok) {
    if (ok) {
      this._hubEverOk = this._hubEverOk || {};
      this._hubEverOk[key] = true;
    }
    const next = ok ? 'ok' : 'fail';
    if ((this.data.hubBadgeState || {})[key] !== next) this.setData({ [`hubBadgeState.${key}`]: next });
  },

  /** 待处理条「没读到 · 重试」 */
  retryHubTodo() {
    wx.vibrateShort({ type: 'light' });
    this._hubBadgeLastAt = 0;
    this.prefetchHubTodoBadges({ force: true });
  },

  /** 营收 / 趋势「重试」 */
  retryHubStats() {
    wx.vibrateShort({ type: 'light' });
    this.refreshData({ force: true });
  },

  /**
   * 看板刷新：待办角标每次都取；营收、趋势是重查询，30 秒内回到看板不重复拉
   * （从订单 / 账本回来、下拉、点重试时强制）。功能页不走这里，见 refreshModuleOnShow。
   */
  async refreshData(options = {}) {
    if (this._moduleTab) return this.refreshSubData(this._moduleTab);
    const now = Date.now();
    const statsFresh = !(options && options.force) && this._hubStatsAt && now - this._hubStatsAt < 30000;
    const jobs = [this.prefetchHubTodoBadges({ force: true })];
    if (!statsFresh && this.data.menu && this.data.menu.dashboardKpi) {
      this._hubStatsAt = now;
      jobs.push(this.loadTrendData(), this.loadStats(this.loadOfflineStats()));
    }
    if (this.data.menu && this.data.menu.products) jobs.push(this.loadDashboardStock());
    wx.showNavigationBarLoading();
    try {
      await Promise.all(jobs);
    } catch (err) {
      console.error(err);
    } finally {
      wx.hideNavigationBarLoading();
      this.scheduleChartLayout();
    }
  },

  /** 功能页回到前台：只补会被别处改动的那几份数据，3 秒内不重复（选图、预览返回也会触发 onShow） */
  refreshModuleOnShow() {
    const now = Date.now();
    if (this._moduleShownAt && now - this._moduleShownAt < 3000) return Promise.resolve();
    this._moduleShownAt = now;
    const loaders = {
      2: ['loadOrders', 'loadShippedOrders', 'loadCompletedOrders', 'loadRefunds', 'loadOpsOrderCounts'],
      3: ['loadBookings'],
      4: ['loadBanners', 'loadBookingConfig'],
      5: ['loadFramers'],
      11: ['loadSupportTickets'],
      14: ['loadFramerRecruitApps']
    }[this._moduleTab] || [];
    return Promise.all(loaders.map((name) => this[name]())).catch((e) => console.warn('refreshModuleOnShow', e));
  }
};
