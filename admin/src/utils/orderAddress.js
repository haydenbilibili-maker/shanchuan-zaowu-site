/**
 * 订单收货地址 → 展示文本。
 *
 * 小程序下单写入的是 `address.region: [省, 市, 区]`（见 cloudfunctions/manageAddress），
 * 没有 province / city 字段；只读后两者会把省市区整段漏掉（订单列表、发货导出曾因此缺省市区）。
 * province / city / district 仅作历史订单回落。
 */
export function orderRegionParts(address) {
  if (!address || typeof address !== 'object') return []
  const { region } = address
  const fromRegion = Array.isArray(region)
    ? region
    : typeof region === 'string' ? region.split(/\s+/) : []
  const parts = fromRegion.map((s) => String(s || '').trim()).filter(Boolean)
  if (parts.length) return parts
  return [
    address.province || address.provinceName,
    address.city || address.cityName,
    address.district || address.countyName,
  ].map((s) => String(s || '').trim()).filter(Boolean)
}

/** 省市区（直辖市「北京市 北京市」去掉相邻重复） */
export function formatOrderRegion(address) {
  return orderRegionParts(address).filter((p, i, arr) => p !== arr[i - 1]).join('')
}

/** 省市区 + 详细地址 */
export function formatOrderAddress(address) {
  return `${formatOrderRegion(address)}${String(address?.detail || address?.detailInfo || '').trim()}`
}
