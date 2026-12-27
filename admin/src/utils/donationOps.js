/** 1% 捐赠：金额显示与导出（金额口径在云函数 manageDonations，这里只做展示） */
export function yuan(fen) {
  return ((Number(fen) || 0) / 100).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

/** 昵称是顾客自己填的：以 = + - @ 开头会被表格软件当公式，前面补一个单引号 */
function cell(v) {
  let s = String(v == null ? '' : v)
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`
  return `"${s.replace(/"/g, '""')}"`
}

export function donationCsv(rows) {
  const head = ['顾客', '手机', '计入订单数', '净实付（元）', '应捐 1%（元）']
  const body = rows.map((r) => [cell(r.name), cell(r.phone), r.orderCount, (r.netFen / 100).toFixed(2), (r.pledgeFen / 100).toFixed(2)])
  return `\ufeff${[head].concat(body).map((r) => r.join(',')).join('\r\n')}`
}
