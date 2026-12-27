#!/usr/bin/env node
/**
 * check:skins —— 多皮肤模式（2026-12-07 产品负责人「开发多皮肤模式：超管工作台皮肤开关 + 首套圣诞皮肤」）
 *
 *  S1 同一份皮肤 id：云函数 SKIN_REGISTRY 里 ready 的 ≡ 小程序 utils/skin.js SKIN_IDS ≡ 工作台皮肤页 SKINS ≡ 装饰组件会画的
 *     （「规划中」的皮肤只在云函数登记档期，不得出现在 C 端与工作台卡片里）
 *  S2 自动切换策略在服务端、按北京时间：真跑 getContentDisplayFlags 真源 + 内存库 + 假时钟 ——
 *     没配置 / 总开关关 → 默认；按档期含首尾、档期外收起、跨年；立即开启优先且无视总开关；
 *     春节按农历表（2027 除夕前一周 01-30 至元宵 02-20）+ 干支年；新年跨年；大节优先于节气底；
 *     节气四季按立春 / 立夏 / 立秋 / 立冬换季、交节日带节气名；审核模式一律默认；规划中的皮肤永不生效；未登记 id 丢弃
 *  S3 只有超管能写、只写皮肤集合：非员工 / 店长 → 拒且零写入；超管 → 只写 app_skin_config/main，
 *     内容开关的 save 出参与写库都不带 skin（皮肤不混进内容开关文档，否则任何一次保存开关都会把皮肤冲掉）
 *  S4 C 端：normalizeContentDisplayFlags 只放行合法 skin；fetch 两条路径都把开关交给 utils/skin
 *  S5 工作台接线：MENU_KEYS.SKIN_CONFIG（只进超管菜单）→ hubNav 子项 → goSkinConfigGuarded（canSeeMenu）→ app.json 页面；
 *     页内 guardStaffPage('super_admin')、不用原生弹窗
 *  S7 不遮挡、不像 bug（2026-12-07 第二轮）：购物车 / 馆藏的花边在被量高度的头部流内，并在换皮肤后重量；
 *     节气四季不改 Tab 栏；Tab 栏只用顶缘金线，不再整条换色
 *  S8 第四轮（2026-12-07 晚）：真跑装饰组件 + 假加速度计 —— 粒子有远 / 中 / 近三层；走路级晃动不下雨、摇一下下一阵（14 粒）、
 *     2.5 秒内再摇不重复；页面隐藏即停听（off + stop）；动效强度「轻」/ 没有叠层时根本不听
 *  S6 体积与降级：装饰组件在 plays 分包并以 componentPlaceholder 异步引用；主包不引图；默认皮肤不渲染节点；
 *     无限动画有 prefers-reduced-motion 分支；app_skin_config 三处同步
 *
 * --selftest：内存注入逐条证明会失败（不写盘）
 */
import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'

const MP = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const ROOT = resolve(MP, '..')
const read = (rel, base = MP) => readFileSync(join(base, rel), 'utf8')

const F = {
  fn: 'cloudfunctions/getContentDisplayFlags/index.js',
  skin: 'utils/skin.js',
  flags: 'utils/contentDisplayFlags.js',
  roles: 'utils/workspaceRoles.js',
  hub: 'subpackages/manager/manager/hubNav.js',
  cfg: 'subpackages/manager/manager/managerPageConfig.js',
  page: 'subpackages/manager/skin-config/index.js',
  pageWxml: 'subpackages/manager/skin-config/index.wxml',
  deco: 'subpackages/plays/components/SkinDeco/index.js',
  decoWxml: 'subpackages/plays/components/SkinDeco/index.wxml',
  decoWxss: 'subpackages/plays/components/SkinDeco/index.wxss',
  art: 'subpackages/plays/components/SkinDeco/art.js',
  tabbar: 'custom-tab-bar/index.js'
}

function loadSources() {
  const src = {}
  Object.keys(F).forEach((k) => { src[k] = read(F[k]) })
  src.appJson = read('app.json')
  src.cart = read('pages/cart/index.wxml')
  src.catWxml = read('pages/category/index.wxml')
  src.catWxss = read('pages/category/index.wxss')
  src.homeWxss = read('pages/index/index.wxss')
  src.userWxml = read('pages/user/index.wxml')
  src.userWxss = read('pages/user/index.wxss')
  src.tabWxml = read('custom-tab-bar/index.wxml')
  src.tabWxss = read('custom-tab-bar/index.wxss')
  src.pageJsons = ['index', 'category', 'user', 'cart'].map((p) => ({ p, json: read(`pages/${p}/index.json`), wxml: read(`pages/${p}/index.wxml`) }))
  src.reg = {
    rules: existsSync(join(ROOT, 'cloudbase/rules/app_skin_config.json')) ? read('cloudbase/rules/app_skin_config.json', ROOT) : '',
    schema: existsSync(join(ROOT, 'cloudbase/schema/app_skin_config.md')),
    cloud: /'app_skin_config'/.test(read('admin/src/cloud.js', ROOT))
  }
  return src
}

/** 真跑云函数真源：假 wx-server-sdk + 内存库 + 假员工门禁 + 假时钟 */
function makeFn(src, who) {
  const store = { app_skin_config: {}, content_display_flags: {} }
  const writes = []
  const coll = (name) => ({
    doc: (id) => ({
      get: async () => {
        if (!store[name] || !store[name][id]) throw new Error('document.get:fail document not exist')
        return { data: store[name][id] }
      },
      set: async ({ data }) => { writes.push({ name, id, op: 'set', data }); store[name][id] = JSON.parse(JSON.stringify(data)) },
      update: async ({ data }) => { writes.push({ name, id, op: 'update', data }); store[name][id] = Object.assign(store[name][id] || {}, data) }
    }),
    where: () => ({ orderBy: () => ({ limit: () => ({ get: async () => ({ data: Object.values(store[name] || {}).filter((d) => d.status === 'active') }) }) }) }),
    limit: () => ({ get: async () => ({ data: Object.values(store[name] || {}) }) }),
    add: async ({ data }) => { writes.push({ name, op: 'add', data }); const id = 'n' + writes.length; store[name][id] = data; return { _id: id } }
  })
  const db = { collection: coll, serverDate: () => 'SERVER_DATE', command: { set: (v) => v } }
  const sdk = { init() {}, DYNAMIC_CURRENT_ENV: 'env', database: () => db, getWXContext: () => ({ OPENID: who.openid }) }
  const guard = {
    ROLE_MANAGER: 'manager',
    assertStaff: async () => (who.staff ? { ok: true, actor: { openid: who.openid } } : { ok: false, code: 'NOT_STAFF', msg: '无权限' }),
    isSuperAdminOpenidAsync: async () => !!who.superAdmin
  }
  const m = { exports: {} }
  const req = (r) => (r === 'wx-server-sdk' ? sdk : /staffGuard/.test(r) ? guard : createRequire(join(MP, F.fn))(r))
  vm.runInThisContext(`(function (module, exports, require) {\n${src.fn}\n})`, { filename: F.fn })(m, m.exports, req)
  return { main: m.exports.main, skin: m.exports._skin, store, writes }
}

async function withClock(iso, fn) {
  const Real = Date
  const fixed = new Real(iso).getTime()
  global.Date = class extends Real {
    constructor(...a) { if (a.length) super(...a); else super(fixed) }
    static now() { return fixed }
  }
  try { return await fn() } finally { global.Date = Real }
}

function cjs(code, file, requireMap = {}) {
  const m = { exports: {} }
  vm.runInThisContext(`(function (module, exports, require) {\n${code}\n})`, { filename: file })(m, m.exports, (r) => requireMap[r] || {})
  return m.exports
}

async function check(src) {
  const e = []
  // S1
  const ids = (re, text) => { const m = text.match(re); return m ? m[1] : '' }
  const reg = (makeFn(src, {}).skin || {}).SKIN_REGISTRY || {}
  const fnIds = Object.keys(reg).filter((id) => reg[id].ready).sort().join(',')
  const clientIds = (ids(/const SKIN_IDS = \[([^\]]*)\]/, src.skin).match(/'([a-z][a-z0-9]*)'/g) || []).map((x) => x.slice(1, -1)).sort().join(',')
  const pageIds = (src.page.match(/^\s{4}id: '([a-z][a-z0-9]*)'/gm) || []).map((x) => x.replace(/.*'([a-z][a-z0-9]*)'/, '$1')).sort().join(',')
  const decoIds = Object.keys(reg).filter((id) => new RegExp(`^  ${id}: \\{`, 'm').test(src.deco)).sort().join(',')
  if (!fnIds || fnIds !== clientIds || fnIds !== pageIds || fnIds !== decoIds) e.push(`S1 就绪皮肤 id 不一致：云函数 [${fnIds}] / utils/skin [${clientIds}] / 工作台 [${pageIds}] / 装饰组件 [${decoIds}]`)
  if (!Object.keys(reg).some((id) => !reg[id].ready)) e.push('S1 2027 皮肤年历应登记规划中的皮肤（国庆 / 商业节点）')

  // S2
  const run = async (iso, doc, opts = {}) => withClock(iso, async () => {
    const f = makeFn(src, {})
    if (doc) f.store.app_skin_config.main = doc
    if (opts.review) f.store.content_display_flags.main = { _id: 'main', status: 'active', priority: 1, reviewMode: true }
    const r = await f.main({ action: 'get' })
    return r && r.flags ? r.flags.skin : 'NO_FLAGS'
  })
  const A = (skins, extra) => Object.assign({ auto: true, skins }, extra || {})
  const C = (mode, from, to) => ({ christmas: { mode, from, to } })
  const ALL = { chunjie: { mode: 'auto' }, newyear: { mode: 'auto', from: '12-30', to: '01-03' }, christmas: { mode: 'auto', from: '12-18', to: '12-26' }, duanwu: { mode: 'auto' }, qixi: { mode: 'auto' }, zhongqiu: { mode: 'auto' }, midyear: { mode: 'auto' }, double11: { mode: 'auto' }, earthday: { mode: 'auto' }, museumday: { mode: 'auto' }, kidsday: { mode: 'auto' }, season: { mode: 'off' } }
  const FULL = A(ALL, { seasons: true })
  const cases = [
    ['没配置 → 默认', '2027-12-20T04:00:00Z', null, null],
    ['按档期首日（北京时间 12-18 00:30，UTC 仍是 12-17）', '2027-12-17T16:30:00Z', A(C('auto', '12-18', '12-26')), 'christmas'],
    ['按档期末日', '2027-12-26T15:00:00Z', A(C('auto', '12-18', '12-26')), 'christmas'],
    ['档期外（北京时间 12-27 00:10）收起', '2027-12-26T16:10:00Z', A(C('auto', '12-18', '12-26')), null],
    ['跨年档期 01-02 仍生效', '2028-01-02T04:00:00Z', A(C('auto', '12-28', '01-03')), 'christmas'],
    ['跨年档期外', '2028-02-02T04:00:00Z', A(C('auto', '12-28', '01-03')), null],
    ['自动切换总开关关着 → 档期内也不换', '2027-12-20T04:00:00Z', { skins: C('auto', '12-18', '12-26') }, null],
    ['立即开启无视档期与总开关', '2027-07-01T04:00:00Z', { skins: C('on', '12-18', '12-26') }, 'christmas'],
    ['关闭在档期内也不生效', '2027-12-20T04:00:00Z', A(C('off', '12-18', '12-26')), null],
    ['非法档期回落默认档期（12-20 在默认 12-18…12-26 内）', '2027-12-20T04:00:00Z', A(C('auto', '13-40', 'xx')), 'christmas'],
    ['未登记的皮肤 id 丢弃', '2027-12-20T04:00:00Z', A({ halloween: { mode: 'on', from: '10-01', to: '10-31' } }), null],
    ['春节首日 2027-01-30（除夕前一周）', '2027-01-29T16:30:00Z', FULL, 'chunjie', '丁未羊年'],
    ['春节末日 2027-02-20（元宵）', '2027-02-20T15:00:00Z', FULL, 'chunjie'],
    ['元宵次日回到节气底 · 春', '2027-02-21T04:00:00Z', FULL, 'season', '春'],
    ['春节前一天是节气底 · 冬', '2027-01-29T04:00:00Z', FULL, 'season', '冬'],
    ['新年跨年：2027-12-31 显示 2028', '2027-12-31T04:00:00Z', FULL, 'newyear', '2028'],
    ['新年跨年：2028-01-03 仍生效', '2028-01-03T04:00:00Z', FULL, 'newyear'],
    ['圣诞优先于节气底', '2027-12-22T04:00:00Z', FULL, 'christmas'],
    ['立夏交节日带节气名', '2027-05-06T04:00:00Z', FULL, 'season', '夏', '立夏'],
    ['处暑交节日带节气名', '2027-08-23T04:00:00Z', FULL, 'season', '秋', '处暑'],
    ['随节气关着 → 平日默认', '2027-05-06T04:00:00Z', A(ALL), null],
    ['审核模式一律默认（哪怕立即开启）', '2027-12-20T04:00:00Z', { auto: true, skins: C('on', '12-18', '12-26') }, null, null, null, { review: true }],
    ['端午（2027-06-09）', '2027-06-09T04:00:00Z', FULL, 'duanwu'],
    ['端午前 4 天 06-05 已生效', '2027-06-05T04:00:00Z', FULL, 'duanwu'],
    ['七夕压过同日立秋（2027-08-08）', '2027-08-08T04:00:00Z', FULL, 'qixi'],
    ['七夕次日回到节气底 · 秋', '2027-08-09T04:00:00Z', FULL, 'season', '秋'],
    ['中秋（2027-09-15）', '2027-09-15T04:00:00Z', FULL, 'zhongqiu'],
    ['中秋后 2 天 09-17 仍生效、09-18 收起', '2027-09-18T04:00:00Z', FULL, 'season', '秋'],
    ['档期撞车时大节压过自然纪念日（儿童节档期改到圣诞）', '2027-12-20T04:00:00Z', A(Object.assign({}, ALL, { kidsday: { mode: 'auto', from: '12-18', to: '12-26' } })), 'christmas'],
    ['地球日压过同日谷雨（2027-04-20）', '2027-04-20T04:00:00Z', FULL, 'earthday'],
    ['博物馆日 05-18', '2027-05-18T04:00:00Z', FULL, 'museumday'],
    ['儿童节 06-01', '2027-06-01T04:00:00Z', FULL, 'kidsday'],
    ['年中藏品节 06-16', '2027-06-16T04:00:00Z', FULL, 'midyear'],
    ['双十一 11-11', '2027-11-11T04:00:00Z', FULL, 'double11'],
    ['商业节点默认关：没设成按档期时 11-11 是节气底', '2027-11-11T04:00:00Z', A(Object.assign({}, ALL, { double11: { mode: 'off' } }), { seasons: true }), 'season', '冬'],
    ['规划中的国庆（2027-10-03）不生效、也不能被立即开启', '2027-10-03T04:00:00Z', A({ guoqing: { mode: 'on' } }), null]
  ]
  for (const [name, iso, doc, want, label, term, opts] of cases) {
    let got
    try { got = await run(iso, doc, opts) } catch (err) { e.push(`S2 ${name}：云函数抛错 ${err.message}`); continue }
    const id = got && got.id ? got.id : null
    if (id !== want) e.push(`S2 ${name}：期望 ${want || '默认'}，实际 ${id || '默认'}`)
    else if (label && got.label !== label) e.push(`S2 ${name}：标签期望 ${label}，实际 ${got.label}`)
    else if (term && got.term !== term) e.push(`S2 ${name}：节气期望 ${term}，实际 ${got.term || '无'}`)
  }

  // S2b 动效强度随 flags.skin 下发
  try {
    const got = await run('2027-12-20T04:00:00Z', A(C('auto', '12-18', '12-26'), { fx: 'lite' }))
    if (!got || got.fx !== 'lite') e.push(`S2 动效强度没随皮肤下发（期望 lite，实际 ${got && got.fx}）`)
    const bad = await run('2027-12-20T04:00:00Z', A(C('auto', '12-18', '12-26'), { fx: 'crazy' }))
    if (!bad || bad.fx !== 'full') e.push('S2 非法动效强度应回落 full')
  } catch (err) { e.push(`S2 动效强度：云函数抛错 ${err.message}`) }

  // S3
  for (const [name, who] of [['非员工', { openid: 'u1' }], ['店长（非超管）', { openid: 'm1', staff: true }]]) {
    const f = makeFn(src, who)
    const r = await f.main({ action: 'saveSkin', auto: true, skins: C('on', '12-18', '12-26') })
    if (r.success !== false || f.writes.length) e.push(`S3 ${name}保存皮肤应被拒且零写入（success=${r.success}，写入 ${f.writes.length} 次）`)
  }
  {
    const f = makeFn(src, { openid: 's1', staff: true, superAdmin: true })
    const r = await withClock('2027-12-20T04:00:00Z', () => f.main({ action: 'saveSkin', auto: true, seasons: true, fx: 'lite', skins: Object.assign(C('auto', '12-18', '12-26'), { evil: { mode: 'on' } }) }))
    const bad = f.writes.filter((w) => !(w.name === 'app_skin_config' && w.id === 'main'))
    if (!r.success || !f.writes.length || bad.length) e.push(`S3 超管保存应只写 app_skin_config/main（success=${r.success}，越界写入 ${bad.length} 次）`)
    const saved = f.store.app_skin_config.main
    if (saved && saved.skins && saved.skins.evil) e.push('S3 未登记的皮肤 id 被写进库')
    if (saved && (saved.auto !== true || saved.seasons !== true || saved.fx !== 'lite')) e.push('S3 自动切换 / 随节气 / 动效强度没写进库')
  }
  {
    const f = makeFn(src, { openid: 's1', staff: true, superAdmin: true })
    const r = await f.main({ action: 'save', flags: { showGift: true, skin: { id: 'christmas' } } })
    const leaked = f.writes.some((w) => w.data && Object.prototype.hasOwnProperty.call(w.data, 'skin')) || (r.flags && Object.prototype.hasOwnProperty.call(r.flags, 'skin'))
    if (leaked) e.push('S3 内容开关的 save 带上了 skin（皮肤必须单独存，不混进内容开关文档）')
  }

  // S4
  let norm
  try {
    const mod = cjs(src.flags, F.flags, { './cache': { swr: async () => null, peekCache: () => null, invalidate() {}, TTL: { FLAGS: 1 }, STALE_WINDOW: { FLAGS: 1 } } })
    norm = mod.normalizeContentDisplayFlags || null
    if (!norm) {
      const m = src.flags.match(/function normalizeContentDisplayFlags[\s\S]*?\n}\n/)
      norm = m ? cjs(`${m[0]}\nmodule.exports = normalizeContentDisplayFlags`, F.flags) : null
    }
  } catch (err) { norm = null }
  if (!norm) e.push('S4 读不到 normalizeContentDisplayFlags')
  else {
    const ok = norm({ skin: { id: 'christmas', name: '圣诞', until: '12-26', fx: 'off' } }).skin
    if (!norm({ skin: { id: 'double11' } }).skin) e.push('S4 带数字的皮肤 id（double11）被 C 端归一丢掉了')
    if (ok && ok.fx !== 'off') e.push('S4 C 端归一丢了动效强度 fx')
    const bad1 = norm({ skin: { id: '<script>' } }).skin
    const bad2 = norm({}).skin
    if (!ok || ok.id !== 'christmas') e.push('S4 合法 skin 被丢了')
    if (bad1 || bad2) e.push('S4 非法 / 缺失的 skin 应归一为 null（默认皮肤）')
  }
  if ((src.flags.match(/applySkinFlag\(payload\.flags \|\| payload\)/g) || []).length < 1 || (src.flags.match(/applySkinFlag\(data\.flags \|\| data\)/g) || []).length < 1) e.push('S4 fetchContentDisplayFlags 的直接返回与 SWR 回调两条路径都要把开关交给 utils/skin')

  // S5
  if (!/SKIN_CONFIG: 'skinConfig'/.test(src.roles)) e.push('S5 MENU_KEYS 缺 SKIN_CONFIG')
  if (/MANAGER_MENUS[\s\S]{0,400}SKIN_CONFIG/.test(src.roles)) e.push('S5 皮肤菜单不得进店长菜单')
  if (!/id: 'skinConfig'[^\n]*keys: \['skinConfig'\][^\n]*tap: 'goSkinConfigGuarded'/.test(src.hub)) e.push('S5 hubNav 缺「皮肤」子项或点到别的处理函数')
  if (!/goSkinConfigGuarded\(\) \{\s*\n\s*if \(!canSeeMenu\(this\.data\.workspaceRole, MENU_KEYS\.SKIN_CONFIG\)\)/.test(src.cfg)) e.push('S5 goSkinConfigGuarded 必须先 canSeeMenu(SKIN_CONFIG)')
  if (!/"skin-config\/index"/.test(src.appJson)) e.push('S5 app.json 没登记皮肤页')
  if (!/const staff = await guardStaffPage\('super_admin'\)/.test(src.page)) e.push('S5 皮肤页必须 guardStaffPage(\'super_admin\')')
  if (/wx\.show(Toast|Modal)\(/.test(src.page)) e.push('S5 皮肤页不得用原生弹窗')
  if (/content_display_flags|app_skin_config|getContentDisplayFlags|saveSkin/.test(src.pageWxml)) e.push('S5 皮肤页可见文案不得出现集合名 / 云函数名')

  // S6
  src.pageJsons.forEach(({ p, json, wxml }) => {
    if (!/<skin-deco\b/.test(wxml)) return
    const j = JSON.parse(json)
    if (!/^\/subpackages\/plays\//.test((j.usingComponents || {})['skin-deco'] || '') || (j.componentPlaceholder || {})['skin-deco'] !== 'view') e.push(`S6 pages/${p} 的 skin-deco 必须异步引用 plays 分包组件并设 componentPlaceholder`)
  })
  if (!src.pageJsons.some((x) => /<skin-deco variant="hero"/.test(x.wxml)) || !src.pageJsons.some((x) => /<skin-deco variant="card"/.test(x.wxml))) e.push('S6 首页缺花环或节日卡')
  if (/require\([^)]*SkinDeco|art\.js/.test(src.skin + src.tabbar)) e.push('S6 主包不得引分包里的皮肤图')
  if (!/^<block wx:if="\{\{skin\}\}">/m.test(src.decoWxml) || !/if \(!id\) \{\s*\n\s*if \(before\) this\.setData\(\{ skin: ''/.test(src.deco)) e.push('S6 默认皮肤时装饰组件必须不渲染任何节点')
  if (!/action: 'saveSkin', auto: this\.data\.auto, seasons: this\.data\.seasons, fx: this\.data\.fx, skins/.test(src.page)) e.push('S6 工作台保存要带上自动切换 / 随节气 / 动效强度')
  // S6b 真跑装饰组件：动效强度 off → 0 粒子，lite → 减半，full → 全量
  try {
    const artMod = { exports: {} }
    vm.runInThisContext(`(function (module, exports, require) {\n${read('subpackages/plays/components/SkinDeco/art.js')}\n})`)(artMod, artMod.exports, () => ({}))
    let def
    const fake = { currentSkinId() {}, currentSkinInfo: () => ({}), subscribeSkin() {}, ensureSkin() {} }
    vm.runInThisContext(`(function (Component, require, wx) {\n${src.deco}\n})`)((d) => { def = d }, (r) => (/art$/.test(r) ? artMod.exports : fake), {})
    const mk = (props) => { const self = { data: {}, properties: props, setData(d) { Object.assign(this.data, d) }, triggerEvent() {} }; Object.keys(def.methods).forEach((k) => { self[k] = def.methods[k].bind(self) }); return self }
    const count = (fx) => { const self = mk({ variant: 'hero' }); self.apply({ id: 'christmas', fx }); return self.data.particles.filter((p) => !/is-spark/.test(p.cls)).length }
    const [full, lite, off] = [count('full'), count('lite'), count('off')]
    if (!(full > 0 && lite > 0 && lite < full && off === 0)) e.push(`S6 动效强度没生效（标准 ${full} / 轻 ${lite} / 关 ${off}）`)
  } catch (err) { e.push(`S6 跑不动装饰组件：${err.message}`) }
  // S9 节制（2026-12-27）：四季花枝随本季六个节气各有样子；粒子有限次、装饰里不留无限动画
  try {
    const artMod = { exports: {} }
    vm.runInThisContext(`(function (module, exports, require) {\n${src.art}\n})`)(artMod, artMod.exports, () => ({}))
    for (const label of ['春', '夏', '秋', '冬']) {
      const n = new Set([0, 1, 2, 3, 4, 5].map((st) => artMod.exports.seasonSprig(label, st))).size
      if (n < 5) e.push(`S9 ${label}季花枝应随六个节气变化，实际只有 ${n} 种样子`)
    }
  } catch (err) { e.push(`S9 画不出四季花枝：${err.message}`) }
  if (/animation[^;{}]*\binfinite\b/.test(src.decoWxss)) e.push('S9 节日装饰不得无限循环（入场动一阵即静止）')
  // S8 景深 + 摇一摇
  try {
    const artMod = { exports: {} }
    vm.runInThisContext(`(function (module, exports, require) {\n${read('subpackages/plays/components/SkinDeco/art.js')}\n})`)(artMod, artMod.exports, () => ({}))
    const acc = { fn: null, started: 0, stopped: 0, offed: 0 }
    const store = {}
    const fwx = {
      getSystemInfoSync: () => ({ reduceMotion: false }),
      onAccelerometerChange: (f) => { acc.fn = f },
      offAccelerometerChange: (f) => { if (f === acc.fn) { acc.offed++; acc.fn = null } },
      startAccelerometer: () => { acc.started++ },
      stopAccelerometer: () => { acc.stopped++ },
      getStorageSync: (k) => store[k],
      setStorageSync: (k, v) => { store[k] = v },
      vibrateShort: () => {}
    }
    let def
    const fake = { currentSkinId() {}, currentSkinInfo: () => ({}), subscribeSkin() {}, ensureSkin() {} }
    vm.runInThisContext(`(function (Component, require, wx) {\n${src.deco}\n})`)((d) => { def = d }, (r) => (/art$/.test(r) ? artMod.exports : fake), fwx)
    const mk = (props) => { const self = { data: {}, properties: props, setData(d) { Object.assign(this.data, d) }, triggerEvent() {} }; Object.keys(def.methods).forEach((k) => { self[k] = def.methods[k].bind(self) }); return self }
    const hero = mk({ variant: 'hero', overlay: true })
    hero.apply({ id: 'christmas', fx: 'full' })
    const layers = new Set(hero.data.particles.map((p) => (p.cls.match(/\bd(\d)\b/) || [])[1]))
    if (!(layers.has('0') && layers.has('1') && layers.has('2'))) e.push('S8 粒子应分远 / 中 / 近三层（景深）')
    if (!acc.fn || !acc.started) e.push('S8 首页头图叠层 + 标准动效时应监听摇一摇')
    else {
      const feed = (g) => acc.fn({ x: g, y: 0, z: 0 })
      feed(1); feed(1.3); feed(0.8)
      if (hero.data.shower && hero.data.shower.length) e.push('S8 走路级晃动不该下雨')
      feed(3.2)
      const n1 = (hero.data.shower || []).length
      if (n1 !== 14) e.push(`S8 摇一下应下一阵 14 粒，实际 ${n1}`)
      hero.data.shower = []
      feed(0.5)
      if ((hero.data.shower || []).length) e.push('S8 2.5 秒内再摇不该重复下雨')
      def.pageLifetimes.hide.call(hero)
      if (acc.fn || !acc.offed || !acc.stopped) e.push('S8 页面隐藏要停听加速度（off + stop）')
    }
    if (!store.SKIN_SHAKE_TIPS || !store.SKIN_SHAKE_TIPS.christmas) e.push('S8 每套皮肤第一次出现时要提示一次摇一摇')
    acc.fn = null; acc.started = 0
    mk({ variant: 'hero', overlay: true }).apply({ id: 'christmas', fx: 'lite' })
    mk({ variant: 'hero', overlay: false }).apply({ id: 'christmas', fx: 'full' })
    if (acc.started || acc.fn) e.push('S8 动效强度「轻」或没有叠层时不应监听加速度')
  } catch (err) { e.push(`S8 跑不动摇一摇：${err.message}`) }
  if (!/@media \(prefers-reduced-motion: reduce\)/.test(src.decoWxss)) e.push('S6 落雪 / 花瓣 / 萤火 / 摆灯必须有 prefers-reduced-motion 分支')
  if (!/subscribeSkin/.test(src.tabbar) || !/_unsubSkin\(\)/.test(src.tabbar)) e.push('S6 Tab 栏要订阅皮肤并在卸载时退订')
  if (!src.reg.rules || !/"read":\s*false/.test(src.reg.rules) || !/"write":\s*false/.test(src.reg.rules) || !src.reg.schema || !src.reg.cloud) e.push('S6 app_skin_config 三处同步不全或规则不是读写全拒')
  // S7
  if (/<skin-deco\b/.test(src.cart) && !/<skin-deco variant="strip" bind:skinchange="remeasureScroll" \/>\n  <\/view>\n\n  <!-- Loading -->/.test(src.cart)) e.push('S7 购物车花边必须在 .cart-top 流内并在换皮肤后 remeasureScroll（否则固定滚动区会盖住 / 被盖住）')
  if (/skin-hang|position:\s*absolute[^}]*bottom:\s*-40rpx/.test(src.catWxml + src.catWxss)) e.push('S7 馆藏花边不得再绝对定位挂出头部（会压住列表）')
  if (/<skin-deco\b/.test(src.catWxml) && !/<skin-deco variant="strip" bind:skinchange="measureHeader" \/>/.test(src.catWxml)) e.push('S7 馆藏花边换皮肤后要重量吸顶头部')
  if (!/wx:if="\{\{skinHue\}\}"/.test(src.tabWxml) || /season:/.test((src.tabbar.match(/const HUE = \{[^}]*\}/) || [''])[0]) || !/const HUE = \{/.test(src.tabbar)) e.push('S7 节气四季不得改 Tab 栏（金线只按 HUE 表里的节日皮肤出现）')
  const home = (src.pageJsons.find((x) => x.p === 'index') || {}).wxml || ''
  const heroSec = (home.match(/<view class="hero-section"[\s\S]*?<view class="dots-row">/) || [''])[0]
  if (!/<skin-deco variant="hero" overlay="\{\{true\}\}" class="skin-over" \/>/.test(heroSec)) e.push('S7 首页有头图时，节日挂饰要叠在头图顶缘（overlay），不占首屏版面')
  const COND = '{{!(showBanners || (showLive && liveSession && liveSession.pullUrl))}}'
  if (!home.includes(`<skin-deco variant="hero" wx:if="${COND}" />`) || !home.includes(`<skin-deco variant="card" wx:if="${COND}" />`)) e.push('S7 问候区上方的挂饰与节日卡只在头图关闭时回退出现（否则会把首屏挤出一屏）')
  if (!/\.skd-hero\.is-over \{[^}]*pointer-events: none/.test(src.decoWxss) || !/\.skd-pill \{[^}]*pointer-events: auto/.test(src.decoWxss)) e.push('S7 叠层不得吃掉头图点按（只有玻璃小签可点）')
  if (!/const heroImg = overlay \? \(def\.lanterns \? '' : def\.strip\(info\)\) : def\.hero\(info\)/.test(src.deco)) e.push('S7 叠在头图上只挂门楣细花边（整幅头图像贴纸浮在照片中间），整幅头图只给回退布局')
  // 2026-12-07 真机：皮肤淡墨条把首页自己的 hero-top-fade 盖成一条硬边 → 过渡看起来消失。
  // 判据：hero-top-fade 必须压在皮肤叠层之上（z-index 更大），皮肤 ::before 淡墨不得高于门楣（≤64rpx）。
  {
    const fade = (src.homeWxss.match(/\.hero-top-fade \{[^}]*\}/) || [''])[0]
    const skinInk = (src.decoWxss.match(/\.skd-hero\.is-over::before \{[^}]*\}/) || [''])[0]
    const zFade = Number((fade.match(/z-index:\s*(\d+)/) || [])[1])
    const zOver = Number(((src.homeWxss.match(/\.skin-over \{[^}]*\}/) || [''])[0].match(/z-index:\s*(\d+)/) || [])[1])
    const inkH = Number((skinInk.match(/height:\s*(\d+)rpx/) || [])[1])
    if (!(zFade > zOver)) e.push(`S7 首页顶部渐变必须压在皮肤叠层之上（fade z=${zFade} / skin z=${zOver}，否则过渡被淡墨条盖成硬边）`)
    if (!(inkH > 0 && inkH <= 64)) e.push(`S7 皮肤门楣淡墨不得高于 64rpx（当前 ${inkH || '?'}rpx，拉长会在末尾留硬边）`)
  }
  if (/repeating-linear-gradient|background-size:\s*100% [2-9]rpx/.test(src.tabWxss)) e.push('S7 Tab 栏不得再整条换色横条，只用顶缘渐隐金线')
  // 2026-12-07 真机：我的页顶部花边被会员卡压住 → 挂饰必须提到内容层之上
  {
    const z = Number(((src.userWxss.match(/\.user-skin-over \{[^}]*\}/) || [''])[0].match(/z-index:\s*(\d+)/) || [])[1])
    if (!/<skin-deco variant="strip" class="user-skin-over" \/>/.test(src.userWxml) || !(z >= 50)) {
      e.push(`S7 我的页顶部花边必须压在会员卡之上（class 缺失或 z-index=${z || '?'} < 50）`)
    }
  }
  return e
}

async function main() {
  const src = loadSources()
  if (process.argv.includes('--selftest')) {
    const rep = (k, a, b) => Object.assign({}, src, { [k]: src[k].replace(a, b) })
    const injections = [
      ['小程序多登记一套皮肤', rep('skin', "'kidsday', 'season']", "'kidsday', 'season', 'guoqing']")],
      ['生效判定改用 UTC 日期', rep('fn', 'new Date((now || new Date()).getTime() + 8 * 3600 * 1000)', 'new Date((now || new Date()).getTime())')],
      ['档期不含末日', rep('fn', 'return mmdd >= from && mmdd <= to', 'return mmdd >= from && mmdd < to')],
      ['跨年档期判反', rep('fn', 'return mmdd >= from || mmdd <= to', 'return mmdd >= from && mmdd <= to')],
      ['立即开启也受总开关管', rep('fn', "  if (forced) return out(forced, 'on', '')\n  if (!config.auto) return null", "  if (!config.auto) return null\n  if (forced) return out(forced, 'on', '')")],
      ['总开关形同虚设', rep('fn', "  if (!config.auto) return null\n", '')],
      ['节气底压过大节', rep('fn', "const TIER_ORDER = ['A', 'B', 'C', 'D']", "const TIER_ORDER = ['D', 'A', 'B', 'C']")],
      ['审核模式也换装', rep('fn', '  if (opts && opts.reviewMode) return null\n', '')],
      ['规划中的皮肤也能开（两道闸都拆）', rep('fn', /SKIN_REGISTRY\[id\]\.ready\)\n  const out|reg\.ready && SKIN_MODES/g, (m) => (m.startsWith('reg') ? 'SKIN_MODES' : 'id)\n  const out'))],
      ['春节农历表错一年', rep('fn', "2027: '02-06'", "2027: '01-26'")],
      ['装饰组件漏画春节', rep('deco', /^  chunjie: \{/m, '  chunjie_x: {')],
      ['店长也能保存皮肤', rep('fn', "if (!isSuper) return { success: false, code: 'FORBIDDEN', msg: '仅超管可设置皮肤' }", '')],
      ['皮肤混进内容开关文档', rep('fn', '    reviewSnapshot: incoming.reviewSnapshot\n  })', '    reviewSnapshot: incoming.reviewSnapshot\n  })\n  flags.skin = incoming.skin')],
      ['C 端放行任意 skin', rep('flags', "/^[a-z][a-z0-9]{1,19}$/.test(src.skin.id)", 'true')],
      ['SWR 回调不交给皮肤', rep('flags', '          applySkinFlag(data.flags || data)\n', '')],
      ['磁贴不判权限', rep('cfg', '    if (!canSeeMenu(this.data.workspaceRole, MENU_KEYS.SKIN_CONFIG)) {\n      this.showHubTip', '    if (false) {\n      this.showHubTip')],
      ['皮肤页放宽到店长', rep('page', "const staff = await guardStaffPage('super_admin')", "const staff = await guardStaffPage('manager')")],
      ['默认皮肤也渲染节点', rep('decoWxml', '<block wx:if="{{skin}}">', '<block>')],
      ['工作台保存丢了总开关', rep('page', "action: 'saveSkin', auto: this.data.auto, seasons: this.data.seasons, fx: this.data.fx, skins", "action: 'saveSkin', auto: this.data.auto, seasons: this.data.seasons, skins")],
      ['我的页花边又会被卡片压住', rep('userWxss', '  z-index: 90;\n  pointer-events: none;', '  pointer-events: none;')],
      ['顶部渐变又被淡墨盖住', rep('homeWxss', '  z-index: 5;\n  pointer-events: none;', '  z-index: 3;\n  pointer-events: none;')],
      ['门楣淡墨又拉到 150rpx', rep('decoWxss', '  height: 64rpx;\n  background: linear-gradient(180deg, rgba(26, 24, 20, 0.34), rgba(26, 24, 20, 0));', '  height: 150rpx;\n  background: linear-gradient(180deg, rgba(26, 24, 20, 0.6), rgba(26, 24, 20, 0));')],
      ['落雪没有减弱动态分支', rep('decoWxss', '@media (prefers-reduced-motion: reduce)', '@media (min-width: 9999px)')],
      ['首页同步引用分包组件', Object.assign({}, src, { pageJsons: src.pageJsons.map((x) => (x.p === 'index' ? Object.assign({}, x, { json: x.json.replace(/,?\s*"skin-deco": "view"/, '') }) : x)) })],
      ['购物车花边又放回头部外', rep('cart', '  <skin-deco variant="strip" bind:skinchange="remeasureScroll" />\n  </view>\n', '  </view>\n  <skin-deco variant="strip" />\n')],
      ['馆藏花边又绝对定位挂出头部', rep('catWxml', '<skin-deco variant="strip" bind:skinchange="measureHeader" />', '<skin-deco variant="strip" class="skin-hang" />')],
      ['节气四季又改 Tab 栏', rep('tabbar', "kidsday: '#C8402F' }", "kidsday: '#C8402F', season: '#9DBB86' }")],
      ['Tab 栏又整条换色', rep('tabWxss', '.tab-skin-mark {', '.tab-bar { background-image: repeating-linear-gradient(90deg, #4f7a5e 0, #c2463a 18rpx); }\n.tab-skin-mark {')],
      ['自然纪念日压过大节', rep('fn', "const TIER_ORDER = ['A', 'B', 'C', 'D']", "const TIER_ORDER = ['C', 'A', 'B', 'D']")],
      ['动效强度关了还出粒子', rep('deco', 'const FX_SCALE = { full: 1, lite: 0.5, off: 0 }', 'const FX_SCALE = { full: 1, lite: 1, off: 1 }')],
      ['动效强度没存进库', rep('fn', 'fx: config.fx, skins: config.skins,', 'skins: config.skins,')],
      ['挂饰又占首屏版面', Object.assign({}, src, { pageJsons: src.pageJsons.map((x) => (x.p === 'index' ? Object.assign({}, x, { wxml: x.wxml.replace(/<skin-deco variant="hero" wx:if="[^"]*" \/>/, '<skin-deco variant="hero" />') }) : x)) })],
      ['叠层吃掉头图点按', rep('decoWxss', '  margin: 0;\n  pointer-events: none;', '  margin: 0;')],
      ['叠层又挂整幅头图', rep('deco', "const heroImg = overlay ? (def.lanterns ? '' : def.strip(info)) : def.hero(info)", 'const heroImg = def.hero(info)')],
      ['粒子又常转不停', rep('decoWxss', 'animation-iteration-count: 2', 'animation-iteration-count: infinite')],
      ['花枝不随节气变', rep('art', 'function seasonSprig(label, stage = 3, w = 750, h = 130) {', 'function seasonSprig(label, stage = 3, w = 750, h = 130) {\n  stage = 3')],
      ['粒子没有景深', rep('deco', "const dp = kind === 'flutter' ? 1 : j % 3", 'const dp = 1')],
      ['轻晃也下雨', rep('deco', 'const SHAKE_DELTA = 1.6', 'const SHAKE_DELTA = 0.1')],
      ['连摇连下', rep('deco', 'if (now - (this._lastShake || 0) < SHAKE_GAP) return', '')],
      ['隐藏不停听', rep('deco', '    hide() {\n      this.stopShake()\n    }', '    hide() {}')],
      ['轻动效也监听', rep('deco', "(!this._info || !this._info.fx || this._info.fx === 'full')", 'true')],
      ['新集合漏登记规则', Object.assign({}, src, { reg: Object.assign({}, src.reg, { rules: '' }) })]
    ]
    let fail = 0
    for (const [name, s] of injections) {
      const errs = await check(s)
      if (errs.length) console.log(`  ✓ 检出注入：${name}`)
      else { console.log(`  ✗ 未检出注入：${name}`); fail++ }
    }
    if (fail) { console.error(`✗ 自检失败：${fail} 条注入未检出`); process.exit(1) }
    console.log(`✓ 自检通过：${injections.length} 条注入全部检出（只改内存副本）`)
    return
  }
  const errs = await check(src)
  if (errs.length) {
    console.error(`✗ 多皮肤模式 ${errs.length} 处问题：`)
    errs.forEach((x) => console.error('  - ' + x))
    process.exit(1)
  }
  console.log('✓ check:skins：就绪皮肤 id 四处一致 / 服务端自动切换策略（北京时间·农历春节·跨年新年·节气四季·审核模式·规划中不生效）/ 仅超管且只写皮肤集合 / C 端归一 / 工作台接线 / 分包异步与减弱动态 全部通过')
}

main().catch((e) => { console.error(e); process.exit(1) })
