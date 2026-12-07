#!/usr/bin/env node
/**
 * test:home-broadcast —— 首页「博物君口播」（2026-11-23，产品负责人点名：原馆员问候行升级为博物君口播）
 *
 *   H1 纯函数：问候带昵称（过长截断、占位名当没有）/ 访客「欢迎来馆」；顺序 通知 → 开馆 → 一知 ×2 → 提示；
 *      闭馆不播通知、不带去博物君的问题；一知按日期轮换、同日两条不同；每条文案 ≤ 22 字（首页单行，第二版）
 *   H2 超管写入：口播通知去空白 / 去空串 / ≤ 3 条 / 每条 ≤ 22 字 / 非数组拒绝；首次写配置不丢已存通知
 *   H3 只读带出：getContentDisplayFlags 开馆带出通知、闭馆与没配置为空、save 不写它；小程序端归一丢掉非字符串
 *   H4 接线：首页口播叠在头图顶部（第三版；无头图退回独立一条）、挂在原问候位、回到首页重排、门店 / 开关到了重排、点按只预填不自动提问、from=home 三端登记、
 *      超管页有编辑框与保存
 *
 *   node miniprogram/scripts/test-home-broadcast.mjs [--selftest]
 */
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadCjsModule } from './lib/cjs-loader.mjs'

const MP = join(dirname(fileURLToPath(import.meta.url)), '..')
const P = {
  cast: join(MP, 'pages/index/guideBroadcast.js'),
  greet: join(MP, 'pages/index/homeGreeting.js'),
  homeJs: join(MP, 'pages/index/index.js'),
  homeWxml: join(MP, 'pages/index/index.wxml'),
  homeWxss: join(MP, 'pages/index/index.wxss'),
  avatar: join(MP, 'utils/guideAvatar.js'),
  monFn: join(MP, 'cloudfunctions/museumGuideMonitor/index.js'),
  flagsFn: join(MP, 'cloudfunctions/getContentDisplayFlags/index.js'),
  flagsUtil: join(MP, 'utils/contentDisplayFlags.js'),
  askFn: join(MP, 'cloudfunctions/askMuseumGuide/index.js'),
  guidePage: join(MP, 'subpackages/feature/museum-guide/index.js'),
  monView: join(MP, 'subpackages/manager/museum-guide-monitor/monitorView.js'),
  monPage: join(MP, 'subpackages/manager/museum-guide-monitor/index.js'),
  monWxml: join(MP, 'subpackages/manager/museum-guide-monitor/index.wxml')
}

let INJECT = null
const transform = (file, src) => {
  if (!INJECT || INJECT.file !== file) return src
  if (src.indexOf(INJECT.find) === -1) throw new Error(`注入锚点失效：${INJECT.name}`)
  return src.replace(INJECT.find, INJECT.replace)
}
const read = (f) => transform(f, readFileSync(f, 'utf8'))
const quiet = { console: { warn() {}, log() {}, error() {} } }

function memDb(seed) {
  const docs = JSON.parse(JSON.stringify(seed || {}))
  const chain = (name) => {
    const c = { where: () => c, orderBy: () => c, skip: () => c, limit: () => c, field: () => c, get: async () => ({ data: Object.values(docs[name] || {}) }) }
    return c
  }
  return {
    docs,
    command: { gte: () => ({}), neq: () => ({}) },
    serverDate: () => 0,
    collection: (name) => Object.assign(chain(name), {
      doc: (id) => ({
        get: async () => { const d = (docs[name] || {})[id]; if (!d) throw new Error('document not exist'); return { data: d } },
        update: async ({ data }) => { const d = (docs[name] || {})[id]; if (!d) return { stats: { updated: 0 } }; Object.assign(d, data); return { stats: { updated: 1 } } },
        set: async ({ data }) => { (docs[name] = docs[name] || {})[id] = Object.assign({}, data) }
      }),
      add: async ({ data }) => { const id = 'a' + Math.random(); (docs[name] = docs[name] || {})[id] = data; return { _id: id } }
    })
  }
}

async function runChecks() {
  const fails = []
  const ok = (name, cond) => { if (!cond) fails.push(name) }

  /* ---------------- H1 纯函数 ---------------- */
  const C = loadCjsModule(P.cast, { transform })
  const at = (m, d, h) => new Date(2026, m, d, h, 0)
  const store = { line: '主店营业中，开到 22:00' }
  const full = C.buildBroadcast({ nick: '蛋炒饭', now: at(10, 23, 20), greeting: store, notices: [' 周六有标本课 ', '', '新到一批鹦鹉螺'], guideOpen: true })
  ok('H1 问候带昵称（时段问候 + 昵称）', full.hello === '晚上好，蛋炒饭')
  ok('H1 访客 / 占位名 → 欢迎来馆', C.buildBroadcast({ now: at(10, 23, 9) }).hello === '早上好，欢迎来馆' &&
    C.buildBroadcast({ nick: '微信用户', now: at(10, 23, 9) }).hello === '早上好，欢迎来馆')
  ok('H1 长昵称截断', C.buildBroadcast({ nick: '一二三四五六七八九十', now: at(10, 23, 9) }).hello === '早上好，一二三四五六七八…')
  ok('H1 顺序：通知 → 开馆 → 一知 ×2 → 提示（空通知丢掉、去空白）',
    full.items.map((i) => i.kind).join(',') === 'notice,notice,store,fact,fact,tip' && full.items[0].text === '周六有标本课')
  ok('H1 key 唯一', new Set(full.items.map((i) => i.key)).size === full.items.length)
  ok('H1 开馆条可点去门店、通知只读、一知带问题', full.items[2].store === true && !full.items[0].q && !full.items[0].store && !!full.items[3].q)
  const closed = C.buildBroadcast({ nick: 'a', now: at(10, 23, 20), greeting: store, notices: ['x'], guideOpen: false })
  ok('H1 闭馆：不播通知、不带去博物君的问题（开馆条仍可点）', !closed.items.some((i) => i.kind === 'notice') && closed.items.every((i) => !i.q) && closed.items.some((i) => i.store))
  ok('H1 没有门店状态 → 不出开馆条', !C.buildBroadcast({ now: at(10, 23, 20) }).items.some((i) => i.kind === 'store'))
  const d1 = C.buildBroadcast({ now: at(10, 23, 15) }).items.filter((i) => i.kind === 'fact')
  const d2 = C.buildBroadcast({ now: at(10, 24, 15) }).items.filter((i) => i.kind === 'fact')
  ok('H1 一知按日期轮换、同日两条不同', d1[0].text !== d2[0].text && d1[0].text !== d1[1].text)
  const tipAt = (h) => C.buildBroadcast({ now: at(10, 23, h) }).items.find((i) => i.kind === 'tip').text
  ok('H1 提示按时段分组（早 / 午 / 夜 不同组）', C.TIPS.morning.some((t) => t.t === tipAt(8)) && C.TIPS.day.some((t) => t.t === tipAt(15)) && C.TIPS.night.some((t) => t.t === tipAt(23)))
  const all = C.FACTS.concat(C.TIPS.morning, C.TIPS.day, C.TIPS.night)
  ok('H1 每条文案 ≤ 22 字（首页单行放得下，不折行）', C.LINE_MAX === 22 && all.every((x) => x.t && x.t.length <= C.LINE_MAX))
  // 2026-11-25 产品负责人：山海有信有未读时，也在口播这里提示
  const mail = C.buildBroadcast({ mailUnread: 2 })
  const mailItem = (mail.items || [])[0] || {}
  const noMail = C.buildBroadcast({ mailUnread: 0 })
  ok('H8 山海有信未读：置顶一条「山海有信 · 你有 N 封未读来信」，点击进信箱；0 封时不出现',
    mailItem.kind === 'mail' && mailItem.tag === '山海有信' && /2 封未读来信/.test(mailItem.text) &&
    mailItem.path === '/subpackages/extra/user/messages/index' && mailItem.tone === 'mail' &&
    !(noMail.items || []).some((i) => i.kind === 'mail') &&
    /mailUnread === 1 \? '你有 1 封未读来信'/.test(read(P.cast)))
  // 2026-11-25 产品负责人：趣味提示里要带上代金券 / 积分 / 钱包 / 1% 捐赠  // 2026-11-25 产品负责人：趣味提示里要带上代金券 / 积分 / 钱包 / 1% 捐赠
  const tipsAll = C.TIPS.morning.concat(C.TIPS.day, C.TIPS.night)
  const hasPath = (p) => tipsAll.some((t) => t && t.path === p)
  ok('H7 趣味提示覆盖代金券 / 积分 / 钱包 / 1% 捐赠，且都带目标页',
    hasPath('/subpackages/business/coupons/index') && hasPath('/subpackages/business/points/index') &&
    hasPath('/subpackages/business/wallet-hub/index') && hasPath('/subpackages/business/donations/index') &&
    tipsAll.filter((t) => t && t.path).every((t) => /^\/subpackages\/business\//.test(t.path)), fails)
  ok('H1 每条一知都带问题', C.FACTS.every((x) => x.q && x.q.length <= 40))
  // 2026-11-25 产品负责人：博物一知要多一些内容 → 至少 20 条（棘轮：只许增不许减）
  ok('H1 博物一知至少 100 条，且每条文案不超长', C.FACTS.length >= 100 && C.FACTS.every((x) => x.t && x.t.length <= 40))
  ok('H1 去博物君只预填（from=home，不带 auto=1）', C.guideUrl('为什么？') === '/subpackages/feature/museum-guide/index?from=home&q=' + encodeURIComponent('为什么？'))
  const castSrc = read(P.cast)
  ok('H1 纯函数：不碰 wx', !/\bwx\./.test(castSrc))

  /* ---------------- H2 超管写入 ---------------- */
  const loadMon = (db) => loadCjsModule(P.monFn, {
    transform,
    stubs: { 'wx-server-sdk': { init() {}, DYNAMIC_CURRENT_ENV: 'x', database: () => db, getWXContext: () => ({ OPENID: 'admin1' }) }, './staffGuard': { assertStaff: async () => ({ ok: true, actor: { openid: 'admin1', name: '超管' } }) } },
    globals: quiet
  })
  const T = loadMon(memDb())._test
  const n = (v) => T.normalizeNotices(v)
  ok('H2 去空白 / 去空串', JSON.stringify(n([' a  b ', '', '  ', 'c'])) === JSON.stringify({ notices: ['a b', 'c'] }))
  ok('H2 超过 3 条拒绝', !!n(['1', '2', '3', '4']).error)
  ok('H2 单条超过 22 字拒绝（与首页单行同口径）', !!n(['字'.repeat(23)]).error && !n(['字'.repeat(22)]).error && T.NOTICE_LEN === 22)
  ok('H2 非数组拒绝、空数组 = 清空', !!n('abc').error && JSON.stringify(n([])) === JSON.stringify({ notices: [] }))
  ok('H2 配置入参带上通知', JSON.stringify(T.normalizeConfigInput({ notices: ['x'] })) === JSON.stringify({ patch: { notices: ['x'] } }) && !!T.normalizeConfigInput({ notices: ['1', '2', '3', '4'] }).error)
  ok('H2 视图带出通知（脏数据截断）', JSON.stringify(T.viewConfig({ notices: ['a', 'b', 'c', 'd'] }).notices) === JSON.stringify(['a', 'b', 'c']) && JSON.stringify(T.viewConfig(null).notices) === '[]')
  // 首次写（文档不存在）不丢已存通知：先只有 notices 的文档被删掉的情形无从谈起，这里验「改额度时文档不存在」→ 写入后通知为空且开关保留
  const db1 = memDb({ admin_operation_logs: {} })
  const r1 = await loadMon(db1).main({ action: 'setConfig', notices: ['周六有课'] })
  const r2 = await loadMon(db1).main({ action: 'setConfig', dailyLimit: 20 })
  ok('H2 先存通知再改额度：通知还在', r1.success && r2.success && JSON.stringify(db1.docs.museum_guide_config.main.notices) === JSON.stringify(['周六有课']) && db1.docs.museum_guide_config.main.dailyLimit === 20)
  const monSrc = read(P.monFn)
  ok('H2 首次写配置把已存通知带上（keep）', /if \(before\.notices\.length\) keep\.notices = before\.notices/.test(monSrc))
  ok('H2 审计记录改前的通知', /before: \{ enabled: before\.enabled, dailyLimit: before\.dailyLimit, notices: before\.notices \}/.test(monSrc))

  /* ---------------- H3 只读带出 ---------------- */
  const flagDb = (cfg) => memDb(Object.assign({ content_display_flags: { f1: { status: 'active', priority: 100 } } }, cfg ? { museum_guide_config: { main: cfg } } : {}))
  const loadFlags = (db) => loadCjsModule(P.flagsFn, {
    transform,
    stubs: { 'wx-server-sdk': { init() {}, DYNAMIC_CURRENT_ENV: 'x', database: () => db, getWXContext: () => ({ OPENID: 'u1' }), serverDate: () => 0 }, './staffGuard': { assertStaff: async () => ({ ok: true, actor: { openid: 'm' } }), ROLE_MANAGER: 'manager' } },
    globals: quiet
  })
  const fOn = await loadFlags(flagDb({ notices: ['周六有课', '', 3, '字'.repeat(50), 'd', 'e'] })).main({})
  const fOff = await loadFlags(flagDb({ enabled: false, notices: ['周六有课'] })).main({})
  const fNone = await loadFlags(flagDb(null)).main({})
  ok('H3 开馆带出通知（去空、截断 22 字、最多 3 条）', JSON.stringify(fOn.flags.museumGuideNotices) === JSON.stringify(['周六有课', '3', '字'.repeat(22)]))
  ok('H3 闭馆 / 没配置 → 空', JSON.stringify(fOff.flags.museumGuideNotices) === '[]' && JSON.stringify(fNone.flags.museumGuideNotices) === '[]')
  const saveDb = flagDb({ notices: ['x'] })
  await loadFlags(saveDb).main({ action: 'save', flags: { museumGuideNotices: ['被写进来'] } })
  ok('H3 save 不写通知', !Object.values(saveDb.docs.content_display_flags || {}).some((d) => 'museumGuideNotices' in d))
  const U = loadCjsModule(P.flagsUtil, { transform, stubs: {}, globals: Object.assign({ wx: { getStorageSync: () => null, setStorageSync() {} }, getApp: () => ({ globalData: {} }) }, quiet) })
  const normalize = U.normalizeContentDisplayFlags
  ok('H3 小程序端归一：只留非空字符串、最多 3 条、缺省空数组',
    typeof normalize === 'function' &&
    JSON.stringify(normalize({ museumGuideNotices: [' a ', 1, '', 'b', 'c', 'd'] }).museumGuideNotices) === JSON.stringify(['a', 'b', 'c']) &&
    JSON.stringify(normalize({}).museumGuideNotices) === '[]')

  /* ---------------- H4 接线 ---------------- */
  const js = read(P.homeJs)
  const wxml = read(P.homeWxml)
  const wxss = read(P.homeWxss)
  // 2026-12-01 方案 B「问候即标题」：问候 + 口播都在头图**上方**，头图上不再叠任何口播层
  const heroAt = wxml.indexOf('<view class="hero-section"')
  const greetAt = wxml.indexOf('<view class="home-greet" wx:if="{{cast.hello}}">')
  const railAt = wxml.indexOf('<view class="home-cast-rail" wx:if="{{cast.hello && cast.items.length}}">')
  ok('H4 方案 B 结构：问候（眉标 + 主标 + 头像章）→ 口播行 → 头图，图上不叠口播 / 压暗层',
    greetAt > 0 && railAt > greetAt && heroAt > railAt &&
    !/hero-cast-line|hero-cast-scrim|home-cast is-above|has-cast/.test(wxml) &&
    (wxml.match(/<template is="home-cast-line" data="\{\{cast\}\}" \/>/g) || []).length === 1 &&
    /<view class="hero-top-fade" aria-hidden="true"><\/view>/.test(wxml))
  ok('H4 口播行容器是块级（swiper 无内在宽度，放进 flex 不给宽会被压成 0 宽 → 整行消失）',
    /\.home-cast-rail-line \{[^}]*display: block;/.test(wxss) && /\.home-cast-rail-line \{[^}]*flex: 1;/.test(wxss))
  ok('H4 头图标题限宽两行（不再一行撑出屏外被截）',
    /\.h-title \{[^}]*max-width: 100%;[^}]*-webkit-line-clamp: 2;/.test(wxss))
  ok('H4 导航：品牌 +「搜索」小胶囊，下滑展开完整搜索框，限宽让出微信胶囊',
    /<view class="nav-search \{\{isScrolled \? 'is-wide' : ''\}\}" bindtap="handleSearch"/.test(wxml) &&
    /\{\{isScrolled \? '搜索藏品、文章' : '搜索'\}\}/.test(wxml) && /\.nav-search \{[^}]*max-width: 300rpx;/.test(wxss) && !/header-capsule/.test(wxml))
  // H9 问候即标题：眉标 / 主标 / 长昵称两行 / 开馆短状态不与口播重复
  const G9 = loadCjsModule(P.cast, { transform })
  const HG = loadCjsModule(P.greet, { transform })
  const st9 = { name: '主店', hours: { open: '10:00', close: '22:00' } }
  const g9 = HG.buildHomeGreeting(st9, at(11, 1, 15))
  const b9 = G9.buildBroadcast({ nick: '令狐冲大哥', now: at(11, 1, 20), greeting: g9 })
  ok('H9 眉标：DEC 01 · TUE（等宽英文日期）+ 开馆短状态', b9.eyebrow === 'DEC 01 · TUE' && g9.short === '今日开馆 10:00–22:00' && b9.opening === g9.short)
  ok('H9 开馆短状态在眉标里 → 口播不再重复播「今日开馆」；没有短状态时照旧播',
    !b9.items.some((i) => i.kind === 'store') && G9.buildBroadcast({ now: at(11, 1, 20), greeting: { line: '营业中' } }).items.some((i) => i.kind === 'store'))
  ok('H9 主标拆成问候词 + 昵称；访客为「欢迎来馆」；昵称 > 6 字两行',
    b9.word === '晚上好' && b9.nick === '令狐冲大哥' && b9.nickLong === false &&
    G9.buildBroadcast({ nick: '一二三四五六七', now: at(11, 1, 20) }).nickLong === true && G9.NICK_ONE_LINE === 6 &&
    G9.buildBroadcast({ now: at(11, 1, 20) }).nick === '' &&
    /<text class="home-greet-word">\{\{cast\.word\}\}，<\/text><text class="home-greet-nick">\{\{cast\.nick \|\| '欢迎来馆'\}\}<\/text>/.test(wxml) &&
    /class="home-greet-title \{\{cast\.nickLong \? 'is-two' : ''\}\}"/.test(wxml) && /\.home-greet-title\.is-two \.home-greet-word \{ display: block; \}/.test(wxss))
  ok('H9 开馆短状态可点去门店', /<text class="home-greet-open" wx:if="\{\{cast\.opening\}\}" bindtap="goToBooking"/.test(wxml))
  ok('H9 博物君关馆 / 开关未到：问候照常出，头像与口播都收起（fail-closed，不留 AI 入口）',
    /const guide = flags\.museumGuideOpen === true;/.test(js) && /if \(!guide\) cast\.items = \[\];/.test(js) && /cast\.guide = guide;/.test(js) &&
    /class="home-cast-seal is-\{\{guideStatus\.tone\}\}" wx:if="\{\{cast\.guide\}\}"/.test(wxml))
  // H10 博物君工作状态线（2026-12-01 产品负责人：头像外一圈动态线，红绿灯配色）
  const S = G9.guideStatusOf
  ok('H10 状态：额度未知 / 充足 = 绿在线；≤2 次或 ≤两成 = 琥珀「还可问 N 次」；0 = 朱红「明日再来」',
    S(null).tone === 'online' && S({ left: 10, cap: 20 }).tone === 'online' && S({ left: 2, cap: 20 }).tone === 'low' &&
    S({ left: 3, cap: 20 }).tone === 'low' && S({ left: 2, cap: 20 }).label === '还可问 2 次' &&
    S({ left: 0, cap: 20 }).tone === 'rest' && S({ left: 0, cap: 20 }).label === '明日再来')
  ok('H10 状态线接线：外圈静态淡环 + 旋转弧，琥珀转得慢、朱红不转；读屏带状态；减弱动效不转',
    /<view class="home-cast-ring" aria-hidden="true"><view class="home-cast-ring-arc"><\/view><\/view>/.test(wxml) &&
    /aria-label="打开博物君，\{\{guideStatus\.aria\}\}"/.test(wxml) &&
    /\.home-cast-ring-arc \{[^}]*border-top-color: #7FA97A;[^}]*animation: home-cast-orbit/.test(wxss) &&
    /\.home-cast-seal\.is-low \.home-cast-ring-arc \{[^}]*#D9A05B[^}]*animation-duration: 6s;/.test(wxss) &&
    /\.home-cast-seal\.is-rest \.home-cast-ring-arc \{ display: none; \}/.test(wxss) &&
    /prefers-reduced-motion: reduce\) \{\s*\.home-cast-ring-arc \{ animation: none; \}/.test(wxss) &&
    !/\.home-cast-ring[^{]*\{[^}]*box-shadow/.test(wxss))
  ok('H10 额度来源：先读博物君页留下的当日额度，再问云端 status（5 分钟一次，失败保持在线）；博物君页问完就记',
    /wx\.getStorageSync\('museum_guide_quota_v1'\)/.test(js) && /now - this\._guideAt < 300000/.test(js) &&
    /name: 'askMuseumGuide', data: \{ action: 'status' \}/.test(js) && /this\._castFlags = flags;\s*this\.refreshCast\(\);\s*this\.loadGuideStatus\(\);/.test(js) &&
    /rememberQuota\(q\) \{[\s\S]{0,200}wx\.setStorageSync\('museum_guide_quota_v1'/.test(read(P.guidePage)) &&
    (read(P.guidePage).match(/this\.rememberQuota\(/g) || []).length >= 2)
  // 性质小灯（2026-11-25 红绿灯口径）随条目走；页码点跟着轮播
  const G2 = loadCjsModule(P.cast, { transform })
  const b2 = G2.buildBroadcast({ nick: '阿', greeting: { line: '营业中' }, notices: ['公告'] })
  const toneOf = (kind) => (b2.items.find((x) => x.kind === kind) || {}).tone
  ok('H6 性质小灯：条目带 tone（开馆=open / 通知=notice / 博物=fact / 提示=tip），每条前一盏灯按 tone 分色',
    toneOf('store') === 'open' && toneOf('notice') === 'notice' && toneOf('fact') === 'fact' && toneOf('tip') === 'tip' &&
    /<view class="home-cast-lamp is-\{\{item\.tone\}\}" aria-hidden="true"><\/view>/.test(wxml) &&
    /\.home-cast-lamp\.is-open \{ background: #7FA97A; \}/.test(wxss) && /\.home-cast-lamp\.is-notice \{ background: #D9A05B; \}/.test(wxss))
  ok('H6 页码点跟着轮播：切换更新 castIndex、重排时归零',
    /bindchange="onCastSwiperChange"/.test(wxml) && /this\.setData\(\{ castIndex: i \}\)/.test(js) && /this\.setData\(\{ cast, castIndex: 0 \}\)/.test(js) &&
    /class="home-cast-pip \{\{index === castIndex \? 'is-on' : ''\}\}"/.test(wxml))
  ok('H4 点头像进博物君（开关关闭时不出、也不跳）',
    /<view class="home-cast-seal is-\{\{guideStatus\.tone\}\}" wx:if="\{\{cast\.guide\}\}" bindtap="onCastSealTap"/.test(wxml) &&
    /onCastSealTap\(\) \{[\s\S]{0,220}museumGuideOpen === false\) return/.test(js) &&
    /museum-guide\/index\?from=home/.test(js))
  ok('H4 点按走 onCastTap、可点条目带 ›（问答 / 门店 / 目标页三类都可点）',
    /bindtap="onCastTap"/.test(wxml) && /class="home-cast-go" wx:if="\{\{item\.q \|\| item\.store \|\| item\.path\}\}"/.test(wxml))
  ok('H4 回到首页重排（昵称 / 时段）', /onShow\(\) \{[\s\S]{0,400}this\.refreshCast\(\);/.test(js))
  ok('H4d 藏品室植物格 emoji 跟皮肤走：圣诞 🎄、平时 🍀，皮肤变化时只改这一格',
    /plantIcon\(\) \{[\s\S]{0,220}currentSkinId\(\) === 'christmas' \? '🎄' : '🍀'/.test(js) &&
    /icon: this\.plantIcon\(\)/.test(js) &&
    /subscribeSkin\(\(\) => this\.applyPlantIcon\(\)\)/.test(js) &&
    /if \(this\._unsubSkin\) \{ this\._unsubSkin\(\); this\._unsubSkin = null; \}/.test(js))
  ok('H4c 2027 年前撕页显示「月份 + 当天数字」，不再放「历」占位',
    /const LEAF_MONTHS = \['JAN'/.test(js) &&
    /if \(cst\.getFullYear\(\) < 2027\) \{[\s\S]{0,400}top: LEAF_MONTHS\[m\], big: String\(d\)/.test(js) &&
    !/if \(cst\.getFullYear\(\) < 2027\) \{[\s\S]{0,400}big: '历'/.test(js))
  ok('H4b 日签跨零点不重启也跟上（onShow 重算 calendarLeaf）', /onShow\(\) \{[\s\S]{0,900}const leaf = calendarLeaf\(\);\s*\n\s*if \(leaf\.aria !== this\.data\.calendarLeaf\.aria\) this\.setData\(\{ calendarLeaf: leaf \}\)/.test(js))
  ok('H4 门店状态到了重排', /homeGreeting: buildHomeGreeting\(store\),[\s\S]{0,120}this\.refreshCast\(\);/.test(js))
  ok('H4 开关到了重排（带通知与开馆状态）', /this\._castFlags = flags;\s*this\.refreshCast\(\);/.test(js) && /notices: flags\.museumGuideNotices,/.test(js) && /guideOpen: flags\.museumGuideOpen === true/.test(js))
  ok('H4 内容没变不 setData（不让轮播跳回第一条）', /if \(sig === this\._castSig\) return;/.test(js))
  ok('H4 昵称来自 resolvePrefillNickName', /nick: resolvePrefillNickName\(getApp\(\)\)/.test(js))
  ok('H4 开馆条走 goToBooking（门店开关在那里判）', /if \(item\.store\) \{ this\.goToBooking\(\); return; \}/.test(js))
  const castT = wxss.slice(wxss.indexOf('.home-cast-t {'), wxss.indexOf('}', wxss.indexOf('.home-cast-t {')))
  ok('H4 单行定高、不折行（轮播不跳）', /\.home-cast-swiper \{ height: 40rpx;/.test(wxss) && /white-space: nowrap;/.test(castT) && /text-overflow: ellipsis;/.test(castT))
  ok('H4 无框口播行：不套卡片底色 / 实心红印', !/#8E3B2E|--mat-seal\)/.test(wxss) && !/\.home-cast-rail \{[^}]*background:/.test(wxss))
  ok('H4 小程序端 / 超管页通知截断与云端同口径（22 字）', /\.slice\(0, 22\)\)\.slice\(0, 3\)/.test(read(P.flagsUtil)) && /const NOTICE_LEN = 22/.test(read(P.monView)))
  ok('H4 from=home 三端登记（页面白名单 / 云函数入口 / 超管报表标签）',
    /'workshop', 'home'\]\.indexOf\(options && options\.from\)/.test(read(P.guidePage)) &&
    /const ENTRY_SOURCES = \[[^\]]*'home'/.test(read(P.askFn)) && /home: '首页口播'/.test(read(P.monView)))
  const monWxml = read(P.monWxml)
  const monPage = read(P.monPage)
  ok('H4 超管页有口播编辑框与保存', /bindinput="onNoticeInput"/.test(monWxml) && /bindtap="onSaveNotices"/.test(monWxml) && /maxlength="\{\{noticeLen\}\}"/.test(monWxml))
  ok('H4 保存只提交非空条目、没改不提交', /if \(this\.data\.saving \|\| !this\.data\.noticeDirty\) return/.test(monPage) && /\.filter\(Boolean\) \}\)/.test(monPage))
  const avatarMod = loadCjsModule(P.avatar)
  const brassAvatar = avatarMod.avatarOf('#E0CFA3')
  ok('H5 口播印章用「科学家」头像（不是「博」字），颜色随印章铜金',
    /<view class="home-cast-seal[^"]*"[^>]*>\s*<view class="home-cast-ring"[\s\S]{0,120}<image class="home-cast-seal-icon" src="\{\{cast\.avatar\}\}"/.test(read(P.homeWxml)) &&
    /castAvatar: avatarOf\('#E0CFA3'\)/.test(read(P.homeJs)) && /cast\.avatar = this\.data\.castAvatar;/.test(read(P.homeJs)) &&
    // 2026-12-01：去外圈金线、头像铺满印章位（原 36rpx 太小）；2026-12-07 第三版：日历撕页居右，博物君 44rpx 头像领口播行
    /\.home-cast-seal-icon \{[^}]*width: 44rpx;/.test(read(P.homeWxss)) &&
    !/\.home-cast-seal \{[^}]*inset 0 0 0 1rpx/.test(read(P.homeWxss)) &&
    /^data:image\/svg\+xml/.test(brassAvatar) && decodeURIComponent(brassAvatar.split(',')[1] || '').includes('fill="#E0CFA3"') &&
    !/<view class="home-cast-seal[^"]*"[^>]*><text>博<\/text>/.test(read(P.homeWxml)))
  ok('H4 刷新报表不冲掉正在编辑的草稿', /if \(!this\.data\.noticeDirty\) patch\.noticeDrafts/.test(monPage))
  return fails
}

const INJECTIONS = [
  { name: '植物格写死圣诞树', file: P.homeJs, find: "currentSkinId() === 'christmas' ? '🎄' : '🍀'", replace: "'🎄'" },
  { name: '口播印章退回「博」字', file: P.homeWxml, find: '<image class="home-cast-seal-icon" src="{{cast.avatar}}" mode="aspectFit"></image>', replace: '<text>博</text>' },
  { name: '访客问候露出空昵称', file: P.cast, find: "${nick || '欢迎来馆'}", replace: '${nick}' },
  { name: '昵称不截断', file: P.cast, find: "return s.length > NICK_MAX ? s.slice(0, NICK_MAX) + '…' : s;", replace: 'return s;' },
  { name: '闭馆仍播通知', file: P.cast, find: '  if (open) {\n    (Array.isArray', replace: '  if (true) {\n    (Array.isArray' },
  { name: '闭馆仍带问题', file: P.cast, find: 'q: open && q ? q : \'\'', replace: "q: q || ''" },
  { name: '未读来信不提示', file: P.cast, find: "if (open && mailUnread > 0) {", replace: 'if (false) {' },
  { name: '券提示丢目标页', file: P.cast, find: "path: '/subpackages/business/coupons/index'", replace: "path: ''" },
  { name: '一知条数回落到 99', file: P.cast, find: "  { t: '蝌蚪用鳃呼吸，长成蛙后改用肺和皮肤', q: '青蛙小时候为什么生活在水里？' }\n", replace: '' },
  { name: '同日两条一知相同', file: P.cast, find: 'FACTS[(di + 5) % FACTS.length]', replace: 'FACTS[di % FACTS.length]' },
  { name: '点口播直接提问', file: P.cast, find: '?from=home&q=${encodeURIComponent(q)}', replace: '?from=home&auto=1&q=${encodeURIComponent(q)}' },
  { name: '一知写超长（会折行）', file: P.cast, find: "{ t: '大蓝闪蝶的蓝来自鳞片结构，不是色素'", replace: "{ t: '大蓝闪蝶的蓝来自鳞片上的微结构对光的干涉，不是色素'" },
  { name: '通知不设条数上限', file: P.monFn, find: '  if (out.length > NOTICE_MAX) return', replace: '  if (false) return' },
  { name: '首次写丢了通知', file: P.monFn, find: '    if (before.notices.length) keep.notices = before.notices\n', replace: '' },
  { name: '闭馆仍带出通知', file: P.flagsFn, find: '  if (!open || !doc || !Array.isArray(doc.notices)) return []', replace: '  if (!doc || !Array.isArray(doc.notices)) return []' },
  { name: '小程序端不归一通知', file: P.flagsUtil, find: ".filter((t) => typeof t === 'string' && t.trim())", replace: '' },
  { name: '回到首页不重排', file: P.homeJs, find: '    // 口播每次回到首页重排一次：昵称（刚登录 / 刚改名）与时段问候跟着变\n    this.refreshCast();\n', replace: '' },
  { name: '每次都 setData', file: P.homeJs, find: 'if (sig === this._castSig) return;', replace: '' },
  { name: '开馆灯变提示色', file: P.cast, find: "const TONE_OF_KIND = { store: 'open'", replace: "const TONE_OF_KIND = { store: 'tip'" },
  { name: '口播文案折行', file: P.homeWxss, find: '  overflow: hidden;\n  white-space: nowrap;\n  text-overflow: ellipsis;\n}\n.home-cast-go', replace: '  overflow: hidden;\n}\n.home-cast-go' },
  { name: '头像不可点', file: P.homeWxml, find: 'wx:if="{{cast.guide}}" bindtap="onCastSealTap"', replace: 'wx:if="{{cast.guide}}"' },
  { name: '口播行改回 flex 无宽', file: P.homeWxss, find: '.home-cast-rail-line { flex: 1; min-width: 0; display: block; }', replace: '.home-cast-rail-line { display: flex; }' },
  { name: '口播又叠回头图', file: P.homeWxml, find: '<view class="hero-top-fade" aria-hidden="true"></view>', replace: '<view class="hero-cast-line"><template is="home-cast-line" data="{{cast}}" /></view>' },
  { name: '口播行套回卡片底色', file: P.homeWxss, find: '  border-top: 1rpx solid rgba(196, 167, 108, 0.18);\n}', replace: '  border-top: 1rpx solid rgba(196, 167, 108, 0.18);\n  background: rgba(196, 167, 108, 0.1);\n}' },
  { name: '头图标题回到一行撑出屏外', file: P.homeWxss, find: '  -webkit-line-clamp: 2;\n  overflow: hidden;\n}', replace: '  overflow: hidden;\n}' },
  { name: '首屏回到大搜索框', file: P.homeWxml, find: "{{isScrolled ? '搜索藏品、文章' : '搜索'}}", replace: '搜索藏品…' },
  { name: '口播又重复播开馆', file: P.cast, find: "if (line && !opening) push('store'", replace: "if (line) push('store'" },
  { name: '长昵称不分两行', file: P.cast, find: 'nickLong: nick.length > NICK_ONE_LINE,', replace: 'nickLong: false,' },
  { name: '关馆连问候也没了', file: P.homeWxml, find: '<view class="home-greet" wx:if="{{cast.hello}}">', replace: '<view class="home-greet" wx:if="{{cast.hello && cast.guide}}">' },
  { name: '开关未到就露头像（fail-open）', file: P.homeJs, find: 'const guide = flags.museumGuideOpen === true;', replace: 'const guide = flags.museumGuideOpen !== false;' },
  { name: '关馆仍留头像', file: P.homeWxml, find: 'class="home-cast-seal is-{{guideStatus.tone}}" wx:if="{{cast.guide}}"', replace: 'class="home-cast-seal is-{{guideStatus.tone}}"' },
  { name: '额度用完仍显示在线', file: P.cast, find: "if (left <= 0) return { tone: 'rest'", replace: "if (left < 0) return { tone: 'rest'" },
  { name: '休息时状态线还在转', file: P.homeWxss, find: '.home-cast-seal.is-rest .home-cast-ring-arc { display: none; }', replace: '.home-cast-seal.is-rest .home-cast-ring-arc { opacity: 0.5; }' },
  { name: '状态线减弱动效仍转', file: P.homeWxss, find: '  .home-cast-ring-arc { animation: none; }\n', replace: '' },
  { name: '博物君页问完不记额度', file: P.guidePage, find: '    this.rememberQuota(reply.quota)\n', replace: '' },
  { name: '状态每次都打云函数', file: P.homeJs, find: 'if (this._guideAt && now - this._guideAt < 300000) return Promise.resolve();', replace: '' },
  { name: '页码点不跟轮播', file: P.homeJs, find: 'this.setData({ castIndex: i });', replace: '' },
  { name: '通知放宽到 36 字', file: P.monFn, find: 'const NOTICE_LEN = 22', replace: 'const NOTICE_LEN = 36' },
  { name: '入口没登记 home', file: P.askFn, find: "'workshop', 'home', 'direct'", replace: "'workshop', 'direct'" },
  { name: '刷新冲掉草稿', file: P.monPage, find: 'if (!this.data.noticeDirty) patch.noticeDrafts', replace: 'patch.noticeDrafts' }
]

if (process.argv.includes('--selftest')) {
  const base = await runChecks()
  if (base.length) { console.error('✗ 自检前提：真源须先通过\n  - ' + base.join('\n  - ')); process.exit(1) }
  let bad = 0
  for (const inj of INJECTIONS) {
    INJECT = inj
    let res
    try { res = await runChecks() } catch (e) { res = ['抛错：' + e.message] }
    INJECT = null
    if (res.length && /注入锚点失效/.test(res[0])) { bad++; console.log(`✗ 注入「${inj.name}」→ 锚点失效（注入未发生）`) }
    else if (res.length) console.log(`✓ 注入「${inj.name}」→ 检出（${res[0]}）`)
    else { bad++; console.log(`✗ 注入「${inj.name}」→ 未检出`) }
  }
  if (bad) { console.error(`✗ 自检失败：${bad} 条注入未检出 / 锚点失效`); process.exit(1) }
  console.log(`✓ 自检通过：${INJECTIONS.length} 条注入全部检出（内存副本，不写盘）`)
} else {
  const fails = await runChecks()
  if (fails.length) { console.error('✗ test:home-broadcast 失败：\n  - ' + fails.join('\n  - ')); process.exit(1) }
  console.log('✓ test:home-broadcast：首页博物君口播通过（纯函数 / 超管写入 / 只读带出 / 接线）')
}
