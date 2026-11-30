/**
 * AI 鉴定 · 每人每日调用上限（2026-11-30 全局扫描审计 C）
 *
 * 为什么：博物君早有每日额度（askMuseumGuide，默认 30 次），鉴定却只有「同图哈希去重」——
 * 一个账号换图连续调用，每次都会真实调用视觉 + 文本两个模型，费用没有上限。
 *
 * 口径：
 *   · 只数「真正调用了模型」的鉴定：ai_identify_logs 里当天（北京时间）status 为 success / failed 的记录；
 *     同图复用（status = reused）与 mock 不计 —— 前端文案「同一张照片重复识别不计次数」与此一致。
 *   · 上限 = 环境变量 IDENTIFY_DAILY_LIMIT（5–200 之间生效），否则默认 20。
 *   · **失败放行**：计数查询出错时不拦截（宁可多花一次，不让顾客因统计故障用不了鉴定）。
 *   · 没有 openid（理论上不会出现）时不计数、不拦截。
 */
const LOG_COLLECTION = 'ai_identify_logs'
const DEFAULT_DAILY_LIMIT = 20

function identifyDailyLimit(envValue) {
  const n = parseInt(envValue, 10)
  return Number.isFinite(n) && n >= 5 && n <= 200 ? n : DEFAULT_DAILY_LIMIT
}

function beijingDay(ts) {
  return new Date(ts + 8 * 3600 * 1000).toISOString().slice(0, 10)
}

function quotaExceededResult(cap) {
  return {
    success: false,
    code: 'DAILY_LIMIT',
    msg: `今日鉴定次数已用完（每日 ${cap} 次），明天再来；同一张照片重复识别不计次数`
  }
}

/**
 * @returns {Promise<{ ok: boolean, used: number, cap: number }>}
 */
async function checkIdentifyQuota(db, _, openid, now = Date.now(), envValue = process.env.IDENTIFY_DAILY_LIMIT) {
  const cap = identifyDailyLimit(envValue)
  if (!openid) return { ok: true, used: 0, cap }
  try {
    const res = await db
      .collection(LOG_COLLECTION)
      .where({ openid, day: beijingDay(now), status: _.in(['success', 'failed']) })
      .count()
    const used = (res && res.total) || 0
    return { ok: used < cap, used, cap }
  } catch (e) {
    console.warn('[identifyQuota] 计数失败，放行', e && e.message)
    return { ok: true, used: 0, cap }
  }
}

module.exports = {
  DEFAULT_DAILY_LIMIT,
  identifyDailyLimit,
  beijingDay,
  quotaExceededResult,
  checkIdentifyQuota
}
