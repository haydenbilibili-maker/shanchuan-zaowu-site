/**
 * Admin 云函数代理共用逻辑（Cloudflare Pages Function / Vite 中间件）
 * 用腾讯云 API 密钥服务端 Invoke SCF，绕开浏览器匿名 callFunction 的 PERMISSION_DENIED。
 *
 * 环境变量（勿进 SPA / 勿提交 git）：
 *   TCB_SECRET_ID / TCB_SECRET_KEY
 *   ADMIN_OPS_KEY（注入到允许名单内的管理类云函数）
 *   CLOUDBASE_ENV（默认 cloud1-8gnkty5bfff9f0bf）
 *   CLOUDBASE_REGION（默认 ap-shanghai）
 */

export const DEFAULT_ENV_ID = 'cloud1-8gnkty5bfff9f0bf'
export const DEFAULT_REGION = 'ap-shanghai'

/** 仅这些管理类函数走代理；其它请继续用 CDN SDK 或小程序 */
export const ALLOWED_FUNCTIONS = Object.freeze([
  'manageInvoiceRequests',
  'manageHonoraryCurators',
  'manageMemberLevelAdjust',
  'manageStaff',
  'manageProducts',
  'bindPlatformOrder',
  'claimStoreReceipt',
  'managerShipOrder',
  'refundOrder',
  'getShippingRules',
  'manageStoredValue',
  'moderateComment',
  'assistProductCopy',
  'seedCategories',
  'manageGift',
  // 运营内容写库（banners/categories/rewards/framers 等 write:false → 须经此函数）
  'manageStoreContent',
  // 2026-09-16：门店积分规则读写（store_point_rules write:false，ERP 须经此函数；
  // 与小程序超管工作台共用同一 SSOT 与同一写入逻辑，含审批队列）
  'getStorePointRules',
  // 2026-09-16：会员 CRM 积分调整（users write:false；ERP 原先直写 users.points 必失败且无流水。
  // 该函数写 bonusPoints（权威余额）+ point_records + 操作人归属，ERP 改走它）
  'manageMemberCrm',
  // 2026-09-14 对齐：定金 / 直播 / 装裱师佣金 / 生日礼 / 审批
  'manageDeposit',
  'manageLiveSession',
  'manageArtisanCommission',
  'manageBirthdayGift',
  'manageApprovals',
  // 经营驾驶舱 / 投资人观测台：全量订单口径（替代 CDN 500 单采样）
  'getAnalyticsDashboard',
  // 2026-09-14：超管采购管理 / 物业成本 / 门店出货单（须与 admin ADMIN_PROXY_FUNCTIONS 对齐）
  'managePurchaseOrder',
  'managePropertyCost',
  'manageStoreShipment',
  // 2026-09-15：支付补履约（须与 admin ADMIN_PROXY_FUNCTIONS 对齐；注入 ADMIN_OPS_KEY）
  'confirmPayment',
  // 2026-09-16：新会员礼包（member_welcome_gift 规则收紧为 PRIVATE 后 ERP 不可再直写；
  // 与小程序超管工作台共用同一云函数 —— 同一份校验、同一份条款同步、同一份操作人归属）
  'manageWelcomeGift',
  // 2026-12-26：博物日历一分钟影片登记（calendar_films 仅云函数读写；list / save 认 adminOpsKey）
  'manageCalendarFilms',
  // 2026-12-27：1% 捐赠汇总
  'manageDonations',
  // 2026-09-19：工作室结算（价目表维护 + 全局手工费率配置）。写权限仅超管，
  // 由 staffGuard 的 SUPER_ADMIN_ONLY_PERMISSIONS 强制；ERP 经代理注入 adminOpsKey。
  'manageStudioSettlement',
  // 2026-09-16：预约**核销**。bookings 线上 write:false，ERP 直写必然被拒。
  // 只加 verifyBooking 而不加 updateBooking/cancelBooking：只有它接受代理注入的
  // adminOpsKey（`verifyBooking/index.js:244/254`）；那两个只认 wxContext.OPENID 且校验
  // `booking._openid !== openid`，是**顾客本人通道** —— ERP 没有 openid，加进来也没用。
  'verifyBooking',
  // 2026-09-28：B2B 采购单 查单补记 / 退款 / 确认对公到账。仅 admin* action 接受 adminOpsKey（超管），
  // 采购商 create/pay 等 action 只认 wxContext.OPENID，代理调不动。
  'payB2bPurchase',
  // 2026-09-28：敏感集合只读网关（orders 等 read 收紧为非匿名后，ERP 匿名 CDN 读不到 → 经此函数；
  // 超管鉴权 + 集合白名单 + 默认脱敏，见 docs/订单隐私收紧方案_2026-09-28.md）
  'secureDataRead',
  // 2026-09-29：敏感集合写网关（写规则收紧为 false 后 ERP 匿名 CDN 写不进 → 经此函数；
  // 超管鉴权 + 集合 / 动作 / 字段白名单 + 先审计后写）
  'secureDataWrite',
  // 2026-09-29：财务账本 / 设置写入（finance_records、store_ledger、finance_settings 客户端不可写；
  // upload_records / upload_settings 仅超管，按时间戳合并写门店账本 SSOT）
  'syncFinanceData',
  // 2026-09-29：工单回复 / 标记处理 / 归档（support_tickets 客户端 write:false）。入口 staffGuard
  // manager + pushMessage，接受代理注入的 adminOpsKey；与小程序店长页同一通道
  'messageAdmin',
])

const ALLOWED = new Set(ALLOWED_FUNCTIONS)

function enc() {
  return new TextEncoder()
}

function toHex(buf) {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

async function sha256Hex(message) {
  const data = typeof message === 'string' ? enc().encode(message) : message
  return toHex(await crypto.subtle.digest('SHA-256', data))
}

async function hmac(key, message) {
  const keyData = typeof key === 'string' ? enc().encode(key) : key
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    keyData,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  return new Uint8Array(
    await crypto.subtle.sign('HMAC', cryptoKey, enc().encode(message)),
  )
}

/**
 * Tencent Cloud API TC3-HMAC-SHA256（Web Crypto，兼容 CF Workers / Node 18+）
 */
async function tc3Request({
  secretId,
  secretKey,
  service,
  host,
  region,
  action,
  version,
  payload,
}) {
  const timestamp = Math.floor(Date.now() / 1000)
  const date = new Date(timestamp * 1000).toISOString().slice(0, 10)
  const body = typeof payload === 'string' ? payload : JSON.stringify(payload ?? {})
  const hashedRequestPayload = await sha256Hex(body)

  const canonicalHeaders =
    `content-type:application/json; charset=utf-8\nhost:${host}\nx-tc-action:${action.toLowerCase()}\n`
  const signedHeaders = 'content-type;host;x-tc-action'
  const canonicalRequest = [
    'POST',
    '/',
    '',
    canonicalHeaders,
    signedHeaders,
    hashedRequestPayload,
  ].join('\n')

  const credentialScope = `${date}/${service}/tc3_request`
  const stringToSign = [
    'TC3-HMAC-SHA256',
    String(timestamp),
    credentialScope,
    await sha256Hex(canonicalRequest),
  ].join('\n')

  const secretDate = await hmac(`TC3${secretKey}`, date)
  const secretService = await hmac(secretDate, service)
  const secretSigning = await hmac(secretService, 'tc3_request')
  const signature = toHex(await hmac(secretSigning, stringToSign))

  const authorization =
    `TC3-HMAC-SHA256 Credential=${secretId}/${credentialScope}, ` +
    `SignedHeaders=${signedHeaders}, Signature=${signature}`

  const res = await fetch(`https://${host}/`, {
    method: 'POST',
    headers: {
      Authorization: authorization,
      'Content-Type': 'application/json; charset=utf-8',
      Host: host,
      'X-TC-Action': action,
      'X-TC-Timestamp': String(timestamp),
      'X-TC-Version': version,
      'X-TC-Region': region,
    },
    body,
  })

  const json = await res.json().catch(() => ({}))
  if (!res.ok) {
    throw new Error(json?.Response?.Error?.Message || `腾讯云 API HTTP ${res.status}`)
  }
  if (json?.Response?.Error) {
    const err = json.Response.Error
    throw new Error(err.Message || err.Code || '腾讯云 API 错误')
  }
  return json.Response
}

export async function invokeCloudFunction(name, data, env = {}) {
  const secretId = env.TCB_SECRET_ID
  const secretKey = env.TCB_SECRET_KEY
  if (!secretId || !secretKey) {
    throw new Error(
      '未配置 TCB_SECRET_ID / TCB_SECRET_KEY（Cloudflare Pages 环境变量或 admin/.env）',
    )
  }

  const envId = env.CLOUDBASE_ENV || env.TCB_ENV || DEFAULT_ENV_ID
  const region = env.CLOUDBASE_REGION || DEFAULT_REGION

  const response = await tc3Request({
    secretId,
    secretKey,
    service: 'scf',
    host: 'scf.tencentcloudapi.com',
    region,
    action: 'Invoke',
    version: '2018-04-16',
    payload: {
      FunctionName: name,
      Namespace: envId,
      ClientContext: JSON.stringify(data || {}),
      LogType: 'None',
      InvocationType: 'RequestResponse',
    },
  })

  const result = response?.Result || {}
  if (result.InvokeResult && Number(result.InvokeResult) !== 0) {
    throw new Error(result.ErrMsg || `云函数 ${name} 调用失败`)
  }

  const raw = result.RetMsg
  if (raw == null || raw === '') {
    return { success: true }
  }
  if (typeof raw === 'object') return raw
  try {
    return JSON.parse(raw)
  } catch {
    return { success: true, raw }
  }
}

export function proxyStatus(env = {}) {
  const hasSecrets = Boolean(env.TCB_SECRET_ID && env.TCB_SECRET_KEY)
  const hasOpsKey = Boolean(env.ADMIN_OPS_KEY || env.VITE_ADMIN_OPS_KEY)
  return {
    success: true,
    configured: hasSecrets,
    hasOpsKey,
    envId: env.CLOUDBASE_ENV || env.TCB_ENV || DEFAULT_ENV_ID,
    allowed: ALLOWED_FUNCTIONS.slice(),
    msg: hasSecrets
      ? '云函数代理已就绪'
      : '未配置 TCB_SECRET_ID / TCB_SECRET_KEY',
  }
}

/**
 * @param {{ name?: string, data?: object, action?: string }} payload
 * @param {Record<string, string>} env
 */
export async function handleCloudFnAction(payload = {}, env = {}) {
  const name = String(payload.name || '').trim()
  if (!name || payload.action === 'status') {
    return proxyStatus(env)
  }
  if (!ALLOWED.has(name)) {
    return {
      success: false,
      msg: `云函数「${name}」不在 Admin 代理白名单内`,
      allowed: ALLOWED_FUNCTIONS.slice(),
    }
  }

  const data = { ...(payload.data && typeof payload.data === 'object' ? payload.data : {}) }
  const opsKey = env.ADMIN_OPS_KEY || env.VITE_ADMIN_OPS_KEY || ''
  if (opsKey) {
    data.adminOpsKey = opsKey
  } else if (!data.adminOpsKey) {
    return {
      success: false,
      msg: '未配置 ADMIN_OPS_KEY（Cloudflare / admin/.env）；管理类云函数无法鉴权',
    }
  }

  try {
    const result = await invokeCloudFunction(name, data, env)
    return result
  } catch (e) {
    const msg = e.message || String(e)
    // 区分「代理已通但云函数未上传」vs「密钥/网络问题」
    if (/ResourceNotFound|FunctionName|does not exist|不存在|FUNCTION_NOT_FOUND/i.test(msg)) {
      return {
        success: false,
        msg: `云函数「${name}」未部署或不存在于当前环境。请在微信开发者工具上传并部署该云函数（含依赖），并配置 ADMIN_OPS_KEY。原始错误：${msg}`,
      }
    }
    if (/AuthFailure|SecretId|SecretKey|signature/i.test(msg)) {
      return {
        success: false,
        msg: `腾讯云 API 鉴权失败（检查 Cloudflare / admin/.env 的 TCB_SECRET_ID/TCB_SECRET_KEY 与权限）：${msg}`,
      }
    }
    return { success: false, msg }
  }
}
