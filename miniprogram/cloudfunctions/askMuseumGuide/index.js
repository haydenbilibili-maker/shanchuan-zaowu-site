/**
 * 博物君 · 山海造物标本馆的 AI 馆员（2026-11-23）
 * 蓝图：miniprogram/docs/博物君_AI馆员_蓝图_2026-11-23.md
 *
 * 入参 { question, history: [{ role, content }] }
 * 出参 成功 { success: true, answer, followUps, actions, species, basis, unverified, quota: { left, cap } }
 *        basis      这次给模型的馆方资料 [{ type: atlas | calendar | care, id, title }]，空 = 没有馆方资料可依
 *        noSource   true = 没有馆方资料、答案出自通识
 *        unverified 回答里馆方资料没有收录的学名（页面注明「未经本馆核对」）
 *      失败 { success: false, error_type: invalid | risky | quota | ai_service, msg, quota? }
 *
 * 不落对话内容：集合 museum_guide_usage 只记「谁哪天问了几次」。
 * 密钥只读环境变量 DASHSCOPE_API_KEY（与 identifySpecimen 同一个）。
 */
const cloud = require('wx-server-sdk')
const https = require('https')
const { checkText } = require('./contentSecurity')
const { PLACE_KEYS, evidenceText } = require('./knowledge')
const { retrieve, basisOf, CARE } = require('./retrieve')
const { checkLatin } = require('./latinCheck')
const { STAFF_ROLES, ROLE_IDS, systemPromptOf, identityOf, displayOf } = require('./staffPersonas')
const { contextFor, loadSnapshot, pulseOf, asOfText, lastAsOf } = require('./staffContext')
const { findIssues, runPatrol, readPatrolConfig, writePatrolConfig, normalizePatrolSettings, ruleViews } = require('./staffPatrol')
const { assertStaff, resolveSuperAdminOpenids } = require('./staffGuard')
const { MEMO_DOC, normalizeMemoInput, activeMemo, memoBlock } = require('./staffMemo')
const { taskById } = require('./staffTasks')
const { detectFabrication, CORRECTION_PROMPT } = require('./staffGuardrails')
const { buildMessages } = require('./persona')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const _ = db.command

const USAGE_COLLECTION = 'museum_guide_usage'
/** 超管工作台「博物君」的开关与每日额度（museumGuideMonitor 写；2026-11-23） */
const CONFIG_COLLECTION = 'museum_guide_config'
const CONFIG_DOC = 'main'
/** 每次提问一条运营日志：只记状态 / 耗时 / 模型 / 命中物种 / 去处 / 字数，不记问题与回答原文 */
const LOG_COLLECTION = 'museum_guide_logs'
const LOG_TIMEOUT_MS = 1500
const ENTRY_SOURCES = ['user', 'atlas', 'identify', 'share', 'daily', 'quiz', 'notes', 'workshop', 'home', 'direct']
const CLOSED_MSG = '博物君暂时闭馆整理，过些日子再来'
const DASHSCOPE_HOST = 'dashscope.aliyuncs.com'
const TEXT_PATH = '/api/v1/services/aigc/text-generation/generation'
const DEFAULT_MODELS = ['qwen-plus', 'qwen-flash']
const DEFAULT_DAILY_LIMIT = 30
const QUESTION_MAX = 300
const HISTORY_MAX = 6
const HISTORY_ITEM_MAX = 600
/** 问的是这座馆本身（答案来自馆方事实，不算没有资料） */
const BRAND_RE = /山海|博物君|这座馆|馆里|到馆|预约|参观|门店|图鉴|会员|捐|公益|1%|订单|退款|物流|客服/
const SAFE_ANSWER = '这个问题博物君不太方便回答。换个关于自然或标本的问题吧。'

/* ------------------------------ 纯函数（守卫直接调） ------------------------------ */

function modelChain(envValue) {
  const out = []
  String(envValue || '').split(',').map((s) => s.trim()).filter(Boolean).concat(DEFAULT_MODELS)
    .forEach((m) => { if (out.indexOf(m) === -1) out.push(m) })
  return out
}

function dailyLimit(envValue) {
  const n = parseInt(envValue, 10)
  return Number.isFinite(n) && n > 0 ? n : DEFAULT_DAILY_LIMIT
}

/**
 * 生效的开关与额度：超管配置优先（额度 5–200），没配 / 读不到时开启 + 环境变量额度。
 * 读不到配置**不关馆**（与「缺字段默认开启」的开关口径一致）。
 */
function effectiveConfig(doc, envLimit) {
  const d = doc || {}
  const n = parseInt(d.dailyLimit, 10)
  return {
    enabled: d.enabled !== false,
    cap: Number.isFinite(n) && n >= 5 && n <= 200 ? n : dailyLimit(envLimit)
  }
}

/** 入口来源只认白名单（日志用） */
function entryOf(v) {
  const s = String(v || '')
  return ENTRY_SOURCES.indexOf(s) >= 0 ? s : 'direct'
}

/** 一条运营日志：字段白名单，**没有问题与回答原文** */
function buildLog(o) {
  return {
    openid: o.openid,
    day: o.dayText,
    status: o.status,
    model: o.model || '',
    duration_ms: Math.max(0, o.durationMs | 0),
    species: (o.species || []).filter((x) => x && x.no).slice(0, 3).map((x) => ({ no: String(x.no), zh: String(x.zh) })),
    actions: (o.actions || []).slice(0, 2),
    q_len: o.qLen | 0,
    a_len: o.aLen | 0,
    history_len: o.historyLen | 0,
    entry: entryOf(o.entry),
    // 2026-12-05：模型失败时记**错误分类**（timeout/rate/http_5xx/empty…），
    // 只记分类与状态码，不记问题、回答原文或供应商原始报文
    err_kind: String(o.errKind || '').slice(0, 24),
    created_at: o.now
  }
}

/** 北京时间的日期键 YYYYMMDD */
function dayKey(now) {
  const d = new Date((now || Date.now()) + 8 * 3600 * 1000)
  return d.getUTCFullYear() + String(d.getUTCMonth() + 1).padStart(2, '0') + String(d.getUTCDate()).padStart(2, '0')
}

/** 入参清洗：问题 1–300 字；历史只留 user / assistant、最近 6 条、每条截 600 字 */
function sanitizeInput(event) {
  const question = String((event && event.question) || '').replace(/\s+/g, ' ').trim()
  if (!question) return { error: '先写下想问的问题' }
  if (question.length > QUESTION_MAX) return { error: `问题请控制在 ${QUESTION_MAX} 字以内` }
  const raw = Array.isArray(event && event.history) ? event.history : []
  const history = raw
    .filter((h) => h && (h.role === 'user' || h.role === 'assistant') && typeof h.content === 'string' && h.content.trim())
    .slice(-HISTORY_MAX)
    .map((h) => ({ role: h.role, content: h.content.trim().slice(0, HISTORY_ITEM_MAX) }))
  return { question, history }
}

function extractText(res) {
  const out = res && res.output
  if (!out) return ''
  // 2026-11-23 真机：模型偶发把 content 直接给成数字（-1.5642379800000002）——
  // 只认字符串，别把非字符串 String() 成"回答"。
  const msg = out.choices && out.choices[0] && out.choices[0].message
  if (msg) return typeof msg.content === 'string' ? msg.content : ''
  return typeof out.text === 'string' ? out.text : ''
}

/**
 * 回答去 Markdown（2026-11-23）：气泡是纯文本，模型偶尔仍会写 **粗体** / ## 标题 / - 列表 / `代码`，
 * 原样显示会露出符号。粗体、标题号、代码号去掉；列表号换成「· 」；三个以上空行压成一个。
 */
function plainAnswer(text) {
  return String(text || '')
    .replace(/\r\n?/g, '\n')
    .replace(/\*\*([^*\n]+)\*\*/g, '$1')
    .replace(/__([^_\n]+)__/g, '$1')
    .replace(/`([^`\n]+)`/g, '$1')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '· ')
    .replace(/^\s*>\s?/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/**
 * 模型没按 JSON 回、而是在正文后面另起几行写「follow_ups: [...]」「actions: [...]」（2026-11-23 真机截图：
 * 这几行原样露在回答气泡里）。把这类字段行从正文里摘掉，并把里面的条目捞回来。
 * 认：follow_ups / followUps / 追问 / actions / 去处，键名可带引号，冒号全半角都认，数组可跨行。
 */
const FIELD_LINE_RE = /(^|\n)[ \t]*["'“]?(follow_ups|followUps|follow-ups|追问|actions|去处)["'”]?[ \t]*[:：][ \t]*\[([\s\S]*?)\][ \t]*,?[ \t]*(?=\n|$)/gi
function salvageFields(text) {
  const found = { followUps: [], actions: [] }
  const answer = String(text || '').replace(FIELD_LINE_RE, (m, lead, key, body) => {
    const items = (String(body).match(/["“'‘][^"”'’]*["”'’]/g) || []).map((x) => x.slice(1, -1).trim()).filter(Boolean)
    if (/^(actions|去处)$/i.test(key)) found.actions = items
    else found.followUps = items
    return lead
  }).replace(/^[ \t]*["'“]?(answer|回答)["'”]?[ \t]*[:：][ \t]*/i, '')
  return { answer: answer.trim(), followUps: found.followUps, actions: found.actions }
}

/**
 * 回答是否「像一句话」（2026-11-23 真机：问萤火虫为什么发光，气泡里出现 `-1.5642379800000002`）
 * 纯数字 / 纯符号 / 空 → 视为解析失败，走 ai_service 失败分支，不把垃圾当回答。
 */
const PURE_NUM = /^[-+]?\d+(?:\.\d+)?(?:[eE][-+]?\d+)?$/
function usableAnswer(a) {
  const s = String(a || '').trim()
  if (!s) return false
  if (PURE_NUM.test(s)) return false
  return /[\u4e00-\u9fa5A-Za-z]/.test(s)
}

/** 解析模型输出：优先 JSON；不是 JSON 时整段当回答，但先摘掉正文后面的 follow_ups / actions 字段行（见 salvageFields）。去处只认白名单，追问最多 3 个。 */
/**
 * 本地兜底（2026-12-05）：模型失败 / 空回复，但问题里点到了图鉴物种 → 用图鉴里**已经公开**的资料
 * 拼一段确定性回答（不编、不猜），并注明来自图鉴。命中不到物种时仍按失败处理。
 */
function localSpeciesAnswer(species) {
  const r = (species || [])[0]
  if (!r || !r.zh) return ''
  const d = r.atlas || r.cal || {}
  const lines = [
    `${r.zh}${r.latin ? `（${r.latin}）` : ''}${d.origin ? `，见于${d.origin}` : ''}。`,
    d.essay || (d.habit ? `习性：${d.habit}。` : ''),
    '这是馆方资料原文。博物君这会儿没连上，稍后可以再问。'
  ]
  return lines.filter(Boolean).join('\n\n')
}

function parseReply(text) {
  const t = String(text || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '')
  let obj = null
  const s = t.indexOf('{')
  const e = t.lastIndexOf('}')
  if (s >= 0 && e > s) {
    try { obj = JSON.parse(t.slice(s, e + 1)) } catch (err) { obj = null }
  }
  // JSON 里 answer 不是字符串（模型给了个数字）→ 解析失败，不能把 {"answer": -1.56} 当正文
  if (obj && typeof obj.answer !== 'string') return { answer: '', followUps: [], actions: [] }
  const loose = obj ? null : salvageFields(t)
  const answer = plainAnswer(obj ? obj.answer : loose.answer)
  const followUps = (obj && Array.isArray(obj.follow_ups) ? obj.follow_ups : loose ? loose.followUps : [])
    .map((q) => String(q || '').trim()).filter((q) => q && q.length <= 30).slice(0, 3)
  const actions = (obj && Array.isArray(obj.actions) ? obj.actions : loose ? loose.actions : [])
    .map((a) => String(a || '').trim()).filter((a, i, arr) => PLACE_KEYS.indexOf(a) >= 0 && arr.indexOf(a) === i).slice(0, 2)
  return { answer: usableAnswer(answer) ? answer : '', followUps, actions }
}

/* ------------------------------ 外部调用 ------------------------------ */

function httpsPostJson(path, body, headers, timeoutMs) {
  const data = JSON.stringify(body)
  const limit = timeoutMs || 40000
  return new Promise((resolve, reject) => {
    // timeout 选项只管「多久没动静」；再加一个总时限，慢慢吐字也不会拖过云函数的 60 秒
    const hard = setTimeout(() => req.destroy(new Error('timeout')), limit)
    const done = (fn) => (v) => { clearTimeout(hard); fn(v) }
    const ok = done(resolve)
    const fail = done(reject)
    const req = https.request({
      hostname: DASHSCOPE_HOST,
      path,
      method: 'POST',
      timeout: limit,
      headers: Object.assign({ 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) }, headers)
    }, (res) => {
      let raw = ''
      res.on('data', (c) => { raw += c })
      res.on('error', fail)
      res.on('end', () => {
        try {
          const j = JSON.parse(raw)
          if (res.statusCode >= 400) {
            const err = new Error(j.message || raw || `HTTP ${res.statusCode}`)
            err.statusCode = res.statusCode
            return fail(err)
          }
          ok(j)
        } catch (e) { fail(new Error(raw || e.message)) }
      })
    })
    req.on('timeout', () => req.destroy(new Error('timeout')))
    req.on('error', fail)
    req.write(data)
    req.end()
  })
}

/**
 * 请求参数（2026-11-23）：开 JSON 模式（response_format json_object）—— 模型偶尔不按「只输出 JSON」回、
 * 把 follow_ups / actions 写成正文后面的字段行（真机截图），JSON 模式从源头约束；解析侧 salvageFields 仍兜底。
 * 某个模型不认这个参数（HTTP 400）时，同一模型去掉它再试一次，不因格式约束丢掉一次回答。
 */
function modelParams(jsonMode) {
  const p = { result_format: 'message', enable_thinking: false, temperature: 0.3, max_tokens: 700 }
  if (jsonMode) p.response_format = { type: 'json_object' }
  return p
}

/**
 * 模型失败分类（2026-12-05）：只用于运营日志与是否重试，不含任何用户内容。
 * 供应商报文可能回显参数，故一律不落库。
 */
function classifyErr(e) {
  const msg = String((e && e.message) || '').toLowerCase()
  const status = Number(e && e.statusCode) || 0
  if (/timeout|etimedout/.test(msg)) return 'timeout'
  if (status === 401 || status === 403) return 'auth'
  if (status === 429) return 'rate'
  if (status >= 500) return 'http_5xx'
  if (status === 400) return 'http_400'
  if (/empty reply/.test(msg)) return 'empty'
  if (/econn|enotfound|socket/.test(msg)) return 'network'
  return 'unknown'
}

/** 云函数 60 秒会被整个掐断（次数扣了、人却看不到任何回答）→ 问模型这一步总共最多 42 秒 */
const MODEL_BUDGET_MS = 42000
const MODEL_TRY_MS = 22000
const MODEL_MIN_MS = 4000

/** 距离截止还能给这次请求多久；不够问一次就返回 0 */
function tryBudget(until, now) {
  const left = until - now
  return left < MODEL_MIN_MS ? 0 : Math.min(MODEL_TRY_MS, left)
}

async function askModelOnce(model, jsonMode, messages, apiKey, timeoutMs) {
  const res = await httpsPostJson(TEXT_PATH, {
    model,
    input: { messages },
    parameters: modelParams(jsonMode)
  }, { Authorization: `Bearer ${apiKey}` }, timeoutMs)
  return extractText(res)
}

/**
 * 依次问模型链。同一模型：不认 JSON 参数（400）→ 去掉再问；服务端 5xx / 断线 → 再试一次；
 * 超时不在同一模型上重试（多半还会超时），直接换更快的下一个。总时长不超过 MODEL_BUDGET_MS。
 */
async function askModel(messages, apiKey, startAt) {
  const until = (startAt || Date.now()) + MODEL_BUDGET_MS
  let lastErr = null
  for (const model of modelChain(process.env.MUSEUM_GUIDE_MODELS)) {
    let jsonMode = true
    let retried = false
    for (;;) {
      const ms = tryBudget(until, Date.now())
      if (!ms) throw lastErr || new Error('timeout')
      try {
        const text = await askModelOnce(model, jsonMode, messages, apiKey, ms)
        if (text) return { text, model }
        lastErr = new Error('empty reply')
        break
      } catch (e) {
        lastErr = e
        const kind = classifyErr(e)
        console.warn(`博物君 模型[${model}]${jsonMode ? '(json)' : ''} 失败`, kind)
        if (jsonMode && kind === 'http_400') { jsonMode = false; continue }
        if (!retried && (kind === 'http_5xx' || kind === 'network')) {
          retried = true
          await new Promise((ok) => setTimeout(ok, 250))
          continue
        }
        break
      }
    }
  }
  throw lastErr || new Error('all models failed')
}

/** 今日已用次数（读不到按 0，不因为计数挡住提问） */
async function usedToday(id) {
  try {
    const r = await db.collection(USAGE_COLLECTION).doc(id).get()
    return (r && r.data && r.data.count) || 0
  } catch (e) { return 0 }
}

/**
 * 先占一次再回答（2026-12-27）。原来是「读次数 → 比较 → 再加一」，同时发几条就能越过上限；
 * 现在让数据库在「还没满」的条件下加一，加不上就是满了。
 * 返回 { ok, used }；计数库出错时放行（不因为计数挡住提问），used 按 0 算。
 */
async function claimUsage(id, openid, day, cap) {
  const col = db.collection(USAGE_COLLECTION)
  const bump = async () => {
    const r = await col.where({ _id: id, count: _.lt(cap) }).update({ data: { count: _.inc(1), updatedAt: db.serverDate() } })
    return !!(r && r.stats && r.stats.updated)
  }
  try {
    if (await bump()) return { ok: true, used: await usedToday(id) }
    if (await usedToday(id) >= cap) return { ok: false, used: cap }
    try {
      await col.add({ data: { _id: id, openid, day, count: 1, updatedAt: db.serverDate() } })
      return { ok: true, used: 1 }
    } catch (e) {
      // 今天第一问同时发了两条：另一条刚建好记录，再加一次就行
      if (await bump()) return { ok: true, used: await usedToday(id) }
      return { ok: (await usedToday(id)) < cap, used: 0 }
    }
  } catch (e) {
    console.warn('博物君 计数写入失败', e.message)
    return { ok: true, used: 0 }
  }
}

/** 没答上来就退回这一次 */
async function refundUsage(id) {
  try {
    await db.collection(USAGE_COLLECTION).where({ _id: id, count: _.gt(0) }).update({ data: { count: _.inc(-1), updatedAt: db.serverDate() } })
  } catch (e) { console.warn('博物君 次数退回失败', e.message) }
}

/** 养护指南以后台改过的为准；1.2 秒读不到就用随包的默认稿 */
async function careGuides(categories) {
  if (!categories.length) return CARE
  try {
    const r = await Promise.race([
      db.collection('care_guides').where({ status: 'active' }).limit(20).get(),
      new Promise((resolve) => setTimeout(() => resolve(null), 1200))
    ])
    const live = ((r && r.data) || []).filter((g) => g && g.category && Array.isArray(g.sections) && g.sections.length)
      .map((g) => ({
        category: String(g.category).toUpperCase(),
        title: String(g.title || ''),
        sections: g.sections.map((x) => ({ title: String(x.title || ''), body: String(x.body || ''), tips: Array.isArray(x.tips) ? x.tips : [] }))
      }))
    return live.concat(CARE.filter((g) => !live.some((x) => x.category === g.category)))
  } catch (e) { return CARE }
}

/* ------------------------------ 入口 ------------------------------ */

async function contentFlagOpen() {
  try {
    const res = await db.collection('content_display_flags').where({ status: 'active' }).limit(1).get()
    const doc = (res.data || [])[0] || {}
    // 缺字段按「关」处理（fail-closed），与管理页口径一致
    return doc.museumGuideOpen === true
  } catch (e) {
    return false
  }
}

async function readConfig() {
  try {
    const r = await db.collection(CONFIG_COLLECTION).doc(CONFIG_DOC).get()
    return (r && r.data) || null
  } catch (e) { return null }
}

/** 写运营日志：1.5 秒上限、吞错 —— 日志写不进去也不影响回答 */
async function writeLog(entry) {
  try {
    const r = await Promise.race([
      db.collection(LOG_COLLECTION).add({ data: buildLog(entry) }),
      new Promise((resolve) => setTimeout(resolve, LOG_TIMEOUT_MS))
    ])
    return (r && r._id) || ''
  } catch (e) {
    console.warn('博物君 日志写入失败', e.message)
    return ''
  }
}

const VOTES = ['up', 'down']

/**
 * 回答反馈（2026-11-23）：「有帮助 / 没帮助」记在这次提问的那条日志上 —— 只认本人、只记一次、只认两种票。
 * 不另存任何内容；超管报表据此算满意度。
 */
async function feedback(event, openid) {
  const logId = String((event && event.logId) || '').trim()
  const vote = String((event && event.vote) || '')
  if (!logId || logId.length > 64 || VOTES.indexOf(vote) < 0) return { success: false, error_type: 'invalid', msg: '反馈参数不对' }
  let doc = null
  try {
    const r = await db.collection(LOG_COLLECTION).doc(logId).get()
    doc = r && r.data
  } catch (e) { doc = null }
  if (!doc || doc.openid !== openid) return { success: false, error_type: 'invalid', msg: '找不到这次回答' }
  if (doc.vote) return { success: true, already: true, vote: doc.vote }
  await db.collection(LOG_COLLECTION).doc(logId).update({ data: { vote, voted_at: Date.now() } })
  return { success: true, vote }
}

function bjDayText(now) {
  const d = new Date(now + 8 * 3600 * 1000)
  return d.toISOString().slice(0, 10)
}

/* ------------------------------ AI 智能中心 · 门禁 / 脉搏 / 主动巡检（2026-11-23 第六轮） ------------------------------ */

/**
 * 员工门禁（2026-11-23 第六轮补）：AI 智能中心的回答里带近 30 天经营数据（GMV / 采购额 / 工资合计），
 * 原先只靠「我的·工作台」磁贴不展示来挡，云端没有校验 —— 任何小程序用户直接调 mode:'staff' 就能拿到。
 * 现在三条员工通道（staff / debate / staffBrief）都先过 staffGuard.assertStaff（纯投资人 / 采购商账号也拒）。
 */
async function staffGate(openid, options) {
  try {
    const g = await assertStaff(db, openid, options || {})
    if (g && g.ok) return { ok: true, actor: g.actor }
    return { ok: false, out: { success: false, error_type: 'forbidden', msg: (g && g.msg) || '智能运营中心仅限员工使用' } }
  } catch (e) {
    return { ok: false, out: { success: false, error_type: 'forbidden', msg: '智能运营中心仅限员工使用' } }
  }
}

function isSuperActor(actor) {
  if (!actor) return false
  if (actor.superAdmin) return true
  return Array.isArray(actor.roles) && actor.roles.indexOf('super_admin') >= 0
}

/** 页面一进来：经营脉搏 + 同事们发现的问题 +（超管才有）巡检开关与上次巡检 */
async function staffBrief(event, openid) {
  const gate = await staffGate(openid)
  if (!gate.ok) return gate.out
  let snap = null
  try { snap = await loadSnapshot(db) } catch (e) { snap = null }
  const isSuper = isSuperActor(gate.actor)
  // 页面上的「同事们注意到」与巡检同一份配置（静音 / 阈值），不会出现「页面报了、工作信息没发」的两套口径
  const cfg = await readPatrolConfig(db)
  const out = { success: true, pulse: pulseOf(snap), issues: findIssues(snap, cfg), isSuper, memo: await readMemo() }
  if (isSuper) Object.assign(out, { patrol: cfg, rules: ruleViews(cfg) })
  return out
}

/** 团队备忘（第八轮）：读出未到期的条目；读不到就当没有，不影响回答 */
async function readMemo() {
  try {
    const r = await db.collection('museum_guide_config').doc(MEMO_DOC).get()
    return activeMemo(r && r.data && r.data.items)
  } catch (e) {
    return []
  }
}

/** 超管写团队备忘：逐条清洗 → 过内容安全 → 先审计 → 整份覆盖 */
async function staffMemo(event, openid) {
  const gate = await staffGate(openid, { requireSuperAdmin: true })
  if (!gate.ok) return gate.out
  const v = normalizeMemoInput(event && event.items)
  if (v.error) return { success: false, error_type: 'invalid', msg: v.error }
  if (v.items.length) {
    const sec = await checkText(openid, v.items.map((m) => m.text).join('\n'), 2)
    if (!sec.ok) return { success: false, error_type: 'risky', msg: '有一条备忘没通过内容安全校验，改一下再存' }
  }
  try {
    await auditPatrol(gate, openid, 'staff_memo_save', { count: v.items.length })
  } catch (e) {
    return { success: false, error_type: 'audit', msg: '改备忘须先记审计日志，这次没写进去，先别改' }
  }
  await db.collection('museum_guide_config').doc(MEMO_DOC).set({ data: { items: v.items, updatedAt: Date.now(), updatedBy: openid } })
  return { success: true, memo: activeMemo(v.items) }
}

/** 投递一封工作信息（走既有 dispatchMessage；category ops → 工作信息队列；同一问题每人每天一封） */
async function dispatchLetter(payload) {
  const res = await cloud.callFunction({ name: 'dispatchMessage', data: Object.assign({ action: 'dispatch' }, payload) })
  return (res && res.result) || { success: false }
}

async function patrolOnce(dryRun, by) {
  const snap = await loadSnapshot(db)
  const settings = await readPatrolConfig(db)
  const recipients = dryRun ? [] : await resolveSuperAdminOpenids(db)
  return runPatrol({ db, snapshot: snap, settings, by, asOf: asOfText(snap && snap.at), recipients, dispatch: dispatchLetter, dryRun })
}

async function auditPatrol(gate, openid, action, detail) {
  await db.collection('admin_operation_logs').add({
    data: { module: 'config', action, operatorOpenid: openid, username: (gate.actor && gate.actor.name) || '', source: 'askMuseumGuide', detail, timestamp: Date.now() }
  })
}

/** 超管：立即巡检（并投递） / 开关自动巡检。改开关先留审计，审计写不进就不改。 */
async function staffPatrol(event, openid) {
  const gate = await staffGate(openid, { requireSuperAdmin: true })
  if (!gate.ok) return gate.out
  const op = String((event && event.op) || 'run')
  // 巡检设置（第七轮）：静音某条规则 / 调阈值。入参逐条归一（未知规则丢掉、阈值夹在上下限），先审计再写
  if (op === 'config') {
    const next = normalizePatrolSettings({ muted: event && event.muted, limits: event && event.limits })
    try {
      await auditPatrol(gate, openid, 'staff_patrol_config', next)
    } catch (e) {
      return { success: false, error_type: 'audit', msg: '改设置须先记审计日志，这次没写进去，先别改' }
    }
    await writePatrolConfig(db, { muted: next.muted, limits: next.limits, updatedBy: openid })
    const cfg = await readPatrolConfig(db)
    return { success: true, patrol: cfg, rules: ruleViews(cfg) }
  }
  if (op === 'toggle') {
    const enabled = !!(event && event.enabled)
    try {
      await auditPatrol(gate, openid, 'staff_patrol_toggle', { enabled })
    } catch (e) {
      return { success: false, error_type: 'audit', msg: '改开关须先记审计日志，这次没写进去，先别改' }
    }
    await writePatrolConfig(db, { enabled, updatedBy: openid })
    return { success: true, patrol: await readPatrolConfig(db) }
  }
  const r = await patrolOnce(false, 'manual')
  const cfg = await readPatrolConfig(db)
  return { success: true, issues: r.issues, sent: r.sent, patrol: cfg, rules: ruleViews(cfg) }
}

/** 定时触发（config.json 的 staffPatrolRun）：开关关着就什么也不做 */
function isTimerEvent(event) {
  const t = (event && (event.Type || event.triggerType || event.triggerSource)) || ''
  return /timer/i.test(String(t)) || !!(event && event.TriggerName)
}

async function timerPatrol() {
  const cfg = await readPatrolConfig(db)
  if (!cfg.enabled) return { success: true, skipped: 'disabled' }
  const r = await patrolOnce(false, 'timer')
  return { success: true, issues: r.issues.length, sent: r.sent }
}

/**
 * 董事会辩论（2026-11-23 第三轮）：几位虚拟员工就同一辩题依次发言，最后由主持人收口。
 *
 * 一次请求只做一件事（客户端串行调用，避免一次请求超时）：
 *   step='speak'   → roleId 这一位的发言（要接住前面的人，明确立场）
 *   step='verdict' → 主持人总结（共识 / 分歧 / 可执行建议）
 * 人设与边界仍来自 staffPersonas；发言顺序由客户端按 members 顺序串行。
 */
async function staffDebate(event, openid) {
  const gate = await staffGate(openid)
  if (!gate.ok) return gate.out
  const topic = String((event && event.topic) || '').trim().slice(0, 120)
  if (topic.length < 4) return { success: false, error_type: 'invalid', msg: '辩题太短了' }
  const members = (Array.isArray(event && event.members) ? event.members : [])
    .map((x) => String(x || '')).filter((id, i, arr) => ROLE_IDS.indexOf(id) >= 0 && arr.indexOf(id) === i).slice(0, 4)
  if (members.length < 2) return { success: false, error_type: 'invalid', msg: '至少选两位董事' }
  const step = String((event && event.step) || 'speak')
  const history = (Array.isArray(event && event.speeches) ? event.speeches : [])
    .filter((x) => x && typeof x.text === 'string')
    .map((x) => ({ roleId: String(x.roleId || ''), name: String(x.name || ''), text: x.text.slice(0, 800) }))

  const apiKey = process.env.DASHSCOPE_API_KEY || ''
  if (!apiKey) return { success: false, error_type: 'ai_service', msg: 'AI 服务还没配置，请联系超管' }

  let system = ''
  let user = ''
  if (step === 'verdict') {
    const said = history.map((h) => `【${h.name}】${h.text}`).join('\n')
    system = '你是山海造物的董事会主持人。你要在各方发言后做收口：先给共识，再给分歧，最后给 2-3 条可执行建议。中文，300 字内，不写 Markdown 标题，不编数据。'
    const memo = memoBlock(await readMemo())
    if (memo) system += `\n\n${memo}`
    user = `辩题：${topic}\n\n各方发言：\n${said}\n\n请收口。`
  } else {
    const roleId = String((event && event.roleId) || '')
    if (members.indexOf(roleId) < 0) return { success: false, error_type: 'invalid', msg: '这位董事不在本场名单里' }
    const role = STAFF_ROLES[roleId]
    const said = history.map((h) => `【${h.name}】${h.text}`).join('\n')
    // 2026-11-23 第六轮：董事以本人身份发言（名字 / 履历 / 说话方式），并看到同一份经营数据
    let ctx = ''
    try { ctx = await contextFor(roleId, db) } catch (e) { ctx = '' }
    const memo = memoBlock(await readMemo())
    system = `${identityOf(roleId)}\n你正在参加董事会辩论。你的职责：${role.prompt}\n\n` +
      (ctx ? `【当前经营数据（未出现的指标就是没有数据，不要推算）】\n${ctx}\n\n` : '') +
      (memo ? `${memo}\n\n` : '') +
      '规则：站在你的专业立场给出明确判断，能引用数据就引用；若前面有人与你不一致，直接点名指出分歧；口语化，像开会时当面说话；200 字内；中文；不写 Markdown 标题；不编数据。'
    user = `辩题：${topic}${said ? `\n\n前面发言：\n${said}` : ''}\n\n请发言。`
  }

  for (const model of modelChain(process.env.MUSEUM_GUIDE_MODELS)) {
    try {
      const res = await httpsPostJson(TEXT_PATH, {
        model,
        input: { messages: [{ role: 'system', content: system }, { role: 'user', content: user }] },
        parameters: { result_format: 'message', enable_thinking: false, temperature: 0.7, max_tokens: 700 }
      }, { Authorization: `Bearer ${apiKey}` })
      const answer = plainAnswer(extractText(res))
      if (!usableAnswer(answer)) continue
      const sec = await checkText(openid, answer, 2)
      const text = sec.ok ? answer : '（这段发言没有通过内容安全校验，已省略）'
      return { success: true, step, answer: text, roleName: step === 'verdict' ? '主持人' : displayOf(String(event.roleId)) }
    } catch (e) {
      console.warn(`董事会辩论[${step}] 失败`, e.message)
    }
  }
  return { success: false, error_type: 'ai_service', msg: '辩论中断了一下，稍后再试' }
}

/**
 * AI 智能中心（员工端，2026-11-23）：虚拟员工对话。
 * - 不走博物君的开馆 / 每日 30 问：这是员工工具，额度另计（这里不设上限，按模型侧限流）。
 * - 人设只在服务端（staffPersonas.js），客户端只传 roleId。
 * - 问答都过内容安全；不写库、不留对话（会话存本机）。
 */
async function askStaffModel(messages, apiKey) {
  for (const model of modelChain(process.env.MUSEUM_GUIDE_MODELS)) {
    try {
      const res = await httpsPostJson(TEXT_PATH, {
        model,
        input: { messages },
        // 事实护栏上线后温度降到 0.4：越低越不容易「补细节」
        parameters: { result_format: 'message', enable_thinking: false, temperature: 0.4, max_tokens: 900 }
      }, { Authorization: `Bearer ${apiKey}` })
      const answer = plainAnswer(extractText(res))
      if (!usableAnswer(answer)) continue
      return answer
    } catch (e) {
      console.warn(`AI中心 模型[${model}] 失败`, e.message)
    }
  }
  return ''
}

/**
 * 同事转交（2026-11-23 第七轮「请别人也看看」）：from 必须是另一位真实同事（按 roleId 查名字，不信客户端给的名字），
 * 看法截到 400 字；转给自己或来源不明一律不带。
 */
function relayOf(event, roleId) {
  const r = event && event.relay
  if (!r || typeof r !== 'object') return null
  const fromId = String(r.fromRoleId || '')
  if (ROLE_IDS.indexOf(fromId) < 0 || fromId === roleId) return null
  const text = String(r.text || '').replace(/\s+/g, ' ').trim().slice(0, 400)
  if (!text) return null
  return { from: displayOf(fromId), text }
}

async function staffChat(event, openid) {
  const gate = await staffGate(openid)
  if (!gate.ok) return gate.out
  // 一键任务：taskId 优先，角色与问题都取自服务端任务表（客户端改不了）
  const task = event && event.taskId ? taskById(String(event.taskId).trim()) : null
  if (event && event.taskId && !task) return { success: false, error_type: 'invalid', msg: '没有这个任务' }
  const roleId = task ? task.roleId : String((event && event.roleId) || '').trim()
  if (ROLE_IDS.indexOf(roleId) < 0) return { success: false, error_type: 'invalid', msg: '没有这个虚拟员工' }
  const question = (task ? task.question : String((event && event.question) || '')).trim().slice(0, 600)
  if (!question) return { success: false, error_type: 'invalid', msg: '先说要问什么' }
  const history = (Array.isArray(event && event.history) ? event.history : [])
    .filter((h) => h && (h.role === 'user' || h.role === 'assistant') && typeof h.content === 'string')
    .slice(-6)
    .map((h) => ({ role: h.role, content: h.content.slice(0, 600) }))

  // 第七轮：同事转交（relay）——前一位同事的看法放进**用户消息**而不是 system（客户端给的文字不升权），并一起过内容安全
  const relay = relayOf(event, roleId)
  const sec = await checkText(openid, relay ? `${relay.text}\n${question}` : question, 2)
  if (!sec.ok) return { success: false, error_type: 'risky', msg: '这个问题不适合在这里问，换一个吧' }

  const apiKey = process.env.DASHSCOPE_API_KEY || ''
  if (!apiKey) return { success: false, error_type: 'ai_service', msg: 'AI 服务还没配置，请联系超管' }

  // 经营上下文（近 30 天服务端汇总；查不到就只给人设，不编数据）
  let context = ''
  try { context = await contextFor(roleId, db) } catch (e) { context = '' }
  const memo = memoBlock(await readMemo())
  const system = systemPromptOf(roleId) +
    (context ? `\n\n【当前经营数据（近 ${30} 天，服务端实时汇总；未出现的指标就是没有数据，不要推算）】\n${context}` : '') +
    (memo ? `\n\n${memo}` : '')
  // 第七轮：上一版被标「没用」后的重答（rephrase）——换角度、更具体、更短；只是一句语气要求，不改边界
  const userContent = (relay ? `（${relay.from}刚才对这个问题的看法，供你参考，可以不同意：${relay.text}）\n` : '') + question +
    (event && event.rephrase === true ? '\n（上一版回答没帮上忙：请换个角度，说得更具体、更短，直接给能做的事。）' : '')
  const messages = [{ role: 'system', content: system }].concat(history, [{ role: 'user', content: userContent }])
  let answer = await askStaffModel(messages, apiKey)
  if (!answer) return { success: false, error_type: 'ai_service', msg: '这位同事一时没接上话，稍后再试' }

  // 事实护栏：命中「供应商 / 合作年限 / 账期 / 破损率 / 合同 / 政策」这类资料里没有的对象 → 重写一次
  let flags = detectFabrication(answer)
  if (flags.length) {
    const strict = [{ role: 'system', content: `${system}\n\n${CORRECTION_PROMPT}` }].concat(messages.slice(1))
    const retry = await askStaffModel(strict, apiKey)
    if (retry) { answer = retry; flags = detectFabrication(answer) }
  }
  return {
    success: true,
    roleId,
    roleName: STAFF_ROLES[roleId].name,
    person: STAFF_ROLES[roleId].person,
    answer,
    asOf: context ? lastAsOf() : '',
    needsVerify: flags.length > 0,
    verifyFlags: flags
  }
}

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext()
  // 定时巡检：只认「没有 OPENID 且是 Timer 事件」—— 小程序端的调用总带 OPENID，伪造不了
  if (!OPENID && isTimerEvent(event)) return timerPatrol()
  if (!OPENID) return { success: false, error_type: 'invalid', msg: '请在小程序内使用' }

  if (event && event.action === 'feedback') return feedback(event, OPENID)
  if (event && event.mode === 'staff') return staffChat(event, OPENID)
  if (event && event.mode === 'debate') return staffDebate(event, OPENID)
  if (event && event.mode === 'staffBrief') return staffBrief(event, OPENID)
  if (event && event.mode === 'staffPatrol') return staffPatrol(event, OPENID)
  if (event && event.mode === 'staffMemo') return staffMemo(event, OPENID)

  // 2026-11-26 审核驳回（深度合成）：内容开关里的博物君关掉时，**服务端**也必须拒答，
  // 不能只靠页面藏入口 —— 老客户端 / 分享链接 / 深链仍可能直接调到这里。
  const flagOpen = await contentFlagOpen()
  if (!flagOpen) {
    if (event && event.action === 'status') {
      return { success: true, enabled: false, msg: CLOSED_MSG, quota: { left: 0, cap: 0 } }
    }
    return { success: false, error_type: 'off', msg: CLOSED_MSG }
  }

  const t0 = Date.now()
  const cfg = effectiveConfig(await readConfig(), process.env.MUSEUM_GUIDE_DAILY_LIMIT)
  const cap = cfg.cap
  const day = dayKey(t0)
  const usageId = `${OPENID}_${day}`
  const used = await usedToday(usageId)

  // 进页时取一次状态（开没开 / 今天还剩几问），不计次、不记日志
  if (event && event.action === 'status') {
    return { success: true, enabled: cfg.enabled, msg: cfg.enabled ? '' : CLOSED_MSG, quota: { left: Math.max(0, cap - used), cap } }
  }

  const base = { openid: OPENID, dayText: bjDayText(t0), entry: event && event.from, historyLen: Array.isArray(event && event.history) ? event.history.length : 0, now: t0 }
  const finish = async (status, out, extra) => {
    const logId = await writeLog(Object.assign({}, base, { status, durationMs: Date.now() - t0 }, extra || {}))
    // 只有真正回答了的才带日志号（页面据此出「有帮助 / 没帮助」）
    if (out && out.success && logId) out.logId = logId
    return out
  }

  if (!cfg.enabled) return finish('off', { success: false, error_type: 'off', msg: CLOSED_MSG })

  const input = sanitizeInput(event)
  if (input.error) return finish('invalid', { success: false, error_type: 'invalid', msg: input.error })
  base.qLen = input.question.length

  const overQuota = () => finish('quota', { success: false, error_type: 'quota', msg: `今天已经问了 ${cap} 个问题，明天再来找博物君吧`, quota: { left: 0, cap } })
  if (used >= cap) return overQuota()


  const found = retrieve(input.question, input.history)
  // 问题先过内容安全；检测服务报错也不放行（全站口径：不 fail-open）
  const [sec, guides] = await Promise.all([checkText(OPENID, input.question, 2), careGuides(found.care)])
  if (!sec.ok) {
    return finish('risky', { success: false, error_type: 'risky', msg: sec.reason === 'risky' ? '这个问题博物君没法回答，换一个吧' : '暂时没能读懂这个问题，请稍后再试', quota: { left: cap - used, cap } })
  }

  const apiKey = process.env.DASHSCOPE_API_KEY || ''
  if (!apiKey) return finish('ai_service', { success: false, error_type: 'ai_service', msg: '博物君暂时不在馆里，稍后再来', quota: { left: cap - used, cap } })

  // 先占一次（防并发刷量）；没答上来就退回
  const claim = await claimUsage(usageId, OPENID, day, cap)
  if (!claim.ok) return overQuota()
  const leftAfter = Math.max(0, cap - Math.max(claim.used, used + 1))
  const basis = basisOf(found, guides)
  // 既没有馆方资料、问的也不是馆里的事 → 页面如实写明「出自通识」
  const noSource = !basis.length && !found.groups.length && !BRAND_RE.test(input.question)
  // 旧版小程序只认图鉴编号，日历物种不放进 species
  const species = found.species.filter((r) => r.no).map((r) => ({ no: r.no, zh: r.zh }))

  /** 模型没答上：有馆方资料就给原文，没有就如实说；都不计次 */
  const giveUp = async (errKind, model) => {
    await refundUsage(usageId)
    const quota = { left: Math.min(cap, leftAfter + 1), cap }
    const local = localSpeciesAnswer(found.species)
    if (local) {
      return finish('fallback', { success: true, answer: local, followUps: [], actions: species.length ? ['atlas'] : [], species, basis, unverified: [], quota, fallback: true }, { model, errKind, species })
    }
    return finish('ai_service', { success: false, error_type: 'ai_service', msg: '博物君一时没翻到答案，请稍后再试', quota }, { model, errKind })
  }

  let reply
  let model = ''
  try {
    const got = await askModel(buildMessages(input.question, input.history, evidenceText(found, guides)), apiKey, Date.now())
    model = got.model
    reply = parseReply(got.text)
  } catch (e) {
    return giveUp(classifyErr(e), model)
  }
  if (!reply.answer) return giveUp('parse', model)

  // 学名逐个对馆方资料；改正后的正文与追问一起再过一次内容安全
  const latin = checkLatin(reply.answer)
  const outSec = await checkText(OPENID, [latin.answer].concat(reply.followUps).join('\n'), 2)
  // 检测服务报错时生成内容也不直接放行（与问题同一口径）
  if (!outSec.ok && outSec.reason !== 'risky') return giveUp('sec_check', model)
  if (!outSec.ok) {
    return finish('answer_risky', { success: true, answer: SAFE_ANSWER, followUps: [], actions: [], species: [], basis: [], unverified: [], quota: { left: leftAfter, cap } }, { model, aLen: SAFE_ANSWER.length })
  }

  return finish('ok', {
    success: true,
    answer: latin.answer,
    followUps: reply.followUps,
    actions: reply.actions,
    species,
    basis,
    noSource,
    unverified: latin.unverified,
    quota: { left: leftAfter, cap }
  }, { model, species, actions: reply.actions, aLen: latin.answer.length })
}

exports._test = { modelParams, salvageFields, tryBudget, claimUsage, refundUsage, careGuides, askModel, VOTES, modelChain, dailyLimit, effectiveConfig, buildLog, entryOf, dayKey, sanitizeInput, parseReply, plainAnswer, usableAnswer, extractText, SAFE_ANSWER, QUESTION_MAX, HISTORY_MAX, classifyErr, localSpeciesAnswer }
