/** 订单发货的快递公司与运单号整理（小程序同款：miniprogram/subpackages/manager/utils/shipHelper.js） */
export const ORDER_CARRIERS = ['顺丰速运', '京东快递', '中通快递', '圆通速递', '申通快递', '韵达快递', 'EMS']

/** 去空格；京东扫出来的包裹号「运单号-第几件-共几件-」只留运单号 */
export function normalizeTracking(val) {
  const s = String(val || '').trim().replace(/\s/g, '')
  const jd = s.match(/^(JD[A-Z0-9]{8,})(?:-\d+)*-?$/i)
  return jd ? jd[1].toUpperCase() : s
}

/** 只认前缀明确的两家；纯数字单号多家都在用，不猜 */
export function carrierOfTracking(val) {
  const s = normalizeTracking(val).toUpperCase()
  if (/^JD[A-Z0-9]{8,}$/.test(s)) return '京东快递'
  if (/^SF\d{10,}$/.test(s)) return '顺丰速运'
  return ''
}
