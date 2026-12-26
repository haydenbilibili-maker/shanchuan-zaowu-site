/**
 * 报错说人话（2026-12-26）
 *
 * 云函数崩溃时平台给的是「cloud.callFunction:fail -504002 functions execute fail…」，以前原样弹给了顾客和店员。
 * 这里只认一件事：文字是我们自己写的中文，就照用；是平台原文，就换成给定的中文说法，原文进日志。
 */
const CJK = /[\u4e00-\u9fa5]/
/** 平台原文的特征：有的后面还跟一句中文「更多错误信息请访问」，不能只看有没有中文 */
const RAW = /callFunction:fail|errCode\s*[:：]|requestID|request:fail|:fail\b|(^|[^\d])-50[1-9]\d{3}(?!\d)|\b(Type|Reference|Range|Syntax)?Error:|Cannot (read|find)|is not (defined|a function)/i
const TIMEOUT = /504003|time\s?-?out|超时/i
const OFFLINE = /request:fail|ERR_(CONNECTION|INTERNET|NETWORK|NAME)|network/i

function rawOf(e) {
  if (e == null) return ''
  if (typeof e === 'string') return e
  return String(e.errMsg || e.message || e.msg || '')
}

function isRawText(text) {
  const s = String(text || '')
  return !!s && (!CJK.test(s) || RAW.test(s))
}

/** 给顾客：看得懂的一句话 */
function plainError(e, fallback) {
  // 自己抛的中文错误优先（可能只在 message 里）
  const own = e && typeof e === 'object' ? [e.msg, e.message].find((t) => t && !isRawText(t)) : ''
  if (own) return String(own)
  const raw = rawOf(e)
  if (raw && !isRawText(raw)) return raw
  if (raw) console.warn('[plainError]', raw)
  if (TIMEOUT.test(raw)) return '网络有点慢，请稍后再试'
  if (OFFLINE.test(raw)) return '网络没连上，请检查后再试'
  return fallback || '没有成功，请稍后再试'
}

/** 给店员：同上，多带一个错误编号，方便截图报修 */
function staffError(e, fallback) {
  const text = plainError(e, fallback)
  const raw = rawOf(e)
  if (raw && !isRawText(raw)) return text
  const code = (/-\d{5,6}/.exec(raw) || [])[0] || (e && /^-?\d{4,6}$/.test(String(e.errCode || '')) ? String(e.errCode) : '')
  return code ? `${text}（${code}）` : text
}

/**
 * 云函数正常返回、但 msg 是平台原文的情况（很多函数 catch 里直接回 e.message）：
 * 在入口统一换掉，页面照旧弹 msg 即可。原文留在 rawMsg。只动 success:false 的结果。
 */
function installPlainCloudMsg() {
  const cloud = typeof wx !== 'undefined' && wx.cloud
  if (!cloud || typeof cloud.callFunction !== 'function' || cloud.callFunction.__plainMsg) return false
  const origin = cloud.callFunction
  const wrapped = function (options) {
    const fix = (res) => {
      const r = res && res.result
      if (r && typeof r === 'object' && r.success === false && typeof r.msg === 'string' && isRawText(r.msg)) {
        r.rawMsg = r.msg
        r.msg = plainError(r.msg)
      }
      return res
    }
    const opt = options && typeof options.success === 'function'
      ? Object.assign({}, options, { success: (res) => options.success(fix(res)) })
      : options
    const p = origin.call(cloud, opt)
    return p && typeof p.then === 'function' ? p.then(fix) : p
  }
  wrapped.__plainMsg = true
  try { cloud.callFunction = wrapped } catch (e) { return false }
  return cloud.callFunction === wrapped
}

module.exports = { isRawText, plainError, staffError, installPlainCloudMsg }
