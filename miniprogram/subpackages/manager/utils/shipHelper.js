/**
 * 快递单号：扫码解析、输入规范化、按单号认快递公司（ERP 同款：admin/src/utils/shipCarrier.js）
 */
function parseTrackingFromScan(raw) {
  if (!raw) return ''
  let s = String(raw).trim()

  const queryMatch = s.match(/[?&](?:billNo|mailNo|trackingNumber|waybillNo|waybill|code)=([^&]+)/i)
  if (queryMatch) {
    try {
      s = decodeURIComponent(queryMatch[1])
    } catch (e) {
      s = queryMatch[1]
    }
  }

  const cleaned = s.replace(/\s/g, '')
  const segments = cleaned.match(/[A-Z0-9]{8,24}/gi)
  if (segments && segments.length) {
    return segments.sort((a, b) => b.length - a.length)[0].toUpperCase()
  }

  return cleaned.replace(/[^A-Za-z0-9]/g, '').toUpperCase()
}

function normalizeTrackingInput(val) {
  const s = String(val || '').trim().replace(/\s/g, '')
  // 京东面单上扫出来的是包裹号「运单号-第几件-共几件-」，查件与同步只认前面的运单号
  const jd = s.match(/^(JD[A-Z0-9]{8,})(?:-\d+)*-?$/i)
  return jd ? jd[1].toUpperCase() : s
}

/** 只认前缀明确的两家；纯数字单号多家都在用，不猜 */
function carrierOfTracking(val) {
  const s = normalizeTrackingInput(val).toUpperCase()
  if (/^JD[A-Z0-9]{8,}$/.test(s)) return '京东快递'
  if (/^SF\d{10,}$/.test(s)) return '顺丰速运'
  return ''
}

/** 发货弹窗填单号：前缀认得出就顺带选中快递公司；认出的那家没变时不再改，店长手选的不会被盖掉 */
function trackingPatch(value, tempShip) {
  const patch = { 'tempShip.trackingNumber': value }
  const known = carrierOfTracking(value)
  if (known && known !== carrierOfTracking(tempShip.trackingNumber)) patch['tempShip.carrier'] = known
  return patch
}

module.exports = {
  parseTrackingFromScan,
  normalizeTrackingInput,
  carrierOfTracking,
  trackingPatch
}
