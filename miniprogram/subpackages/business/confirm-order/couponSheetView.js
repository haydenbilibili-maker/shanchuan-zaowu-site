/**
 * 选择礼券弹层的展示行（2026-11-30 产品负责人点名「选择礼券页面交互视觉优化」）。
 * 购物车（主包）与结算页（business 分包）各一份，逐字一致，登记在 scripts/subpackage-mirrors.json。
 *
 * 只做展示排序，不改券数据：每行带 _idx = 原 coupons 下标，点选仍按原下标取券。
 *   - 本单可用的在前，按本单实际可省（_save）从大到小；最省的一张标「最省」
 *   - 本单不可用的（_disabled：未达门槛 / 会员价已触底 / 已免邮）在后，前面一条「本单不可用」分隔
 *   - 列表高度按行估算（有说明行的券更高），满 4 张封顶 capVh
 */
const ROW_RPX = 156
const NOTE_RPX = 40
const NONE_ROW_RPX = 112
const DIVIDER_RPX = 72

function buildCouponSheet(coupons, capVh) {
  const rows = (Array.isArray(coupons) ? coupons : []).map((c, i) => ({
    ...c,
    _idx: i,
    _off: !!(c && c._disabled),
    _best: false
  }))
  const on = rows.filter((r) => !r._off).sort((a, b) => (Number(b._save) || 0) - (Number(a._save) || 0))
  const off = rows.filter((r) => r._off)
  if (on.length && Number(on[0]._save) > 0) on[0]._best = true
  const best = on.length ? Number(on[0]._save) || 0 : 0
  const est = NONE_ROW_RPX +
    rows.reduce((s, r) => s + ROW_RPX + ((Number(r._save) > 0 || r._reason) ? NOTE_RPX : 0), 0) +
    (on.length && off.length ? DIVIDER_RPX : 0)
  let summary = '暂无礼券'
  if (rows.length) {
    summary = on.length
      ? (best > 0 ? `本单可用 ${on.length} 张 · 最多省 ¥${best}` : `本单可用 ${on.length} 张`)
      : '本单暂无可用礼券'
  }
  return {
    couponRows: on.concat(off),
    couponOffStart: on.length,
    couponSummary: summary,
    couponListHeight: rows.length >= 4 ? `${capVh}vh` : `${est}rpx`
  }
}

module.exports = { buildCouponSheet }
