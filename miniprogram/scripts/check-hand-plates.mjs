#!/usr/bin/env node
/**
 * 博物日历手绘图版守卫（2026-12-25）：真跑云函数规则（内存库）+ 真跑端上图片处理 + 接线核对。
 *
 *  H1 流转：派单 → 草图 → 核对 → 手绘 → 终审 → 可以装裱 → 成品照 → 排期 → 上线 / 下线；跳步一律拒绝且不写库
 *  H2 权限：只能交派给自己的；执笔人不能审自己的画（超管也不行）；index.js 审核动作要超管、标本师动作要标本师身份
 *  H3 原图：字节数对不上 / 短边不足 1600 / 不是 JPG·PNG / 别的目录或外链，都进不了终审；处理后的图要是透明方图
 *  H4 退回与作废必须写原因；受保护物种未核对来源不能派单；同一天只上线一张；一件商品只关联一件原作
 *  H5 顾客端只读：没到日子（北京时间）不给图；不带 openid、原图、买家、价格；在售与否跟商品库存走
 *  H6 图片处理：斜拍也能还原比例（误差 < 1.5%）、纸底去净、围住的白花瓣保留、擦掉 / 找回生效
 *  H7 接线：物种表与日历一致、集合三处同步、规则全拒、入口仅超管、原图不压缩、日历先线描后手绘且失败回线描
 *  H8 自主上传：没有档案不能传；跳过草图、仍要超管终审；对上日历且那天空着 → 直接上线，否则进图库；受保护物种终审时核对；
 *     图库可由超管排期、下线回图库；自己只能撤自己起的、还没交的；图库不给原图与参考来源；同名才算对上
 * --selftest：逐条内存注入，全部应被抓到（不写盘）
 */
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from './gen-hand-plate-days.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const MP = 'miniprogram/'
const FILES = {
  core: MP + 'cloudfunctions/manageHandPlates/plateCore.js',
  index: MP + 'cloudfunctions/manageHandPlates/index.js',
  species: MP + 'cloudfunctions/manageHandPlates/calendarSpecies.js',
  proc: MP + 'subpackages/b2bdesk/utils/plateProcess.js',
  api: MP + 'subpackages/b2bdesk/utils/plateApi.js',
  edit: MP + 'subpackages/b2bdesk/artisan/plates/edit/index.js',
  review: MP + 'subpackages/b2bdesk/artisan/plates/review/index.js',
  list: MP + 'subpackages/b2bdesk/artisan/plates/index.js',
  lib: MP + 'subpackages/b2bdesk/artisan/plates/library/index.js',
  roles: MP + 'utils/workspaceRoles.js',
  hub: MP + 'subpackages/manager/manager/hubNav.js',
  cfg: MP + 'subpackages/manager/manager/managerPageConfig.js',
  app: MP + 'app.json',
  calJs: MP + 'subpackages/content/calendar/index/index.js',
  calWxml: MP + 'subpackages/content/calendar/index/index.wxml',
  card: MP + 'subpackages/content/calendar/utils/calendarCard.js',
  shareCard: MP + 'utils/brandShareCard.js',
  rules: 'cloudbase/rules/hand_plates.json',
  schema: 'cloudbase/schema/hand_plates.md',
  sens: 'cloudbase/sensitive-collections.json',
  cloud: 'admin/src/cloud.js',
  rc: MP + 'cloudbaserc.json'
}
const load = () => Object.fromEntries(Object.entries(FILES).map(([k, p]) => [k, existsSync(join(ROOT, p)) ? readFileSync(join(ROOT, p), 'utf8') : '']))

function run(code, req) {
  const m = { exports: {} }
  new Function('module', 'exports', 'require', code)(m, m.exports, req || (() => ({})))
  return m.exports
}

// ———————————— 内存库（只实现用到的那几种查询） ————————————
function memDb(tables) {
  const op = (t, v) => ({ __op: t, v })
  const hit = (row, w) => Object.keys(w).every((k) => {
    const c = w[k]
    if (c && c.__op === 'neq') return row[k] !== c.v
    if (c && c.__op === 'in') return c.v.includes(row[k])
    if (c && c.__op === 're') return new RegExp(c.v.regexp, c.v.options).test(row[k])
    return row[k] === c
  })
  const copy = (x) => JSON.parse(JSON.stringify(x))
  return {
    RegExp: (v) => op('re', v),
    command: { neq: (v) => op('neq', v), in: (v) => op('in', v) },
    collection(name) {
      const T = (tables[name] = tables[name] || [])
      const query = (w, sort, lim, from = 0) => ({
        orderBy: (k, d) => query(w, [k, d], lim, from),
        limit: (n) => query(w, sort, n, from),
        skip: (n) => query(w, sort, lim, n),
        get: async () => {
          let r = T.filter((x) => hit(x, w))
          if (sort) r = r.slice().sort((a, b) => (a[sort[0]] < b[sort[0]] ? -1 : a[sort[0]] > b[sort[0]] ? 1 : 0) * (sort[1] === 'desc' ? -1 : 1))
          return { data: copy(r.slice(from, from + (lim || 100))) }
        },
        update: async ({ data }) => {
          const r = T.filter((x) => hit(x, w))
          r.forEach((x) => Object.assign(x, copy(data)))
          return { stats: { updated: r.length } }
        }
      })
      return Object.assign(query({}), {
        where: (w) => query(w),
        doc: (id) => ({ get: async () => { const r = T.find((x) => x._id === id); if (!r) throw new Error('not exist'); return { data: copy(r) } } }),
        add: async ({ data }) => { if (T.some((x) => x._id === data._id)) throw new Error('duplicate key'); T.push(copy(data)); return { _id: data._id } }
      })
    }
  }
}

function png(w, h, alpha, pad) {
  const b = Buffer.alloc(33 + (pad || 0))
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]).copy(b)
  b.writeUInt32BE(w, 16)
  b.writeUInt32BE(h, 20)
  b[25] = alpha ? 6 : 2
  return b
}
function jpg(w, h, pad) {
  const b = Buffer.alloc(24 + (pad || 0))
  Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 11, 8]).copy(b)
  b.writeUInt16BE(h, 13)
  b.writeUInt16BE(w, 15)
  return b
}

async function checkCore(S, e) {
  const need = (cond, msg) => { if (!cond) e.push(msg) }
  const species = run(S.species)
  const { createPlates } = run(S.core, (p) => (p === './calendarSpecies' ? species : {}))
  const T = {
    framers: [{ _id: 'f1', name: '林', staffOpenid: 'art1' }, { _id: 'f2', name: '无账号' }],
    products: [{ _id: 'p1', stock: 1, isOffShelf: false }, { _id: 'p2', stock: 0 }]
  }
  const files = {}
  let clock = Date.parse('2027-02-01T00:00:00Z')
  const P = createPlates({ db: memDb(T), download: async (id) => { if (!files[id]) throw new Error('404'); return files[id] }, now: () => clock })
  const art = { openid: 'art1', name: '林' }
  const adm = { openid: 'adm', name: '超管' }
  const bad = async (label, fn, code) => {
    const before = JSON.stringify(T)
    try { await fn(); e.push(`${label}：应被拒绝`) } catch (x) {
      if (code && x.code !== code) e.push(`${label}：拒绝原因不对（${x.code} ${x.message}）`)
      if (!/[\u4e00-\u9fa5]/.test(x.message)) e.push(`${label}：提示不是中文大白话（${x.message}）`)
    }
    if (JSON.stringify(T) !== before) e.push(`${label}：被拒绝仍写了库`)
  }
  const put = (no, name, buf) => { const id = `cloud://env.b/hand-plates/${no}/${name}`; files[id] = buf; return id }

  await bad('H4 受保护物种未核对来源', () => P.assign(adm, { mmdd: '0104', framerId: 'f1' }), 'GUARDED')
  await bad('H4 未绑定账号的标本师', () => P.assign(adm, { mmdd: '0204', framerId: 'f2' }))
  await bad('H1 不存在的日子', () => P.assign(adm, { mmdd: '0230', framerId: 'f1' }))
  const { no } = await P.assign(adm, { mmdd: '0204', framerId: 'f1', brief: 'x' })
  const second = await P.assign(adm, { mmdd: '0204', framerId: 'f1' })
  need(no === 'SH-P-0001' && second.no === 'SH-P-0002', 'H1 编号应从 SH-P-0001 递增')
  const row = () => T.hand_plates.find((r) => r._id === no)

  const sk = put(no, 'sketch_a.jpg', jpg(900, 700))
  await bad('H2 交别人的单', () => P.submitSketch({ openid: 'art2' }, { no, fileID: sk }), 'FORBIDDEN')
  await bad('H1 没交草图就交手绘', () => P.submitPlate(art, { no }), 'BAD_STATUS')
  await P.submitSketch(art, { no, fileID: sk })
  await bad('H2 自己审自己的草图', () => P.reviewSketch(art, { no, pass: true }), 'SELF_REVIEW')
  await bad('H4 退回草图没写原因', () => P.reviewSketch(adm, { no, pass: false, reason: ' ' }))
  await P.reviewSketch(adm, { no, pass: false, reason: '花瓣应为六片' })
  need(row().status === 'sketch' && row().reject === '花瓣应为六片', 'H4 退回草图后应回到待交并带上原因')
  await P.submitSketch(art, { no, fileID: sk })
  await P.reviewSketch(adm, { no, pass: true })

  const big = jpg(3000, 4000, 5000)
  const o = put(no, 'original_a.jpg', big)
  const pl = put(no, 'plate_a.png', png(1200, 1200, true))
  const f = { no, originalID: o, originalBytes: big.length, plateID: pl, medium: '水彩', sizeText: '21 × 29.7 厘米', source: '馆藏标本', memo: '手'.repeat(50) }
  await bad('H3 原图没传完整', () => P.submitPlate(art, { ...f, originalBytes: big.length + 1 }))
  await bad('H3 原图太小', () => { const b = jpg(1200, 1500); return P.submitPlate(art, { ...f, originalID: put(no, 'original_s.jpg', b), originalBytes: b.length }) })
  await bad('H3 不是图片', () => { const b = Buffer.from('x'.repeat(60)); return P.submitPlate(art, { ...f, originalID: put(no, 'original_t.jpg', b), originalBytes: b.length }) })
  await bad('H3 别的单的目录', () => { const id = put('SH-P-0002', 'original_a.jpg', big); return P.submitPlate(art, { ...f, originalID: id }) })
  await bad('H3 外链', () => P.submitPlate(art, { ...f, originalID: 'https://a.com/hand-plates/SH-P-0001/a.jpg' }))
  await bad('H3 处理图没有透明底', () => P.submitPlate(art, { ...f, plateID: put(no, 'plate_b.png', png(1200, 1200, false)) }))
  await bad('H3 处理图不是方的', () => P.submitPlate(art, { ...f, plateID: put(no, 'plate_c.png', png(1200, 900, true)) }))
  await bad('H3 没填画材', () => P.submitPlate(art, { ...f, medium: '' }))
  const wk = put(no, 'work_a.jpg', jpg(2000, 2600))
  await bad('H1 终审前交成品照', () => P.submitWork(art, { no, fileID: wk }), 'BAD_STATUS')
  await P.submitPlate(art, f)
  need(row().memo.length === 30, 'H1 手记应截到 30 字')
  await bad('H1 终审中交成品照', () => P.submitWork(art, { no, fileID: wk }), 'BAD_STATUS')
  await bad('H2 自己终审自己的画', () => P.reviewPlate(art, { no, pass: true }), 'SELF_REVIEW')
  await bad('H1 终审前排期', () => P.publish(adm, { no }), 'BAD_STATUS')
  await P.reviewPlate(adm, { no, pass: true })
  need(row().status === 'mount', 'H1 终审通过后应为「可以装裱」')
  await bad('H1 没有成品照就排期', () => P.publish(adm, { no }), 'BAD_STATUS')
  await P.submitWork(art, { no, fileID: wk })
  await P.linkProduct(adm, { no, productId: 'p1' })
  await bad('H4 关联不存在的商品', () => P.linkProduct(adm, { no, productId: 'zzz' }))
  await P.publish(adm, { no })
  need(row().status === 'live', 'H1 排期后应为已上线')
  await bad('H4 已上线直接作废', () => P.discard(adm, { no, reason: '不要了' }), 'BAD_STATUS')

  // 第二件走到待排期：同一天不能再上线，同一商品不能再关联
  Object.assign(T.hand_plates.find((r) => r._id === second.no), { status: 'finished' })
  await bad('H4 同一天上线两张', () => P.publish(adm, { no: second.no }))
  await bad('H4 一件商品关联两件原作', () => P.linkProduct(adm, { no: second.no, productId: 'p1' }))
  await bad('H4 作废没写原因', () => P.discard(adm, { no: second.no, reason: '' }))

  // 并发：两人同时点，后到的不能覆盖
  const third = (await P.assign(adm, { mmdd: '0306', framerId: 'f1' })).no
  const sk3 = put(third, 'sketch_a.jpg', jpg(900, 700))
  const both = await Promise.allSettled([P.submitSketch(art, { no: third, fileID: sk3 }), P.submitSketch(art, { no: third, fileID: sk3 })])
  need(both.filter((r) => r.status === 'fulfilled').length === 1, 'H1 同一步同时提交两次应只成一次')

  // H5 顾客端
  clock = Date.parse('2027-02-03T15:59:00Z') // 北京 2 月 3 日 23:59
  let c = await P.calendar()
  need(c.days.join() === '0204', 'H5 圆点应提前给出')
  need(c.plates.length === 0, 'H5 没到日子不应给图')
  clock = Date.parse('2027-02-03T16:01:00Z') // 北京 2 月 4 日 00:01
  c = await P.calendar()
  need(c.plates.length === 1 && c.plates[0].plate === pl && c.plates[0].artist === '林', 'H5 到当天（北京时间）应给图与署名')
  need(c.plates[0] && c.plates[0].state === 'sale' && c.plates[0].productId === 'p1', 'H5 有库存且在架应为在售')
  const s = JSON.stringify(c)
  need(!/art1|adm|original|openid|price|brief|reject/.test(s), 'H5 顾客端返回里不该有内部字段：' + (s.match(/art1|adm|original|openid|price|brief|reject/) || [''])[0])
  T.products[0].stock = 0
  c = await P.calendar()
  need(c.plates[0] && c.plates[0].state === 'gone' && c.plates[0].productId === '', 'H5 卖出后应为已被收藏且不再给商品')
  await P.unpublish(adm, { no })
  c = await P.calendar()
  need(!c.days.length && !c.plates.length, 'H5 下线后不应再出现')
}

async function checkSelf(S, e) {
  const need = (cond, msg) => { if (!cond) e.push(msg) }
  const species = run(S.species)
  const core = run(S.core, (p) => (p === './calendarSpecies' ? species : {}))
  const T = { framers: [{ _id: 'f1', name: '林', staffOpenid: 'art1' }, { _id: 'f3', name: '周', staffOpenid: 'art3' }], products: [] }
  const files = {}
  let clock = Date.parse('2027-01-01T00:00:00Z')
  const P = core.createPlates({ db: memDb(T), download: async (id) => { if (!files[id]) throw new Error('404'); return files[id] }, now: () => (clock += 1000) })
  const art = { openid: 'art1', name: '林' }
  const adm = { openid: 'adm', name: '超管' }
  const row = (no) => T.hand_plates.find((r) => r._id === no)
  const bad = async (label, fn, code) => {
    const before = JSON.stringify(T)
    try { await fn(); e.push(`${label}：应被拒绝`) } catch (x) {
      if (code && x.code !== code) e.push(`${label}：拒绝原因不对（${x.code} ${x.message}）`)
      if (!/[\u4e00-\u9fa5]/.test(x.message)) e.push(`${label}：提示不是中文大白话（${x.message}）`)
    }
    if (JSON.stringify(T) !== before) e.push(`${label}：被拒绝仍写了库`)
  }
  const send = async (who, no) => {
    const big = jpg(3000, 4000, 50)
    const o = `cloud://e.b/hand-plates/${no}/original_a.jpg`
    const p = `cloud://e.b/hand-plates/${no}/plate_a.png`
    files[o] = big
    files[p] = png(1200, 1200, true)
    await P.submitPlate(who, { no, originalID: o, originalBytes: big.length, plateID: p, medium: '水彩', sizeText: 'A4', source: '私人参考照' })
  }
  const make = async (nameZh, who = art, nameLatin) => { const r = await P.createSelf(who, { nameZh, nameLatin }); await send(who, r.no); return r.no }

  await bad('H8 没有标本师档案也能传', () => P.createSelf({ openid: 'x' }, { nameZh: '梅' }))
  await bad('H8 没写画的是什么', () => P.createSelf(art, { nameZh: ' ' }))
  const zh = (n) => (core.matchSpecies(n) || {}).mmdd
  need(zh('迎春花') === '0204' && zh(' 迎春花 标本') === '0204' && !zh('迎春') && !zh('不存在的花'), 'H8 名字完全对得上才算同一种')
  need((core.matchSpecies('梅花', 'Prunus mume') || {}).mmdd === '0107', 'H8 学名对得上也算')
  const m = await P.match({ keyword: '蝶' })
  need(m.species.length === 6 && !m.exact && m.species.every((s) => /蝶/.test(s.nameZh)), 'H8 只打了一个字不该自动对上，应给几个备选')

  // 对得上、那天空着 → 终审通过直接上线
  const a = await P.createSelf(art, { nameZh: '迎春花' })
  need(a.mmdd === '0204' && row(a.no).status === 'paint' && row(a.no).origin === 'self' && row(a.no).artistName === '林', 'H8 自主上传应直接到「待拍手绘」并带上日历那天')
  await bad('H8 没交就终审', () => P.reviewPlate(adm, { no: a.no, pass: true }), 'BAD_STATUS')
  await send(art, a.no)
  need(!(await P.calendar()).days.length, 'H8 没过终审不能出现在日历')
  await bad('H8 自己终审自己上传的', () => P.reviewPlate(art, { no: a.no, pass: true }), 'SELF_REVIEW')
  let out = await P.reviewPlate(adm, { no: a.no, pass: true })
  need(out.status === 'live' && out.mmdd === '0204' && (await P.calendar()).days.join() === '0204', 'H8 对得上且那天空着，通过后应自动进日历')
  need((await P.match({ keyword: '迎春花' })).exact.taken === true, 'H8 应提示这一天已有别的手绘')

  // 同一天第二张 → 图库；不顶掉已上线的
  const b = await make('迎春花')
  out = await P.reviewPlate(adm, { no: b, pass: true })
  need(out.status === 'library' && row(a.no).status === 'live' && row(b).status === 'library', 'H8 那天已有手绘，应进图库而不是顶掉')
  await bad('H8 从图库排到已占用的一天', () => P.publish(adm, { no: b }))
  // 对不上 → 图库 → 超管指定一天；下线回图库
  const c = await make('我画的小花')
  await P.reviewPlate(adm, { no: c, pass: true })
  need(row(c).status === 'library' && row(c).mmdd === '', 'H8 对不上日历，应进图库')
  await bad('H8 没选日子就排', () => P.publish(adm, { no: c }))
  await bad('H8 排到受保护的一天没核对', () => P.publish(adm, { no: c, mmdd: '0104' }), 'GUARDED')
  await P.publish(adm, { no: c, mmdd: '0107' })
  need(row(c).status === 'live' && row(c).nameZh === '梅' && row(c).mmdd === '0107', 'H8 图库排期后应跟日历同名同日')
  await P.unpublish(adm, { no: c })
  need(row(c).status === 'library', 'H8 自主上传的下线后应回图库')
  // 受保护
  const g = await make('鹦鹉螺')
  await bad('H8 受保护的没核对来源就通过', () => P.reviewPlate(adm, { no: g, pass: true }), 'GUARDED')
  await P.reviewPlate(adm, { no: g, pass: true, sourceChecked: true })
  need(row(g).status === 'live', 'H8 核对过来源应能通过')
  // 退回、撤掉
  const d = await make('山茶')
  await P.reviewPlate(adm, { no: d, pass: false, reason: '边缘没去净' })
  need(row(d).status === 'paint', 'H8 退回应回到待拍')
  await bad('H8 撤别人的', () => P.withdraw({ openid: 'art3' }, { no: d }), 'FORBIDDEN')
  await bad('H8 撤已经上线的', () => P.withdraw(art, { no: a.no }), 'BAD_STATUS')
  await P.withdraw(art, { no: d })
  need(row(d).status === 'void', 'H8 自己起的、没交的应能撤')
  const job = await P.assign(adm, { mmdd: '0306', framerId: 'f1' })
  Object.assign(row(job.no), { status: 'paint' })
  await bad('H8 撤掉派单', () => P.withdraw(art, { no: job.no }))
  // 图库
  const ids = async (ev) => (await P.library(ev)).rows.map((r) => r._id).sort().join()
  need((await ids({})) === [a.no, b, c, g].sort().join(), 'H8 图库应是终审通过的全部，不含在途与作废')
  need((await ids({ kind: 'live' })) === [a.no, g].sort().join() && (await ids({ kind: 'free' })) === [b, c].sort().join(), 'H8 图库筛选不对')
  need((await ids({ keyword: '鹦鹉' })) === g && (await ids({ keyword: '.*' })) === '', 'H8 图库搜索不对')
  for (let i = 0; i < 31; i++) T.hand_plates.push({ ...row(b), _id: `SH-P-9${String(i).padStart(3, '0')}`, updatedAt: i })
  const p1 = await P.library({})
  const p2 = await P.library({ skip: p1.rows.length })
  need(p1.more && !p2.more && new Set([...p1.rows, ...p2.rows].map((r) => r._id)).size === 35, 'H8 图库翻页有漏或重复')
  T.hand_plates = T.hand_plates.filter((r) => !/SH-P-9/.test(r._id))
  for (let i = 0; i < 10; i++) await P.createSelf({ openid: 'art3', name: '周' }, { nameZh: '草' + i })
  await bad('H8 没拍完的越攒越多', () => P.createSelf({ openid: 'art3', name: '周' }, { nameZh: '草' }))
  // 接口层
  const lib = (/async function library\(ev\) \{[\s\S]*?\n\}/.exec(S.index) || [''])[0]
  need(lib && !/original|sketch|source|reject|brief/.test(lib), 'H8 给所有标本师看的图库不能带原图、参考来源、退回原因')
  const list = (S.index.match(/const ARTIST = \[([^\]]*)\]/) || ['', ''])[1]
  need(['match', 'createSelf', 'withdraw', 'library'].every((x) => list.includes(`'${x}'`)) && /const ADMIN = \[[^\]]*'stock'/.test(S.index), 'H8 自主上传是标本师动作、图库排期是超管动作')
  need(/guardArtisanWorkspace\(\)/.test(S.lib) && /plates\/library\/index"/.test(S.app), 'H8 图库页缺门禁或没登记')
}

function checkProcess(S, e) {
  const need = (cond, msg) => { if (!cond) e.push(msg) }
  const P = run(S.proc)
  // 针孔相机斜拍 A4
  const W = 3000
  const H = 4000
  const f = 0.72 * H
  const shot = (ax, ay) => [[-105, -148.5], [105, -148.5], [105, 148.5], [-105, 148.5]].map(([X, Y]) => {
    let y = Y * Math.cos(ax)
    let z = Y * Math.sin(ax)
    const x = X * Math.cos(ay) + z * Math.sin(ay)
    z = -X * Math.sin(ay) + z * Math.cos(ay) + 380
    return { x: 0.5 + (f * x) / z / W, y: 0.5 + (f * y) / z / H }
  })
  ;[[0, 0], [0.26, 0], [0.2, 0.17], [0.3, -0.22]].forEach(([a, b]) => {
    const err = Math.abs(P.trueAspect(shot(a, b), W, H) / (105 / 148.5) - 1)
    need(err < 0.015, `H6 斜拍还原比例误差 ${(err * 100).toFixed(1)}%`)
  })
  need(!P.cornersOk([{ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 1, y: 0 }, { x: 0, y: 1 }]), 'H6 交叉的四角应判为不对')

  // 发黄、左右明暗不一的纸上：一朵墨线围住的白花 + 一块红
  const n = 200
  const src = new Uint8ClampedArray(n * n * 4)
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const p = (y * n + x) * 4
      const r = Math.hypot(x - 100, y - 100)
      let c = [250, 247, 240]
      if (r < 40 && r > 36) c = [40, 36, 32]
      if (Math.abs(x - 40) < 12 && Math.abs(y - 150) < 12) c = [190, 40, 40]
      const L = 0.95 - (0.3 * x) / n
      src[p] = c[0] * L
      src[p + 1] = c[1] * L * 0.95
      src[p + 2] = c[2] * L * 0.82
      src[p + 3] = 255
    }
  }
  P.whiten(src, n, n)
  const at = (d, x, y) => Array.from(d.slice((y * n + x) * 4, (y * n + x) * 4 + 4))
  need(Math.min(...at(src, 5, 5).slice(0, 3), ...at(src, 195, 195).slice(0, 3)) > 238, 'H6 校色后纸应接近纯白、两侧一致')
  const mask = new Uint8Array(n * n)
  let out = P.cutout(src, n, {}, mask)
  need(at(out, 5, 5)[3] === 0 && at(out, 195, 100)[3] === 0, 'H6 纸底应去净')
  need(at(out, 100, 100)[3] === 255, 'H6 墨线围住的白花应保留')
  const red = at(out, 40, 150)
  need(red[3] === 255 && red[0] > 150 && red[1] < 70, 'H6 颜料应保留')
  need(P.erasePatch(src, mask, n, 40, 150) === 0, 'H6 点到颜料上不应擦掉')
  need(P.erasePatch(src, mask, n, 100, 100) > 1000, 'H6 点白块应整块擦掉')
  out = P.cutout(src, n, {}, mask)
  need(at(out, 100, 100)[3] === 0, 'H6 擦掉应生效')
  P.brush(mask, n, 100, 100, 6, 2)
  out = P.cutout(src, n, {}, mask)
  need(at(out, 100, 100)[3] === 255 && at(out, 100, 80)[3] === 0, 'H6 找回应只作用在涂过的地方')
  P.brush(mask, n, 10, 10, 4, 2)
  need(at(P.cutout(src, n, {}, mask), 10, 10)[3] === 255, 'H6 找回应能把去掉的地方找回来')
  const box = P.contentBox(src, n, n)
  need(box.cx > 60 && box.cx < 110 && box.size > 100 && box.size < 190, 'H6 自动取景应框住主体')
}

function checkWiring(S, e) {
  const need = (cond, msg) => { if (!cond) e.push(msg) }
  need(S.species === build(), 'H7 物种表与日历不一致（重新生成：node miniprogram/scripts/gen-hand-plate-days.mjs）')
  let r = {}
  try { r = JSON.parse(S.rules) } catch (x) { /* 下一行报 */ }
  need(r.read === false && r.write === false, 'H7 hand_plates 规则必须读写全拒')
  need(S.schema && /HAND_PLATES: 'hand_plates'/.test(S.cloud) && /"serverOnly": \[[^\]]*"hand_plates"/.test(S.sens), 'H7 集合登记不全（schema / COLLECTIONS / serverOnly）')
  need(/"name": "manageHandPlates"/.test(S.rc), 'H7 cloudbaserc 未登记云函数')
  const adm = (S.index.match(/const ADMIN = \[([^\]]*)\]/) || ['', ''])[1]
  ;['list', 'assign', 'reviewSketch', 'reviewPlate', 'linkProduct', 'publish', 'unpublish', 'discard'].forEach((a) => need(adm.includes(`'${a}'`), `H2 ${a} 必须是超管动作`))
  need(/ADMIN\.indexOf\(action\) !== -1 \? \{ requireSuperAdmin: true \}/.test(S.index), 'H2 超管动作必须 requireSuperAdmin')
  need(/ARTIST\.indexOf\(action\) !== -1 && !hasRole\(actor, STORED_ROLE_SPECIMEN_ARTISAN\)/.test(S.index), 'H2 标本师动作必须验标本师身份')
  need(/plates\/index",\s*"artisan\/plates\/edit\/index",\s*"artisan\/plates\/review\/index"/.test(S.app), 'H7 app.json 缺页面')
  need(/HAND_PLATES: 'handPlates'/.test(S.roles) && !/MANAGER_MENUS = \[[^\]]*HAND_PLATES/.test(S.roles), 'H7 入口应只进超管菜单')
  need(/keys: \['handPlates'\], tap: 'goHandPlatesGuarded'/.test(S.hub), 'H7 工作台缺「手绘图版」入口')
  need(/goHandPlatesGuarded\(\) \{\s*if \(!canSeeMenu\(this\.data\.workspaceRole, MENU_KEYS\.HAND_PLATES\)\)/.test(S.cfg), 'H7 入口必须先判权限')
  need(/guardStaffPage\('super_admin'\)/.test(S.review), 'H7 审核页必须先判超管')
  need(/guardArtisanWorkspace\(\)/.test(S.edit) && /guardArtisanWorkspace\(\)/.test(S.list), 'H7 标本师页必须先判身份')
  need(/sizeType: \['original'\]/.test(S.api) && !/compressImage|'compressed'/.test(S.api + S.edit), 'H3 原图不得压缩')
  need(/originalBytes: this\._original\.bytes/.test(S.edit), 'H3 提交要带原图字节数给服务端核对')
  ;[S.edit, S.review, S.list, S.lib, S.api].forEach((c) => need(!/wx\.show(Toast|Modal|Loading)\(/.test(c), 'H7 新页面不用系统弹框'))
  need(/art-line[^>]*wx:if="\{\{plate\}\}"/.test(S.calWxml) && /onHandError\(\) \{\s*this\.setData\(\{ hand: null, handReady: false/.test(S.calJs), 'H7 日历应先出线描、手绘失败回线描')
  need(/if \(hand\) \{\s*ctx\.drawImage\(hand/.test(S.card) && /handImg: local \? await loadImage/.test(S.card), 'H7 分享卡 / 海报：有手绘用手绘，没下载到用线描')
  need(/module\.exports = \{[^}]*toLocalPath/.test(S.shareCard), 'H7 下载函数要导出，否则分享卡画不出手绘')
  need(!/price|¥/.test((S.calWxml.match(/看原作（2026-12-25）[\s\S]*?离屏/) || [''])[0]), 'H7 看原作里不写价格')
}

async function check(S) {
  const e = []
  try { await checkCore(S, e) } catch (x) { e.push('规则真跑中断：' + x.message) }
  try { await checkSelf(S, e) } catch (x) { e.push('H8 自主上传真跑中断：' + x.message) }
  try { checkProcess(S, e) } catch (x) { e.push('图片处理中断：' + x.message) }
  try { checkWiring(S, e) } catch (x) { e.push('接线核对中断：' + x.message) }
  return e
}

const S = load()
if (process.argv.includes('--selftest')) {
  const rep = (k, a, b) => { if (!S[k].includes(a)) throw new Error(`自检锚点失效：${k} ${a.slice(0, 50)}`); return { ...S, [k]: S[k].replace(a, b) } }
  const cases = [
    ['可以审自己的画', rep('core', "if (row.artistOpenid === actor.openid) throw", 'if (false) throw')],
    ['能交别人的单', rep('core', "if (row.artistOpenid !== actor.openid) throw", 'if (false) throw')],
    ['不核对原图字节数', rep('core', 'if (Number(ev.originalBytes) !== original.bytes) throw', 'if (false) throw')],
    ['小图也收', rep('core', 'const MIN_EDGE = 1600', 'const MIN_EDGE = 100')],
    ['不查目录', rep('core', "|| path.indexOf(`hand-plates/${no}/`) !== 0", '')],
    ['终审前能交成品照', rep('core', "move(row, ['mount', 'finished', 'library'], {", "move(row, ['plateReview', 'mount', 'finished', 'library'], {")],
    ['退回不要原因', rep('core', 'if (r.length < 2) throw', 'if (false) throw')],
    ['受保护不拦', rep('core', 'if (sp.guarded && ev.sourceChecked !== true) throw', 'if (false) throw')],
    ['同一天两张', rep('core', 'if (used && used !== row._id) throw', 'if (false) throw')],
    ['没到日子就给图', rep('core', 'r.plate && dateOf(r.mmdd) <= today', 'r.plate')],
    ['按 UTC 判日期', rep('core', '+ 8 * 3600 * 1000', '')],
    ['顾客端带出 openid', rep('core', 'no: r._id, mmdd: r.mmdd, artist: r.artistName, framerId', 'no: r._id, artistOpenid: r.artistOpenid, mmdd: r.mmdd, artist: r.artistName, framerId')],
    ['并发互相覆盖', rep('core', "where({ _id: row._id, status: row.status, rev: row.rev || 0 })", 'where({ _id: row._id })')],
    ['拍歪不校比例', rep('proc', 'const len = (v) => Math.sqrt((v[0] * v[0] + v[1] * v[1]) / f2 + v[2] * v[2])', 'const len = (v) => Math.hypot(v[0], v[1])')],
    ['白花被去掉', rep('proc', 'bg[i] ? smooth(lo, hi, dist[i]) : 1', 'smooth(lo, hi, dist[i])')],
    ['不校色', rep('proc', '  const N = 12\n', '  if (w) return data\n  const N = 12\n')],
    ['找回不生效', rep('proc', 'm === 2 ? 1 : ', '')],
    ['审核不要超管', rep('index', '{ requireSuperAdmin: true }', '{}')],
    ['终审成了标本师动作', rep('index', "'reviewSketch', 'reviewPlate', 'linkProduct'", "'linkProduct'")],
    ['客户端可读', rep('rules', '"read": false', '"read": true')],
    ['店长能看到入口', rep('roles', 'const STORE_MANAGER_MENUS = [', 'const STORE_MANAGER_MENUS = [\n  MENU_KEYS.HAND_PLATES,')],
    ['原图被压缩', rep('api', "sizeType: ['original']", "sizeType: ['compressed']")],
    ['物种表过期', rep('species', '迎春花', '迎春')],
    ['下载函数没导出', rep('shareCard', '  toLocalPath,\n', '')],
    ['自主上传不用终审', rep('core', "brief: '', status: 'paint', reject: '', rev: 0,", "brief: '', status: 'library', reject: '', rev: 0,")],
    ['对上了也不进日历', rep('core', "const day = row.mmdd && !(await liveOn(row.mmdd)) ? row.mmdd : ''", "const day = ''")],
    ['同一天顶上去', rep('core', '!(await liveOn(row.mmdd))', 'true')],
    ['名字像就算对上', rep('core', 'zh && nameKey(s[0]) === zh', 'zh && nameKey(s[0]).indexOf(zh) !== -1')],
    ['自主上传不核对受保护', rep('core', 'if (row.guarded && ev.sourceChecked !== true) throw', 'if (false) throw')],
    ['能撤派单', rep('core', "if (row.origin !== 'self') throw", 'if (false) throw')],
    ['图库混进没过审的', rep('core', "const APPROVED = ['mount'", "const APPROVED = ['paint', 'mount'")],
    ['图库带出原图', rep('index', 'plate: r.plate, work: r.work })) }', 'plate: r.plate, original: r.original, work: r.work })) }')],
    ['手绘失败留空白', rep('calJs', 'this.setData({ hand: null, handReady: false, handOpen: false })', '')]
  ]
  let miss = 0
  for (const [name, s] of cases) {
    const got = await check(s)
    if (!got.length) { miss += 1; console.error(`✗ 没抓到：${name}`) } else console.log(`✓ ${name} → ${got[0]}`)
  }
  if ((await check(S)).length) { console.error('✗ 原样应通过'); miss += 1 }
  console.log(miss ? `自检失败 ${miss} 项` : `自检通过：${cases.length} 个注入全部抓到`)
  process.exit(miss ? 1 : 0)
}
const errs = await check(S)
errs.forEach((x) => console.error('✗ ' + x))
console.log(errs.length ? `手绘图版：${errs.length} 处不符` : '✓ 手绘图版：流转、权限、原图核对、图片处理与接线都对')
process.exit(errs.length ? 1 : 0)
