/**
 * 旧地址跳转（2026-11-30 全局扫描审计 E：供应商工作台整体迁到 subpackages/b2bdesk/supplier，给 extra 分包腾余量）：
 * 已发出的工作信息、收藏的入口与旧版本仍指向这里，原样带参数转到新地址，避免旧链接失效。
 */
Page({
  onLoad(options) {
    const q = Object.keys(options || {}).map((k) => `${k}=${encodeURIComponent(options[k])}`).join('&')
    wx.redirectTo({ url: `/subpackages/b2bdesk/supplier/buyer-orders/index${q ? '?' + q : ''}` })
  }
})
