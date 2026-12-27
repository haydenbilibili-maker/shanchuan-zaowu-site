#!/usr/bin/env node
/**
 * 1% 捐赠年底兑现（2026-12-27）：应捐汇总、登记、公示、私信。
 * 真跑 manageDonations / getMyDonations 云函数真源 + 内存库；--selftest 在内存里改坏源码，不写盘。
 */
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const REPO = resolve(ROOT, '..')
const TAG = '[check:donation-ops]'
const FN = 'cloudfunctions/manageDonations'
const FILES = {
  index: `${FN}/index.js`,
  core: `${FN}/pledgeCore.js`,
  ledger: `${FN}/donationLedger.js`,
  ledgerMine: 'cloudfunctions/getMyDonations/donationLedger.js',
  mine: 'cloudfunctions/getMyDonations/index.js',
  view: 'subpackages/business/donations/donationView.js',
  pageJs: 'subpackages/business/donations/index.js',
  opsJs: 'subpackages/extra/donation-ops/index.js',
  opsWxml: 'subpackages/extra/donation-ops/index.wxml',
  msg: 'utils/messageHelper.js',
  roles: 'utils/workspaceRoles.js',
  app: 'app.json',
  rc: 'cloudbaserc.json'
}
const REPO_FILES = {
  rule: 'cloudbase/rules/donation_disbursements.json',
  sensitive: 'cloudbase/sensitive-collections.json',
  proxy: 'functions/_lib/cloudbaseCallFn.mjs',
  cdn: 'admin/src/utils/cloudbaseCdnDb.js',
  erpCsv: 'admin/src/utils/donationOps.js',
  siteViews: 'src/data/foundationSixViews.ts',
  siteStrategy: 'src/data/foundationStrategy.ts',
  siteHome: 'src/pages/index.astro',
  siteFranchise: 'src/pages/for-franchise.astro',
  siteInvestors: 'src/pages/for-investors.astro',
  pledgeNote: 'miniprogram/subpackages/business/utils/onePercentPledge.js',
  erpMetrics: 'admin/src/components/Dashboard.vue'
}

function loadSrc() {
  const s = {}
  for (const [k, p] of Object.entries(FILES)) s[k] = readFileSync(resolve(ROOT, p), 'utf8')
  for (const [k, p] of Object.entries(REPO_FILES)) s[k] = readFileSync(resolve(REPO, p), 'utf8')
  return s
}

function cjs(code, req = () => { throw new Error('不应 require') }) {
  const m = { exports: {} }
  new Function('module', 'exports', 'require', 'console', code)(m, m.exports, req, { ...console, warn() {}, error() {} })
  return m.exports
}

/** 够用的内存库：where 等值 / in / gt、field 忽略、orderBy、limit、skip、add 撞 _id 报错 */
function fakeCloud(seed, ctx) {
  const store = Object.fromEntries(Object.entries(seed).map(([k, v]) => [k, v.map((x) => ({ ...x }))]))
  const op = (kind, v) => ({ $: kind, v })
  const hit = (row, where) => Object.entries(where).every(([k, c]) => {
    if (c && c.$ === 'in') return c.v.includes(row[k])
    if (c && c.$ === 'gt') return row[k] > c.v
    return row[k] === c
  })
  const apply = (row, data) => Object.entries(data).forEach(([k, v]) => { row[k] = v && v.$ === 'set' ? v.v : v })
  const query = (name, st) => ({
    where: (w) => query(name, { ...st, where: w }),
    field: () => query(name, st),
    orderBy: (k, d) => query(name, { ...st, sort: [k, d] }),
    limit: (n) => query(name, { ...st, limit: n }),
    skip: (n) => query(name, { ...st, skip: n }),
    async get() {
      if (!store[name]) throw new Error('-502005 database collection not exists')
      let rows = store[name].filter((r) => hit(r, st.where || {}))
      if (st.sort) rows.sort((a, b) => (a[st.sort[0]] < b[st.sort[0]] ? -1 : 1) * (st.sort[1] === 'desc' ? -1 : 1))
      rows = rows.slice(st.skip || 0, (st.skip || 0) + (st.limit || 100))
      return { data: rows.map((r) => ({ ...r })) }
    },
    async add({ data }) {
      if (!store[name]) store[name] = []
      if (ctx.failAdd && ctx.failAdd(name, data)) throw new Error('timeout')
      const _id = data._id || `${name}_${store[name].length + 1}`
      if (store[name].some((r) => r._id === _id)) throw new Error('E11000 duplicate key')
      store[name].push({ ...data, _id })
      return { _id }
    },
    doc: (id) => ({
      async update({ data }) { apply(store[name].find((r) => r._id === id), data) },
      async remove() { store[name] = store[name].filter((r) => r._id !== id) }
    })
  })
  const db = {
    command: { in: (v) => op('in', v), gt: (v) => op('gt', v), set: (v) => op('set', v) },
    collection: (n) => query(n, {}),
    async createCollection(n) { store[n] = store[n] || [] },
    serverDate: () => new Date()
  }
  return {
    store,
    sdk: {
      init() {}, DYNAMIC_CURRENT_ENV: '', database: () => db, getWXContext: () => ({ OPENID: ctx.openid }),
      async getTempFileURL({ fileList }) { return { fileList: fileList.map((f) => ({ fileID: f, tempFileURL: `https://t/${f.split('/').pop()}` })) } }
    }
  }
}

function boot(s, seed, ctx) {
  const c = fakeCloud(seed, ctx)
  const ledger = cjs(s.ledger)
  const core = cjs(s.core, () => ledger)
  const guards = []
  const audits = []
  const req = (n) => ({
    'wx-server-sdk': c.sdk,
    './staffGuard': { ROLE_MANAGER: 'manager', assertStaff: async (_d, id, o) => { guards.push(o); return o.requireSuperAdmin && id === 'boss' ? { ok: true, actor: { openid: id } } : { ok: false, msg: '仅超管可用', code: 'FORBIDDEN' } } },
    './auditLog': { auditFromActor: (_a, x) => x, writeAuditLog: async (_d, x) => { audits.push(x) } },
    './donationLedger': ledger,
    './pledgeCore': core
  })[n]
  const main = cjs(s.index, req).main
  const mine = cjs(s.mine, (n) => (n === 'wx-server-sdk' ? c.sdk : cjs(s.ledgerMine))).main
  return { ...c, main, mine, core, audits, guards }
}

const P = 'cloud://env.bucket/donation-proofs/202601/a.jpg'
const seedOf = () => ({
  orders: [
    { _id: 'o1', _openid: 'A', status: 'received', totalPrice: 1000, paidTime: '2025-03-01T10:00:00+08:00' },
    { _id: 'o2', _openid: 'A', status: 'refunded', totalPrice: 300, refundFee: 100, paidTime: '2025-12-31T23:59:00+08:00' },
    { _id: 'o3', _openid: 'B', status: 'paid', totalPrice: 88.88, paidTime: '2026-01-01T00:00:01+08:00' },
    { _id: 'o4', _openid: 'B', status: 'refunding', totalPrice: 500, paidTime: '2025-06-01T10:00:00+08:00' },
    { _id: 'o5', status: 'paid', totalPrice: 10, paidTime: '2025-06-01T10:00:00+08:00' },
    { _id: 'o6', _openid: 'C', status: 'pending_pay', totalPrice: 9999, createTime: '2025-06-01T10:00:00+08:00' },
    { _id: 'o7', _openid: 'D', status: 'paid', totalPrice: 0.3, paidTime: '2025-06-01T10:00:00+08:00' },
    ...Array.from({ length: 70 }, (_, i) => ({ _id: `p${String(i).padStart(3, '0')}`, _openid: `U${i}`, status: 'paid', totalPrice: 100, paidTime: '2025-05-01T10:00:00+08:00' }))
  ],
  users: [{ _id: 'ua', _openid: 'A', nickName: '山客', phone: '13812345678' }],
  user_messages: [],
  notification_logs: []
})
const DON = { year: 2025, recipient: '某某自然保护基金会', amount: '82.00', paidDate: '2026-01-05', note: '', proofs: [P], showOnPage: false, sendLetter: true }

async function run(s) {
  const errs = []
  const add = (ok, m) => { if (!ok) errs.push(m) }
  const attempt = async (label, fn) => { try { await fn() } catch (e) { errs.push(`${label}：${e.message}`) } }

  add(s.ledger === s.ledgerMine, 'D1 口径必须与顾客端同一份：两个 donationLedger.js 要逐字一致')

  await attempt('D2 汇总', async () => {
    const t = boot(s, seedOf(), { openid: 'boss' })
    const o = (await t.main({ action: 'overview', year: 2025 })).data
    // 1000 + 200 + 10 + 0.3 + 7000 = 8210.30
    add(o.total.netFen === 821030 && o.total.pledgeFen === 8210, `D2 2025 年净实付 / 应捐不对：${o.total.netFen} / ${o.total.pledgeFen}`)
    add(o.total.pendingCount === 1 && o.customerCount === 72 && o.unowned && o.unowned.pledgeFen === 10, 'D2 退款中 / 顾客数 / 认不出顾客的订单没有单列')
    add(o.letterTargets === 71, `D2 1% 不足 1 分的顾客不该收信：${o.letterTargets}`)
    const all = (await t.main({ action: 'overview', year: 0 })).data
    add(all.total.netFen === 829918 && all.years.includes(2025) && all.years.includes(2026), 'D2 历年累计不对')
    const c = (await t.main({ action: 'customers', year: 2025, page: 1, pageSize: 30 })).data
    add(c.total === 72 && c.list.length === 30 && c.list[0].name === '山客' && c.list[0].pledgeFen === 1200 && c.list[0].phone === '138****5678', 'D2 每位顾客应捐：排序 / 金额 / 手机打码不对')
    add(!JSON.stringify(c).includes('openid') && !JSON.stringify(c).includes('13812345678'), 'D2 顾客名单不得带 openid 或完整手机号')
    const k = (await t.main({ action: 'customers', year: 2025, keyword: '山客' })).data
    add(k.total === 1, 'D2 按昵称查找不对')
  })

  await attempt('D3 权限', async () => {
    const t = boot(s, seedOf(), { openid: 'staff' })
    for (const action of ['overview', 'customers', 'save', 'setShow', 'send', 'remove']) {
      const r = await t.main({ action, donation: DON, id: 'x', confirm: true })
      add(r.success === false && r.code === 'FORBIDDEN', `D3 非超管调 ${action} 必须被拒`)
    }
    add(!t.store.donation_disbursements && !t.store.user_messages.length, 'D3 被拒后不得有写入')
  })

  await attempt('D4 登记校验', async () => {
    const t = boot(s, seedOf(), { openid: 'boss' })
    const bad = [
      { proofs: [] }, { amount: '0' }, { amount: '1e5' }, { amount: '1.234' }, { recipient: '' }, { paidDate: '2099-01-01' },
      { paidDate: '2026-02-30' }, { year: 2099 }, { proofs: ['https://x/a.jpg'] }, { proofs: ['cloud://env.b/other/a.jpg'] }
    ]
    for (const b of bad) add((await t.main({ action: 'save', donation: { ...DON, ...b } })).success === false, `D4 应当拒绝：${JSON.stringify(b)}`)
    add(!(t.store.donation_disbursements || []).length, 'D4 校验不过不得入库')
  })

  await attempt('D5 公示', async () => {
    const t = boot(s, seedOf(), { openid: 'boss' })
    const none = await t.mine({ publicOnly: true })
    add(none.success && none.data.donations.length === 0, 'D5 集合没建时顾客端应回空')
    const { id } = (await t.main({ action: 'save', donation: DON })).data
    add((await t.mine({})).data.donations.length === 0, 'D5 没打开公示的捐款不得给顾客')
    await t.main({ action: 'setShow', id, show: true })
    const seen = (await t.mine({ publicOnly: true })).data.donations
    add(seen.length === 1 && seen[0].amountFen === 8200 && seen[0].proofs[0] === 'https://t/a.jpg', 'D5 公示后顾客应看到机构、金额与证明')
    add(!/cloud:\/\/|letter|createdBy|openid/.test(JSON.stringify(seen)), 'D5 顾客端不得带内部字段')
    add((await t.mine({ summaryOnly: true })).data.donations === undefined, 'D5 钱包合计不需要捐款列表')
    await t.main({ action: 'setShow', id, show: false })
    add((await t.mine({})).data.donations.length === 0, 'D5 撤下后顾客端应消失')
  })

  await attempt('D6 私信', async () => {
    let broken = true
    const t = boot(s, seedOf(), { openid: 'boss', failAdd: (n, d) => broken && n === 'user_messages' && d._openid === 'U3' })
    const off = (await t.main({ action: 'save', donation: { ...DON, sendLetter: false } })).data.id
    add((await t.main({ action: 'send', id: off, confirm: true })).success === false && !t.store.user_messages.length, 'D6 开关没开不得发')
    const { id } = (await t.main({ action: 'save', donation: DON })).data
    add(!t.store.user_messages.length, 'D6 保存时不得直接发出')
    add((await t.main({ action: 'send', id })).success === false && !t.store.user_messages.length, 'D6 没有确认不得发')
    const r1 = (await t.main({ action: 'send', id, confirm: true })).data
    add(r1.failed === 1 && r1.sent === 59 && r1.remaining === 12, `D6 第一批不对：${JSON.stringify(r1)}`)
    add((await t.main({ action: 'remove', id })).success === false, 'D6 已发私信的不得删除')
    add((await t.main({ action: 'save', id, donation: { ...DON, amount: '99' } })).success === false, 'D6 已发私信后金额不得改')
    add((await t.main({ action: 'save', id, donation: { ...DON, note: '补充说明' } })).success === true, 'D6 已发私信后说明仍可改')
    broken = false
    const r2 = (await t.main({ action: 'send', id, confirm: true })).data
    add(r2.remaining === 0 && r2.letterSent === 71, `D6 续发后应发完：${JSON.stringify(r2)}`)
    const who = t.store.user_messages.map((m) => m._openid)
    add(who.length === 71 && new Set(who).size === 71 && !who.includes('D') && !who.includes('B') && !who.includes(''), 'D6 每人只有一封，且只发当年有应捐的顾客')
    const a = t.store.user_messages.find((m) => m._openid === 'A')
    add(a && a.type === 'donation_report' && a.content.includes('¥12.00') && a.content.includes('某某自然保护基金会') && a.content.includes('¥82.00'), 'D6 信里要有本人 1% 与捐款事实')
    add(a && !a.content.includes('捐款证明可在'), 'D6 没公示时信里不得引导看证明')
    t.store.user_messages.splice(0, 5)
    add((await t.main({ action: 'send', id, confirm: true })).success === false && t.store.user_messages.length === 66, 'D6 发完后顾客删了信也不得再补发')
    add(['donations.save', 'donations.send'].every((x) => t.audits.some((y) => y.action === x)), 'D6 登记与发送要留审计')
  })

  await attempt('D7 顾客页', async () => {
    const V = cjs(s.view)
    const v = V.buildView({ pledgeFen: 100, years: [{ year: 2025, phase: 'closed' }, { year: 2024, phase: 'closed' }], donations: [{ id: 'd', year: 2025, amountFen: 8200, paidDate: '2026-01-05', recipient: 'X', proofs: ['u'] }] }, 'F')
    add(/已公示捐款 ¥82\.00/.test(v.years[0].phaseText) && /捐赠报告将经/.test(v.years[1].phaseText) && v.given[0].date === '2026.01.05', 'D7 年度卡片要随公示变化，没公示的年度不得说已捐')
    add(/view: \{ \.\.\.view, given: \[\] \}/.test(s.pageJs), 'D7 限时证明地址不得写进本机快照')
    add(/phase: 'guest' \}\)\s*this\.loadGiven\(\)/.test(s.pageJs), 'D7 未登录也要能看到公示')
  })

  add(/guardStaffPage\('super_admin'\)/.test(s.opsJs) && /confirmText: '发送'/.test(s.opsJs) && /action: 'send', id, confirm: true/.test(s.opsJs), 'D8 工作台页要先过超管门禁，发送要单独确认')
  add(/data-field="showOnPage"/.test(s.opsWxml) && /data-field="sendLetter"/.test(s.opsWxml) && /请先遮住银行账号/.test(s.opsWxml), 'D8 登记表要有两个开关和遮挡提醒')
  add(/donation_report: \{ label: '捐赠回执'/.test(s.msg) && /type === 'donation_report'\) \{\s*return 'subpackages\/business\/donations\/index'/.test(s.msg), 'D8 捐赠回执要能点进「我的捐赠」')
  await attempt('D8 菜单', async () => {
    const R = cjs(s.roles)
    add(R.canSeeMenu('super_admin', 'donationOps') === true && R.canSeeMenu('store_manager', 'donationOps') === false, 'D8 入口只给超管')
  })
  add(/"donation-ops\/index"/.test(s.app) && /"name": "manageDonations"/.test(s.rc), 'D8 页面与云函数要登记')
  const rule = JSON.parse(s.rule)
  add(rule.read === false && rule.write === false && JSON.parse(s.sensitive).serverOnly.includes('donation_disbursements'), 'D9 集合只许云函数读写')
  add(s.proxy.includes("'manageDonations'") && s.cdn.includes("'manageDonations'"), 'D9 ERP 代理两处要登记')
  await attempt('D9 导出', async () => {
    const m = await import(`data:text/javascript,${encodeURIComponent(s.erpCsv)}`)
    const csv = m.donationCsv([{ name: '=cmd()', phone: '', orderCount: 1, netFen: 100000, pledgeFen: 1000 }])
    add(csv.includes(`"'=cmd()"`) && csv.includes(',1000.00,10.00'), 'D9 导出要防公式注入、金额两位小数')
  })
  // 产品负责人 2026-12-27：1% 按小程序的实付计算。对外文案与 ERP 总览不得再写成门店 / 全部营收
  for (const k of ['siteViews', 'siteStrategy', 'siteHome', 'siteFranchise', 'siteInvestors', 'pledgeNote']) {
    const text = s[k].replace(/<[^>]+>/g, '')
    add(!/(营收|营业收入)\s*的\s*1%|1%\s*营收/.test(text) && /实付/.test(text), `D10 ${k} 的 1% 须按小程序实付表述`)
  }
  add(/donationDue = donationFrom\(headline\.netOnline\)/.test(s.erpMetrics), 'D10 ERP 总览应捐须按小程序净实付')
  return errs
}

const INJECT = [
  ['口径副本漂移', 'ledger', (c) => `${c}\n`, /D1/],
  ['认不出顾客的订单漏出合计', 'core', (c) => c.replace("const id = ownerOf(o)\n", "const id = ownerOf(o)\n    if (!id) continue\n"), /D2/],
  ['名单带出 openid', 'index', (c) => c.replace('key: `${page}_${i}`,', 'key: `${page}_${i}`, openid: r.openid,'), /不得带 openid/],
  ['去掉超管限制', 'index', (c) => c.replace("if (!guard.ok) return", 'if (false) return'), /D3/],
  ['没有证明也能公示', 'core', (c) => c.replace('(showOnPage || sendLetter) && !proofs.length', 'false'), /D4/],
  ['未公示的捐款露给顾客', 'mine', (c) => c.replace('.where({ showOnPage: true })', '.where({})'), /D5/],
  ['保存即发送开关失效', 'index', (c) => c.replace('if (d.sendLetter !== true)', 'if (false)'), /开关没开不得发/],
  ['不用确认就发', 'index', (c) => c.replace('if (ev.confirm !== true)', 'if (false)'), /没有确认不得发/],
  ['发完还能补发', 'index', (c) => c.replace('if (d.letterDoneAt)', 'if (false)'), /不得再补发/],
  ['固定 _id 丢失', 'core', (c) => c.replace('`${LETTER_TYPE}_${donationId}_${openid}`', '`${LETTER_TYPE}_${Math.random()}`'), /D6/],
  ['没公示也说已捐', 'view', (c) => c.replace('if (givenFen > 0)', 'if (true)'), /D7/],
  ['证明地址进快照', 'pageJs', (c) => c.replace('{ ...view, given: [] }', 'view'), /D7/],
  ['集合放开读取', 'rule', (c) => c.replace('"read": false', '"read": true'), /D9/],
  ['官网改回门店营收', 'siteViews', (c) => c.replace('顾客在小程序实付金额的 1%', '每家城市门店年营收的 1%'), /D10/],
  ['ERP 总览改回账本', 'erpMetrics', (c) => c.replace('donationFrom(headline.netOnline)', 'donationFrom(headline.ledgerNet)'), /D10/]
]

const src = loadSrc()
const errs = await run(src)
if (errs.length) {
  errs.forEach((e) => console.error(TAG, '✗', e))
  process.exit(1)
}
if (process.argv.includes('--selftest')) {
  let bad = 0
  for (const [name, key, fn, want] of INJECT) {
    const code = fn(src[key])
    const got = code === src[key] ? ['（注入没有生效）'] : await run({ ...src, [key]: code })
    const ok = got.some((e) => want.test(e))
    if (!ok) { bad += 1; console.error(TAG, `✗ 注入「${name}」没有被发现：${got.join(' | ')}`) }
  }
  if (bad) process.exit(1)
  console.log(TAG, `自检通过：${INJECT.length} 个注入全部被发现`)
} else console.log(TAG, '通过：应捐汇总、登记、公示、私信与接线')
