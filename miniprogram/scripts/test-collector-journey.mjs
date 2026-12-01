#!/usr/bin/env node
/**
 * test:collector-journey —— 藏家成长线（2026-11-30 全局扫描审计 J）
 *
 * 断言：
 *   J1 六站顺序固定（鉴定 → 图鉴 → 博物君 → 成就 → 入藏 → 到店）；下一步 = 第一站没走完的；称号随完成比例单调不降
 *   J2 AI 鉴定 / 博物君关闭时整站不下发，下一步永不指向已关闭的站；取数失败兜底（emptyJourney）按关处理
 *   J3 六站走完 → 下一步引导继续点亮图鉴（剩余页数）；图鉴全亮 → complete
 *   J4 每一站与下一步的地址都是 app.json 里真实存在的页面（tab 页用 switchTab）
 *   J5 getUserAchievements：开关缺字段按关（!== true）、view=journey 只回 journey、完整出参与空出参都带 journey；
 *      「探索」「社交」成就改数 product_view / identify_share_*（旧 action 现网无人上报）
 *   J6 组件：无数据整块不渲染、只用描边按钮、无原生弹窗、feature 与 extra 两份逐字一致
 *   J7 藏家护照（2026-12-01）：每站带 stamp=st-<key>、盖戳日（北京时间 MM·DD，未走完无日期，博物君按 day=YYYYMMDD）；
 *      云函数取「首次到达」只读既有字段（created_at / unlockedAt / day / verifiedAt / visitAt / 最早有效订单）；
 *      六枚站点邮戳图在主包且 ≤16 KiB、Postmark 认得 st-*；新盖一枚只和本机已见过的比，第一次见护照不补庆祝；
 *      「我的」入口 = 会员卡背面（同源同缓存、翻到背面才取数）
 *
 * 用法：node miniprogram/scripts/test-collector-journey.mjs [--selftest]
 * 自检：对真源做内存注入（不写盘），每条都必须被检出。
 */
import { readFileSync, existsSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'

const MP = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const P = {
  userWxml: 'pages/user/index.wxml',
  userJson: 'pages/user/index.json',
  cardWxss: 'subpackages/plays/components/UserVipCard/index.wxss',
  cardWxml: 'subpackages/plays/components/UserVipCard/index.wxml',
  cardJs: 'subpackages/plays/components/UserVipCard/index.js',
  pmJs: 'components/Postmark/index.js',
  journey: 'cloudfunctions/getUserAchievements/collectorJourney.js',
  index: 'cloudfunctions/getUserAchievements/index.js',
  appJson: 'app.json',
  cjJs: 'subpackages/feature/components/CollectorJourney/index.js',
  cjWxml: 'subpackages/feature/components/CollectorJourney/index.wxml',
  cjWxss: 'subpackages/feature/components/CollectorJourney/index.wxss',
  cjJsX: 'subpackages/extra/components/CollectorJourney/index.js',
  cjWxmlX: 'subpackages/extra/components/CollectorJourney/index.wxml',
  cjWxssX: 'subpackages/extra/components/CollectorJourney/index.wxss',
}
const SRC = Object.fromEntries(Object.entries(P).map(([k, p]) => [k, readFileSync(join(MP, p), 'utf8')]))

function load(src) {
  const module = { exports: {} }
  vm.runInNewContext(src, { module, exports: module.exports, require: () => ({}), Date, Number, String, Math })
  return module.exports
}

function pagesOf(appJsonSrc) {
  const j = JSON.parse(appJsonSrc)
  const set = new Set(j.pages.map((p) => '/' + p))
  ;(j.subpackages || j.subPackages || []).forEach((s) => s.pages.forEach((p) => set.add(`/${s.root}/${p}`)))
  const tabs = new Set(((j.tabBar && j.tabBar.list) || []).map((t) => '/' + t.pagePath))
  return { set, tabs }
}

function check(src) {
  const e = []
  let J
  try { J = load(src.journey) } catch (err) { return [`collectorJourney.js 无法加载：${err.message}`] }
  const order = ['identify', 'atlas', 'guide', 'badge', 'collect', 'visit']
  const full = J.buildJourney({})
  if (full.stages.map((s) => s.key).join() !== order.join()) e.push(`J1 站点顺序不对：${full.stages.map((s) => s.key).join()}`)
  if (full.next.key !== 'identify') e.push('J1 全新用户的下一步应是鉴定')
  const mid = J.buildJourney({ identifyCount: 3, atlasCount: 2, guideCount: 0, badgeCount: 5, orderCount: 1 })
  if (mid.next.key !== 'guide') e.push(`J1 下一步应为第一站未走完的（博物君），实为 ${mid.next.key}`)
  if (mid.doneCount !== 4) e.push(`J1 完成站数错误：${mid.doneCount}`)
  let prev = -1
  for (let k = 0; k <= 6; k++) {
    const m = {}
    ;['identifyCount', 'atlasCount', 'guideCount', 'badgeCount', 'orderCount', 'visitCount'].slice(0, k).forEach((f) => { m[f] = 99 })
    const r = J.buildJourney(m)
    const idx = J.RANKS.indexOf(r.rank)
    if (idx < prev) e.push(`J1 称号随完成站数回退：${k} 站 → ${r.rank}`)
    prev = idx
  }
  if (J.buildJourney({ badgeCount: 2, identifyCount: 1, atlasCount: 1, guideCount: 1 }).stages.find((s) => s.key === 'badge').done) e.push('J1 成就站门槛应为 3 枚')

  const shut = J.buildJourney({ closed: { identify: true, guide: true } })
  if (shut.stages.some((s) => s.key === 'identify' || s.key === 'guide')) e.push('J2 关闭的 AI 站仍被下发')
  if (['identify', 'guide'].includes(shut.next.key)) e.push('J2 下一步指向已关闭的站')
  const empty = J.emptyJourney()
  if (empty.stages.some((s) => s.key === 'identify' || s.key === 'guide')) e.push('J2 兜底 journey 未按关处理 AI 两站')

  const all = J.buildJourney({ identifyCount: 1, atlasCount: 12, guideCount: 1, badgeCount: 3, orderCount: 1, visitCount: 1 })
  if (!(all.next.key === 'atlas_more' && /188/.test(all.next.hint))) e.push(`J3 六站走完后应引导继续点亮图鉴（剩 188 页），实为 ${all.next.key} / ${all.next.hint}`)
  if (all.rank !== J.RANKS[J.RANKS.length - 1]) e.push('J3 六站走完应为最高称号')
  const done = J.buildJourney({ identifyCount: 1, atlasCount: 200, guideCount: 1, badgeCount: 3, orderCount: 1, visitCount: 1 })
  if (done.next.key !== 'complete') e.push('J3 图鉴全亮应为 complete')

  const { set, tabs } = pagesOf(src.appJson)
  const targets = full.stages.map((s) => [s.key, s.url, s.navType]).concat([[all.next.key, all.next.url, all.next.navType], [done.next.key, done.next.url, done.next.navType]])
  for (const [k, url, nav] of targets) {
    const path = String(url || '').split('?')[0]
    if (!set.has(path)) e.push(`J4 ${k} 去往的页面不存在：${path}`)
    if (tabs.has(path) !== (nav === 'tab')) e.push(`J4 ${k} 的跳转方式与页面类型不符（tab 页须 switchTab）`)
  }

  const idx = src.index
  if (!/closed: \{ identify: flagDoc\.showAiIdentify !== true, guide: flagDoc\.museumGuideOpen !== true \}/.test(idx)) e.push('J5 开关须缺字段按关（!== true）')
  if (!/if \(event && event\.view === 'journey'\) \{\s*return \{ success: true, data: \{ journey \} \};/.test(idx)) e.push('J5 view=journey 须只回 journey')
  if (!/data: \{\s*journey,\s*achievements:/.test(idx)) e.push('J5 完整出参缺 journey')
  if (!/function emptyPayload\(\) \{\s*return \{\s*journey: emptyJourney\(\),/.test(idx)) e.push('J5 空出参缺 journey')
  if (!/stats\.viewCount = await safeCount\('user_behaviors', \{ userId, action: _\.in\(\['view', 'product_view'\]\) \}\)/.test(idx)) e.push('J5 浏览成就仍只数旧 action view')
  if (!/stats\.shareCount = await safeCount\('user_behaviors', \{ userId, action: _\.in\(\['share', 'identify_share_poster', 'identify_share_link'\]\) \}\)/.test(idx)) e.push('J5 分享成就仍只数旧 action share')

  if (!/^<!--[^\n]*-->\n<block wx:if="\{\{j && j\.stages && j\.stages\.length\}\}">/.test(src.cjWxml)) e.push('J6 无数据时须整块不渲染')
  if (/\bprimary\b|is-primary/.test(src.cjWxml)) e.push('J6 组件内不得用实心主按钮（一屏一个主行动留给页面）')
  if (/wx\.show(Modal|ActionSheet)/.test(src.cjJs)) e.push('J6 组件内不得用原生弹窗')
  if (src.cjJs !== src.cjJsX || src.cjWxml !== src.cjWxmlX || src.cjWxss !== src.cjWxssX) e.push('J6 feature 与 extra 两份组件不一致')
  // J7 藏家护照
  const dated = J.buildJourney({ identifyCount: 1, atlasCount: 1, guideCount: 1, badgeCount: 1, orderCount: 1,
    firstAt: { identify: Date.UTC(2026, 9, 27, 17, 0), atlas: '2026-11-02T00:30:00+08:00', guide: '20261103', badge: Date.UTC(2026, 0, 1), collect: null } })
  const by = new Proxy(Object.fromEntries(dated.stages.map((x) => [x.key, x])), { get: (t, k) => t[k] || {} })
  if (dated.stages.some((x) => x.stamp !== `st-${x.key}`)) e.push('J7 站点 stamp 不是 st-<key>')
  if (by.identify.date !== '10·28') e.push(`J7 盖戳日未按北京时间（应 10·28，实 ${by.identify.date}）`)
  if (by.atlas.date !== '11·02' || by.atlas.dateFull !== '2026.11.02') e.push(`J7 图鉴盖戳日不对（${by.atlas.date} / ${by.atlas.dateFull}）`)
  if (by.guide.date !== '11·03') e.push(`J7 博物君 day=YYYYMMDD 未解析（${by.guide.date}）`)
  if (by.badge.date !== '') e.push('J7 未走完的站不应有盖戳日')
  if (by.collect.date !== '') e.push('J7 无时间的站应无盖戳日')
  const idx2 = src.index
  for (const f of ["'identification_records', { _openid: userId }, 'created_at'", "'user_atlas', { _openid: userId }, 'unlockedAt'", "'museum_guide_usage', { openid: userId }, 'day'", "'verifiedAt'", "'visitAt'", 'collect: stats.firstOrderAt']) {
    if (!idx2.includes(f)) e.push(`J7 云函数首次到达取数缺 ${f}`)
  }
  if (!/firstAt: stats\.journeyFirstAt/.test(idx2)) e.push('J7 buildJourney 未传 firstAt')
  for (const k of ['identify', 'atlas', 'guide', 'badge', 'collect', 'visit']) {
    const f = join(MP, 'assets/postmarks', `st-${k}.png`)
    if (!existsSync(f)) e.push(`J7 缺站点邮戳图 st-${k}.png`)
    else if (statSync(f).size > 16 * 1024) e.push(`J7 st-${k}.png 超过 16 KiB`)
    if (!src.pmJs.includes(`'st-${k}': true`)) e.push(`J7 Postmark 不认 st-${k}`)
  }
  if (!/if \(!seen\) return \[\]/.test(src.cjJs)) e.push('J7 第一次见护照不应补庆祝')
  if (!/track\('user_journey_milestone'/.test(src.cjJs)) e.push('J7 新盖一枚未埋点')
  if (!/<post-mark wx:if="\{\{item\.done\}\}" kind="\{\{item\.stamp\}\}"/.test(src.cjWxml)) e.push('J7 护照格未用站点邮戳')
  // J9 下一站不指回当前页（2026-12-01 真机：山海图鉴页「继续点亮图鉴」→ 死循环）
  {
    let resolveNext = null
    try {
      const m = { exports: {} }
      vm.runInNewContext(src.cjJs, { module: m, exports: m.exports, Component: () => {}, wx: {}, getCurrentPages: () => [], require: () => ({}), Date, Math, Number, String, Object, Array, setTimeout })
      resolveNext = m.exports.resolveNext
    } catch (err) { e.push('J9 组件无法加载：' + err.message) }
    if (typeof resolveNext !== 'function') e.push('J9 缺 resolveNext')
    else {
      const allDone = J.buildJourney({ identifyCount: 1, atlasCount: 5, guideCount: 1, badgeCount: 3, orderCount: 1, visitCount: 1 })
      const onAtlas = resolveNext(allDone, '/subpackages/feature/collection/index')
      if (!onAtlas || onAtlas.url.split('?')[0] === '/subpackages/feature/collection/index') e.push('J9 图鉴页的下一站仍指回图鉴页')
      const half = J.buildJourney({ identifyCount: 1 })
      const onAtlas2 = resolveNext(half, '/subpackages/feature/collection/index')
      if (!onAtlas2 || onAtlas2.key !== 'guide') e.push(`J9 图鉴页应跳过「点亮图鉴」改指下一站（博物君），实为 ${onAtlas2 && onAtlas2.key}`)
      const onPassport = resolveNext(allDone, '/subpackages/extra/user/achievements/index')
      if (onPassport && onPassport.url.split('?')[0] === '/subpackages/extra/user/achievements/index') e.push('J9 护照页的下一站指回护照页')
      if (!/if \(samePage\(url, currentRoute\(\)\)\) return/.test(src.cjJs)) e.push('J9 _go 未拦截去往当前页')
    }
  }
  // J8 紧凑行两层（2026-12-01 真机反馈「文字挤在一起」）：称号与进度一层、下一站独占一层且可截断；新盖一枚不重复下一站
  {
    const top = (src.cjWxml.match(/<view\s+class="cj-compact-top"[\s\S]*?\n    <\/view>/) || [''])[0]
    if (!top) e.push('J8 紧凑行缺上层 cj-compact-top')
    if (/cj-compact-next/.test(top)) e.push('J8 下一站又挤回称号那一层')
    if (!/<view class="cj-compact-next"/.test(src.cjWxml)) e.push('J8 缺独占一行的下一站')
    const css = src.cjWxss.replace(/\/\*[\s\S]*?\*\//g, '')
    if (!/\.cj-compact-title \{[^}]*flex: 1;[^}]*min-width: 0;[^}]*text-overflow: ellipsis;/.test(css)) e.push('J8 下一站标题未占满剩余宽度并可截断')
    if (!/\.cj-compact-next \{[^}]*border-top:/.test(css)) e.push('J8 两层之间缺分隔')
    const mile = (src.cjWxml.match(/<view wx:if="\{\{milestone\}\}" class="cj-mile"[\s\S]*?\n    <\/view>/) || [''])[0]
    if (/j\.next\.title/.test(mile)) e.push('J8 新盖一枚又重复了下一站')
  }
  // 「我的」入口 = 会员卡背面（2026-12-01 产品负责人点名「会员卡翻面即藏家护照」）：与护照同源同缓存、翻到背面才取数
  if (!/<text class="cb-title">藏家护照<\/text>/.test(src.cardWxml)) e.push('J7 会员卡背面不是藏家护照')
  if (!/class="cb-pp-stamp ink-\{\{item\.key\}\}" src="\/assets\/postmarks\/st-\{\{item\.key\}\}-mini\.png"/.test(src.cardWxml)) e.push('J7 卡背未用站点小邮戳（-mini：图标放大居中）')
  for (const k of ['identify', 'atlas', 'guide', 'badge', 'collect', 'visit']) {
    if (!existsSync(join(MP, 'assets/postmarks', `st-${k}-mini.png`))) e.push(`J7 缺卡背小邮戳 st-${k}-mini.png`)
  }
  if (!/const PASSPORT_CACHE_KEY = 'collector_journey_v1'/.test(src.cardJs) || !/view: 'journey'/.test(src.cardJs)) e.push('J7 卡背护照与成长线不同源 / 不同缓存')
  if (!/cardFlipped: function \(flipped\) \{\s*if \(!flipped\) return;/.test(src.cardJs)) e.push('J7 卡背应翻到背面才取数')
  // 主入口与翻面提示（2026-12-01 产品负责人：卡背没有提示、又没了主入口 → 没人发现）
  let uj = {}
  try { uj = JSON.parse(src.userJson) } catch { e.push('J7 我的页 json 不合法') }
  if ((uj.usingComponents || {})['collector-journey'] !== '/subpackages/feature/components/CollectorJourney/index' || (uj.componentPlaceholder || {})['collector-journey'] !== 'view') e.push('J7 我的页缺护照主入口（异步挂载）')
  const iJ = src.userWxml.indexOf('<collector-journey'), iSvc = src.userWxml.indexOf('<!-- 3. 馆藏与服务')
  if (iJ < 0 || iSvc < 0 || iJ > iSvc) e.push('J7 护照主入口应在「馆藏与内容」之上')
  // 2026-12-01 方案 C「印章进度」：入口直接露出护照邮戳（已盖上色 / 未盖去色）+「藏家护照 n / 6」，点一下翻面
  if (!/class="pp-entry \{\{flipHint \? 'is-hint' : ''\}\}"[\s\S]{0,200}catchtap="onToggleFlip"/.test(src.cardWxml)) e.push('J7 卡面缺藏家护照入口（印章进度）')
  if (!/class="pp-entry-slot \{\{item\.done \? 'is-done' : ''\}\}" wx:for="\{\{passport\.stages\}\}"/.test(src.cardWxml) || !/src="\/assets\/postmarks\/st-\{\{item\.key\}\}-mini\.png"[^>]*binderror="onPassportArtError"/.test(src.cardWxml)) e.push('J7 入口邮戳应与卡背同源、图坏有兜底')
  if (!/\{\{passport \? passport\.doneCount \+ ' \/ ' \+ passport\.total : 'FLIP'\}\} ›/.test(src.cardWxml)) e.push('J7 入口缺「n / 6」进度（没数据时退回 FLIP）')
  if (!/\.pp-entry-stamp \{[^}]*filter: grayscale\(1\)/.test(src.cardWxss) || !/\.pp-entry-slot\.is-done \.pp-entry-stamp \{ filter: none; opacity: 1; \}/.test(src.cardWxss)) e.push('J7 入口未盖的邮戳应去色、已盖的上色')
  if (!/\.pp-entry\.is-hint \.pp-entry-slot\.is-done \{ animation: ppLand/.test(src.cardWxss) || !/prefers-reduced-motion: reduce\) \{\s*\.pp-entry\.is-hint \.pp-entry-slot\.is-done \{ animation: none; \}/.test(src.cardWxss)) e.push('J7 入口缺落印提示动画 / 减弱动效分支')
  if (!/if \(!this\.properties\.cardGuest && \(!c \|\| Date\.now\(\) - c\.at > PASSPORT_FRONT_TTL_MS\)\) this\.loadPassport\(\);/.test(src.cardJs)) e.push('J7 正面入口缺数据：应先读缓存、过期后台取（信封态不取）')
  if (!/wx\.setStorageSync\(FLIP_SEEN_KEY/.test(src.cardJs)) e.push('J7 翻过一次后提示动画应停止（本机记住）')
  // J10 继续探索（2026-12-01 产品负责人：AI 识别 / 博物君 / 到店 要形成动线）
  {
    const full = J.buildJourney({ identifyCount: 4, atlasCount: 20, guideCount: 3, badgeCount: 5, orderCount: 2, visitCount: 2 })
    const keys = (full.revisit || []).map((x) => x.key)
    if (keys.join(',') !== 'identify,guide,visit') e.push(`J10 继续探索应含鉴定/博物君/到店，实为 ${keys.join(',')}`)
    const idt = (full.revisit || []).find((x) => x.key === 'identify')
    if (!idt || !/^\d+ 次鉴定$/.test(idt.meta) || idt.url.indexOf('/subpackages/feature/identify/index') !== 0) e.push('J10 鉴定动线缺计数或地址不对')
    const gd = (full.revisit || []).find((x) => x.key === 'guide')
    if (!gd || gd.url.indexOf('/subpackages/feature/museum-guide/index') !== 0) e.push('J10 博物君动线地址不对')
    const vs = (full.revisit || []).find((x) => x.key === 'visit')
    if (!vs || vs.url.indexOf('/subpackages/business/booking/index') !== 0) e.push('J10 到店动线地址不对')
    // 开关关闭的模块不得出现在动线里
    const closed = J.buildJourney({ identifyCount: 4, guideCount: 3, visitCount: 2, closed: { identify: true } })
    if ((closed.revisit || []).some((x) => x.key === 'identify')) e.push('J10 AI 关闭后鉴定仍在动线里')
    // 没走过的站不进动线（避免老用户看到「0 次」的空入口）
    const fresh = J.buildJourney({ identifyCount: 0, guideCount: 0, visitCount: 0 })
    if ((fresh.revisit || []).length) e.push('J10 一次都没走过的站不应进动线')
    if (!/class="cj-more"/.test(src.cjWxml) || !/onRevisit/.test(src.cjJs)) e.push('J10 组件未渲染继续探索 / 未接点击')
  }
  // J11 开关一致性（2026-12-01 产品负责人：AI / 博物君关闭后护照里不得再保留入口）
  // 客户端三处（feature / extra / 会员卡背）都要在渲染前按开关再裁一次缓存数据。
  {
    const gateSrc = (f) => {
      const m = f.match(/function (gateByFlags|gatePassport) \(j\)[\s\S]*?\n}/)
      return m ? m[0] : ''
    }
    for (const [f, label] of [[src.cjJs, 'feature'], [src.cjJsX, 'extra'], [src.cardJs, '会员卡背面']]) {
      const g = gateSrc(f)
      if (!g) { e.push(`J11 ${label} 未接入开关门禁`); continue }
      if (!/flags\.showAiIdentify !== true/.test(g) || !/flags\.museumGuideOpen !== true/.test(g)) e.push(`J11 ${label} 门禁没按 fail-closed 判两个开关`)
      if (!/closed\[s\.key\]/.test(g) || !/closed\[it\.key\]/.test(g)) e.push(`J11 ${label} 门禁没同时裁站点与继续探索`)
      if (!/closed\[next\.key\]/.test(g)) e.push(`J11 ${label} 门禁没处理「下一站」指向已关闭站`)
    }
    // 只有函数不够，渲染路径必须真调用（缓存先渲染 / 取数成功 两条都要过门禁）
    for (const [f, label] of [[src.cjJs, 'feature'], [src.cjJsX, 'extra']]) {
      if (!/raw = gateByFlags\(raw\)/.test(f)) e.push(`J11 ${label} 渲染前没调用 gateByFlags`)
    }
    if ((src.cardJs.match(/gatePassport\(/g) || []).length < 3) e.push('J11 会员卡背面有渲染路径（缓存 / 取数）没过 gatePassport')
  }
  return e
}

function main() {
  if (process.argv.includes('--selftest')) {
    const base = check(SRC)
    if (base.length) { console.error('✗ 自检前提失败\n  - ' + base.join('\n  - ')); process.exit(1) }
    const cases = [
      ['站点顺序被调换', { journey: SRC.journey.replace("key: 'guide',", "key: 'guideX',") }],
      ['下一步取最后一站未完成的', { journey: SRC.journey.replace('const firstOpen = stages.find((s) => !s.done) || null', 'const firstOpen = stages.slice().reverse().find((s) => !s.done) || null') }],
      ['关闭的站仍下发', { journey: SRC.journey.replace("const openStages = STAGES.filter((s) => !(closed[s.key] === true))", 'const openStages = STAGES') }],
      ['兜底不按关处理', { journey: SRC.journey.replace('return buildJourney({ closed: { identify: true, guide: true } })', 'return buildJourney({})') }],
      ['成就门槛改成 1', { journey: SRC.journey.replace("unit: '枚',\n    target: 3,", "unit: '枚',\n    target: 1,") }],
      ['入藏站去往不存在的页面', { journey: SRC.journey.replace("url: '/pages/category/index',", "url: '/pages/mall/index',") }],
      ['tab 页改用 navigateTo', { journey: SRC.journey.replace("    type: 'tab'\n", '') }],
      ['走完六站不再给下一步', { journey: SRC.journey.replace("key: 'atlas_more',", "key: 'complete',") }],
      ['开关缺字段按开', { index: SRC.index.replace('flagDoc.showAiIdentify !== true', 'flagDoc.showAiIdentify === false') }],
      ['完整出参漏了 journey', { index: SRC.index.replace(/data: \{\s*journey,\s*achievements:/, 'data: {\n        achievements:') }],
      ['浏览成就回到只数 view', { index: SRC.index.replace("action: _.in(['view', 'product_view'])", "action: 'view'") }],
      ['组件无数据也渲染', { cjWxml: SRC.cjWxml.replace('<block wx:if="{{j && j.stages && j.stages.length}}">', '<block>'), cjWxmlX: SRC.cjWxmlX.replace('<block wx:if="{{j && j.stages && j.stages.length}}">', '<block>') }],
      ['组件用了实心主按钮', { cjWxml: SRC.cjWxml.replace('class="cj-btn"', 'class="cj-btn primary"'), cjWxmlX: SRC.cjWxmlX.replace('class="cj-btn"', 'class="cj-btn primary"') }],
      ['盖戳日改成 UTC', { journey: SRC.journey.replace('const d = new Date(ms + 8 * 3600 * 1000)', 'const d = new Date(ms)') }],
      ['第一次见护照就庆祝', { cjJs: SRC.cjJs.replace('if (!seen) return []', 'if (!seen) seen = []'), cjJsX: SRC.cjJsX.replace('if (!seen) return []', 'if (!seen) seen = []') }],
      ['下一站挤回称号行', { cjWxml: SRC.cjWxml.replace('        <text class="cj-compact-count">{{j.doneCount}} / {{j.total}}</text>', '        <text class="cj-compact-count">{{j.doneCount}} / {{j.total}}</text><view class="cj-compact-next"></view>'), cjWxmlX: SRC.cjWxmlX.replace('        <text class="cj-compact-count">{{j.doneCount}} / {{j.total}}</text>', '        <text class="cj-compact-count">{{j.doneCount}} / {{j.total}}</text><view class="cj-compact-next"></view>') }],
      ['新盖一枚重复下一站', { cjWxml: SRC.cjWxml.replace('<text class="cj-mile-next">护照第 {{j.doneCount}} 枚', '<text class="cj-mile-next">{{j.next.title}} 护照第 {{j.doneCount}} 枚'), cjWxmlX: SRC.cjWxmlX.replace('<text class="cj-mile-next">护照第 {{j.doneCount}} 枚', '<text class="cj-mile-next">{{j.next.title}} 护照第 {{j.doneCount}} 枚') }],
      ['下一站可指回当前页', { cjJs: SRC.cjJs.replace('if (next && !samePage(next.url, route)) return next', 'if (next) return next'), cjJsX: SRC.cjJsX.replace('if (next && !samePage(next.url, route)) return next', 'if (next) return next') }],
      ['去掉我的页主入口', { userWxml: SRC.userWxml.replace('<collector-journey', '<view-x') }],
      ['入口没盖的也上色', { cardWxss: SRC.cardWxss.replace('.pp-entry-stamp { width: 100%; height: 100%; display: block; filter: grayscale(1) brightness(0.75); opacity: 0.5; }', '.pp-entry-stamp { width: 100%; height: 100%; display: block; }') }],
      ['入口丢了进度数', { cardWxml: SRC.cardWxml.replace("{{passport ? passport.doneCount + ' / ' + passport.total : 'FLIP'}} ›", 'FLIP ›') }],
      ['正面入口不取数据', { cardJs: SRC.cardJs.replace('if (!this.properties.cardGuest && (!c || Date.now() - c.at > PASSPORT_FRONT_TTL_MS)) this.loadPassport();', '') }],
      ['翻面签不再提示', { cardWxss: SRC.cardWxss.replace('.pp-entry.is-hint .pp-entry-slot.is-done { animation: ppLand', '.pp-entry.is-hint .pp-entry-slot.is-done { x: ppLand') }],
      ['卡背换回大邮戳', { cardWxml: SRC.cardWxml.replace('class="cb-pp-stamp ink-{{item.key}}" src="/assets/postmarks/st-{{item.key}}-mini.png"', 'class="cb-pp-stamp ink-{{item.key}}" src="/assets/postmarks/st-{{item.key}}.png"') }],
      ['卡背回到藏家铭牌', { cardWxml: SRC.cardWxml.replace('<text class="cb-title">藏家护照</text>', '<text class="cb-title">藏家铭牌</text>') }],
      ['卡背换了缓存键', { cardJs: SRC.cardJs.replace("const PASSPORT_CACHE_KEY = 'collector_journey_v1'", "const PASSPORT_CACHE_KEY = 'card_passport'") }],
      ['云函数漏传 firstAt', { index: SRC.index.replace('firstAt: stats.journeyFirstAt', 'firstAt: {}') }],
      ['继续探索去掉鉴定', { journey: SRC.journey.replace("{ key: 'identify', label: '再拍一件', hint: '拍一张没鉴定过的标本', cta: '去鉴定' },", '') }],
      ['关闭模块仍进动线', { journey: SRC.journey.replace(".filter((it) => openStages.some((st) => st.key === it.key) && counts[it.key] > 0)", '.filter((it) => counts[it.key] > 0)') }],
      ['护照未接开关门禁', { cjJs: SRC.cjJs.replace("raw = gateByFlags(raw)", 'raw = raw'), cjJsX: SRC.cjJsX.replace("raw = gateByFlags(raw)", 'raw = raw') }],
      ['卡背未接开关门禁', { cardJs: SRC.cardJs.replace('const gated = gatePassport(j);', 'const gated = j;') }],
      ['门禁不裁继续探索', { cjJs: SRC.cjJs.replace("revisit: (j.revisit || []).filter((it) => it && !closed[it.key])", 'revisit: j.revisit'), cjJsX: SRC.cjJsX.replace("revisit: (j.revisit || []).filter((it) => it && !closed[it.key])", 'revisit: j.revisit') }],
      ['组件不渲染继续探索', { cjWxml: SRC.cjWxml.replace('class="cj-more"', 'class="cj-more-x"'), cjWxmlX: SRC.cjWxmlX.replace('class="cj-more"', 'class="cj-more-x"') }],
      ['extra 副本漂移', { cjWxssX: SRC.cjWxssX.replace('.cj-press { opacity: 0.72; }', '.cj-press { opacity: 0.6; }') }],
    ]
    let ok = true
    for (const [name, patch] of cases) {
      const mutated = { ...SRC, ...patch }
      const changed = Object.keys(patch).some((k) => mutated[k] !== SRC[k])
      const caught = changed && check(mutated).length > 0
      console.log(`${caught ? '✓' : '✗'} 注入「${name}」${caught ? '被检出' : changed ? '未检出' : '未命中源码'}`)
      if (!caught) ok = false
    }
    if (!ok) process.exit(1)
    console.log(`✓ test:collector-journey 自检通过（${cases.length} 条内存注入全部检出，未写盘）`)
    return
  }
  const errors = check(SRC)
  if (errors.length) { console.error('✗ test:collector-journey\n  - ' + errors.join('\n  - ')); process.exit(1) }
  console.log('✓ test:collector-journey：六站顺序与下一步、AI 关闭整站不出、走完引导继续点亮图鉴、去往页面真实存在、开关按关、成就计数用现行事件、组件空就隐藏且两份一致')
}
main()
