#!/usr/bin/env node
/**
 * check:calendar-data —— 2027 博物日历数据与联动（2026-12-06）
 *
 *  K1 365 天，0101–1231 连续不缺不重；必填字段齐全；短文 20–140 字且不含「治愈 / 神奇」（图鉴文案守则）
 *  K2 一天一种：物种编号、中文名、学名全年不重复
 *  K3 图鉴物种（a 字段）恰为 165 种：编号在图鉴目录里存在，中文名 / 学名与目录一致；新写物种编号 C001–C200 连续
 *  K4 云端副本 cloudfunctions/manageAtlas/calendarDays.js 与数据逐日一致（只认图鉴日）
 *  K5 节气交节日与香港天文台 2027 表一致；每天的「所在节气 / 候应」按交节日每 5 天一候重算一致
 *  K6 农历节日抽验：春节 / 元宵 / 端午 / 七夕 / 中秋 / 重阳落在正确的农历日
 *  K7 点亮图鉴只认服务端日期：manageAtlas 的 collectCalendarDay 调用不带客户端参数
 *  —— 2026-12-07 博物日历 2.0 ——
 *  K8 内容深度：每天都有物候 ob 与标本笔记 bz（8–60 字）；典籍 dj 必须是「原句——出处」且全年不重复；古名 g 不空串；均不含浮词
 *  K9 刻版线描：365 天每天都有图版、能生成、只用 path / circle / ellipse / rect / g 子集（canvas 翻译器能画）、单幅 ≤ 60 KB
 *  K10 戳印：节气印覆盖 24 节气且交节日都有；纪念邮票只发给数据里本来就有节日名的日子；每个节气都有礼盒文案；12 个月都有当月藏品
 *  K11 馆藏关联不硬凑：鸟类 / 兽类（多为保护物种）不设关联词 k；关联词每条 1–8 字、≤ 4 个
 *  K12 集章册：collectCalendarDay 在判图鉴之前先盖戳、日期仍只认服务端；calendarStamps 只读本人一份；
 *      calendarRelated 标注 same / kin；calendar_stamps 集合三处同步（rules / schema / COLLECTIONS）
 *  K14 集章册 2.0：真跑 stampBook —— 连续天数（今天没盖不算断、昨天没盖就断、最长一段）；章谱 12 枚、只增不减、
 *      全年盖满即全得、newBadges 只报本次新得；集章册页面只读不盖（没有 collectCalendarDay），「缺」只给过去的日子
 *  K15 日签图片（2026-12-07）：页脚画小程序码（素材存在、≥ 240px 可扫）、画幅与页面离屏 canvas 一致；
 *      保存先出整页预览、存好在图上钤「已存进相册」；折行避头（句读不起新行）
 *  K16 质感轮（2026-12-07 晚）：真跑 termInfo —— 365 天每天都有三候名、当前候唯一、天数与「距下一个节气」对得上交节日；
 *      年初冬至补上 2026 年那 10 天；翻页连点只认最后一次且离开页面清定时器；问博物君只填不发、闭馆不出；重触感只给首次盖戳
 *  K18 温故一题 / 我的观察 / 博物君日签卡（2026-12-07 夜）：365 天每天一道题、出自之前翻过的页（不出当天）、恰一个正确项、三项不重复、同一天同一题；
 *      观察笔记只存本机（不上云、不进日签图）；博物君里的日签卡按需加载、带超时、看日历开关、问题只预填不自动发。
 *  K17 天象（2026-12-07 夜）：北京日出日落对照天文台公布值（夏至 / 冬至 / 春分 / 秋分，容差 1 分钟）；朔恒在初一，望按真实时刻（十五至十七）；
 *      月历每格都有节气色带、同季相邻节气深浅交替；本月昼长 1–5 月变长、7–11 月变短；日签图片天象行不压节气块
 *
 *  K19 一分钟物种故事（2026-12-26）：每集日期在日历里、问题 / 故事 / 答案 / 片长 / 出处齐全；没有影片也能读故事、读不到云端不报错；
 *      真跑云端规则：没到日子（北京时间）的影片不给参数、同一条视频不挂两天、日期与 ID 不对整批不存；保存先验权限；
 *      影片用同主体视频号内嵌、放不出有重试与去视频号两条路；收起弹层即移除播放器；集合三处同步、ERP 两份放行名单一致
 * 用法：node miniprogram/scripts/check-calendar-data.mjs [--selftest]
 */
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'

const MP = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const ROOT = resolve(MP, '..')
const P = {
  data: 'subpackages/content/calendar/data/calendar2027.js',
  config: 'subpackages/content/calendar/data/almanacConfig.js',
  plates: 'subpackages/content/calendar/plates/index.js',
  core: 'cloudfunctions/manageAtlas/collectCore.js',
  cloud: 'cloudfunctions/manageAtlas/calendarDays.js',
  atlas: 'subpackages/feature/config/atlasCatalog.js',
  index: 'cloudfunctions/manageAtlas/index.js',
  calendarPage: 'subpackages/content/calendar/index/index.js',
  flagsFn: 'cloudfunctions/getContentDisplayFlags/index.js',
  flagsUtil: 'utils/contentDisplayFlags.js',
  homeWxml: 'pages/index/index.wxml',
  mgrWxml: 'subpackages/manager/manager/workspace/_subviews.wxml',
  erpFlags: '../admin/src/components/ContentDisplayFlags.vue'
}

/** 带真 require 的 CommonJS 加载（图版模块互相引用） */
function loadTree(rel, cache = {}) {
  const file = join(MP, rel)
  if (cache[file]) return cache[file].exports
  const m = { exports: {} }
  cache[file] = m
  const src = readFileSync(file, 'utf8')
  vm.runInThisContext(`(function (module, exports, require) {\n${src}\n})`, { filename: rel })(m, m.exports, (r) => loadTree(join(dirname(rel), r).replace(/\.js$/, '') + '.js', cache))
  return m.exports
}

function loadCjs(rel) {
  const m = { exports: {} }
  const src = readFileSync(join(MP, rel), 'utf8')
  vm.runInThisContext(`(function (module, exports, require) {\n${src}\n})`, { filename: rel })(m, m.exports, () => ({}))
  return m.exports
}

// 香港天文台《2027 公历与农历日期对照表》节气日（北京时间）
const JIEQI = {
  '0105': '小寒', '0120': '大寒', '0204': '立春', '0219': '雨水', '0306': '惊蛰', '0321': '春分',
  '0405': '清明', '0420': '谷雨', '0506': '立夏', '0521': '小满', '0606': '芒种', '0621': '夏至',
  '0707': '小暑', '0723': '大暑', '0808': '立秋', '0823': '处暑', '0908': '白露', '0923': '秋分',
  '1008': '寒露', '1023': '霜降', '1107': '立冬', '1122': '小雪', '1207': '大雪', '1222': '冬至'
}
const HOU = {
  立春: '东风解冻 蛰虫始振 鱼陟负冰', 雨水: '獭祭鱼 候雁北 草木萌动', 惊蛰: '桃始华 仓庚鸣 鹰化为鸠',
  春分: '玄鸟至 雷乃发声 始电', 清明: '桐始华 田鼠化为鴽 虹始见', 谷雨: '萍始生 鸣鸠拂其羽 戴胜降于桑',
  立夏: '蝼蝈鸣 蚯蚓出 王瓜生', 小满: '苦菜秀 靡草死 麦秋至', 芒种: '螳螂生 鵙始鸣 反舌无声',
  夏至: '鹿角解 蝉始鸣 半夏生', 小暑: '温风至 蟋蟀居宇 鹰始鸷', 大暑: '腐草为萤 土润溽暑 大雨时行',
  立秋: '凉风至 白露降 寒蝉鸣', 处暑: '鹰乃祭鸟 天地始肃 禾乃登', 白露: '鸿雁来 玄鸟归 群鸟养羞',
  秋分: '雷始收声 蛰虫坯户 水始涸', 寒露: '鸿雁来宾 雀入大水为蛤 菊有黄华', 霜降: '豺乃祭兽 草木黄落 蛰虫咸俯',
  立冬: '水始冰 地始冻 雉入大水为蜃', 小雪: '虹藏不见 天气上升地气下降 闭塞而成冬', 大雪: '鹖鴠不鸣 虎始交 荔挺出',
  冬至: '蚯蚓结 麋角解 水泉动', 小寒: '雁北乡 鹊始巢 雉始雊', 大寒: '鸡始乳 征鸟厉疾 水泽腹坚'
}
const LUNAR_FEST = { '0206': '正月初一', '0220': '正月十五', '0609': '五月初五', '0808': '七月初七', '0915': '八月十五', '1008': '九月初九' }
const REQUIRED = ['d', 'l', 't', 'h', 'hi', 'n', 'la', 'c', 'o', 'hb', 'e', 's']

function expectedHou() {
  const day0 = Date.UTC(2027, 0, 1)
  const toIdx = (mmdd) => (Date.UTC(2027, Number(mmdd.slice(0, 2)) - 1, Number(mmdd.slice(2))) - day0) / 86400000
  const marks = [[-10, '冬至']].concat(Object.entries(JIEQI).map(([k, v]) => [toIdx(k), v])).sort((a, b) => a[0] - b[0]) // 2026-12-22 冬至 = 第 -10 天；键 1008 等是整数键会被排到前面，故排序
  const out = []
  for (let i = 0; i < 365; i++) {
    let mk = marks[0]
    for (const m of marks) if (m[0] <= i) mk = m
    const k = Math.min(2, Math.floor((i - mk[0]) / 5))
    out.push({ t: mk[1], h: HOU[mk[1]].split(' ')[k], hi: ['初候', '次候', '末候'][k] })
  }
  return out
}

/** K19 一分钟物种故事 */
function checkFilms(S, e) {
  const byDay = {}
  S.data.DAYS.forEach((d) => { byDay[d.d] = d })
  const keys = Object.keys(S.films)
  const missing = S.data.DAYS.filter((d) => !S.films[d.d]).map((d) => d.d)
  if (missing.length) e.push(`K19 这些天缺故事：${missing.join()}`)
  keys.forEach((k) => {
    const f = S.films[k]
    if (!byDay[k]) return e.push(`K19 ${k} 不在日历里`)
    if (!f.q || !f.a || !(f.s || []).length || f.s.length < 4) e.push(`K19 ${k} 问题 / 故事 / 答案不全`)
    if (!(f.t >= 30 && f.t <= 120)) e.push(`K19 ${k} 片长 ${f.t} 秒不像一分钟`)
    if (!(f.by || []).length || !(f.src || []).length) e.push(`K19 ${k} 缺影像署名或资料出处`)
    if (/明天，再翻一页/.test([f.q, f.a].concat(f.s).join(''))) e.push(`K19 ${k} 片尾招呼语混进了故事`)
  })
  // 页面视图：没有影片只读故事；登记了没到日子标 soon；到了给参数；没有故事也没有影片不出
  const V = S.filmUtil.filmOf
  const none = V({ days: {}, films: {} }, '0101')
  if (!none || none.feedId || none.soon || !none.q || V(undefined, '0101') === null) e.push('K19 没有影片时应照常给故事')
  if (!(V({ days: { '0101': true }, films: {} }, '0101') || {}).soon) e.push('K19 已登记没到日子应标 soon')
  if ((V({ days: {}, films: { '0101': { feedId: 'abcdef', finder: 'sphx' } } }, '0101') || {}).feedId !== 'abcdef') e.push('K19 到了日子应给影片')
  if (V({ days: {}, films: {} }, '0229') !== null) e.push('K19 两样都没有应不出这一行')
  // 云端规则
  const C = S.filmCore
  const rows = [{ _id: '0102', feedId: 'feed-two' }, { _id: '0101', feedId: 'feed-one' }]
  const at = (s) => C.publicFilms(rows, Date.parse(s))
  const days = (r) => r.films.map((f) => f.mmdd).join()
  if (days(at('2026-12-31T15:59:00Z')) !== '' || at('2026-12-31T15:59:00Z').days.length !== 2) e.push('K19 元旦前不该给影片参数，但要给出登记过的日子')
  if (days(at('2026-12-31T16:00:00Z')) !== '0101') e.push('K19 北京时间元旦零点应放出第一集，且只放第一集')
  if (days(at('2028-02-01T00:00:00Z')) !== '0101,0102') e.push('K19 2027 年过后应全部可看')
  const throws = (fn) => { try { fn(); return false } catch (x) { return x instanceof C.FilmError } }
  if (!throws(() => C.cleanItems([{ mmdd: '0230', feedId: 'feed-xx' }]))) e.push('K19 2 月 30 日也收')
  if (!throws(() => C.cleanItems([{ mmdd: '0101', feedId: 'https://x.com/1?a=2' }]))) e.push('K19 贴成链接也收')
  if (!throws(() => C.assertNoClash([{ mmdd: '0103', feedId: 'feed-one' }], rows))) e.push('K19 同一条视频挂在两天上')
  if (throws(() => C.assertNoClash([{ mmdd: '0103', feedId: 'feed-one' }, { mmdd: '0101', feedId: '' }], rows))) e.push('K19 视频换到另一天应放行')
  if (C.STORE_FINDER !== S.filmFinder) e.push('K19 本馆视频号与商品实拍视频不是同一个')
  const guardAt = S.filmFn.indexOf('await assertStaff(')
  if (guardAt < 0 || S.filmFn.indexOf('await save(ev') < guardAt || !/if \(!guard\.ok\) return fail/.test(S.filmFn)) e.push('K19 保存前没有验权限')
  // 页面接线
  const w = S.dayWxml
  if (!/<view class="film" wx:if="\{\{film\}\}" bindtap="onOpenFilm"/.test(w)) e.push('K19 日签上没有一分钟故事入口')
  if (!/wx:if="\{\{filmOpen && film\}\}"/.test(w)) e.push('K19 弹层应随 filmOpen 移除，否则收起后还有声音')
  if (!/<channel-video wx:if="\{\{!filmErr\}\}"[^>]*feed-id="\{\{film\.feedId\}\}"[^>]*finder-user-name="\{\{film\.finder\}\}"[^>]*binderror="onFilmError"/.test(w)) e.push('K19 影片没有用视频号内嵌，或放不出时没有接住')
  if (!/bindtap="onFilmRetry"/.test(w) || !/bindtap="onFilmJump"/.test(w)) e.push('K19 影片放不出时要能重试、能去视频号')
  if (!/cell-film" wx:if="\{\{filmDays\[item\.mmdd\]\}\}"/.test(w)) e.push('K19 月历没有影片标记')
  if (!/filmOpen: false,\n      filmErr: '',\n      isToday/.test(S.dayJs)) e.push('K19 翻到别的日子时没有收起影片')
  const [cloud, cdn, proxy, rc, rule, schema] = S.filmReg
  if (!/'calendar_films'/.test(cloud) || !schema || !/"read": false/.test(rule) || !/"write": false/.test(rule)) e.push('K19 calendar_films 三处登记不全，或规则没有全拒')
  if (![cdn, proxy].every((t) => /'manageCalendarFilms'/.test(t)) || !/"manageCalendarFilms"/.test(rc)) e.push('K19 ERP 放行名单或部署清单漏了 manageCalendarFilms')
}

function check(S) {
  const e = []
  checkFilms(S, e)
  const days = S.data.DAYS || []
  // K1
  if (days.length !== 365) e.push(`K1 天数 ${days.length} ≠ 365`)
  const d0 = Date.UTC(2027, 0, 1)
  days.forEach((x, i) => {
    const dt = new Date(d0 + i * 86400000)
    const want = String(dt.getUTCMonth() + 1).padStart(2, '0') + String(dt.getUTCDate()).padStart(2, '0')
    if (x.d !== want) e.push(`K1 第 ${i + 1} 天日期 ${x.d} ≠ ${want}`)
    REQUIRED.forEach((k) => { if (!String(x[k] || '').trim()) e.push(`K1 ${x.d} 缺字段 ${k}`) })
    const len = [...String(x.e || '')].length
    if (len < 20 || len > 140) e.push(`K1 ${x.d} 短文 ${len} 字（应 20–140）`)
    if (/治愈|神奇/.test(x.e || '')) e.push(`K1 ${x.d} 短文含浮词`)
  })
  // K2
  for (const k of ['s', 'n', 'la']) {
    const seen = {}
    days.forEach((x) => {
      if (seen[x[k]]) e.push(`K2 ${k}=${x[k]} 重复（${seen[x[k]]} / ${x.d}）`)
      seen[x[k]] = x.d
    })
  }
  // K3
  const cat = {}
  ;(S.atlas.ATLAS_SPECIES || []).forEach((s) => { cat[s.id] = s })
  const atlasDays = days.filter((x) => x.a)
  if (atlasDays.length !== 165) e.push(`K3 图鉴日 ${atlasDays.length} ≠ 165`)
  atlasDays.forEach((x) => {
    const s = cat[x.a]
    if (!s) return e.push(`K3 ${x.d} 图鉴编号 ${x.a} 不存在`)
    if (s.nameZh !== x.n || s.nameLatin !== x.la) e.push(`K3 ${x.d} 与图鉴第 ${x.a} 页名字不一致`)
    if (x.s !== x.a) e.push(`K3 ${x.d} 图鉴物种的 s 应等于 a`)
  })
  const newIds = days.filter((x) => !x.a).map((x) => x.s).sort()
  const wantIds = Array.from({ length: 200 }, (_, i) => `C${String(i + 1).padStart(3, '0')}`)
  if (newIds.join() !== wantIds.join()) e.push('K3 新写物种编号不是 C001–C200 连续')
  // K4
  const cloud = S.cloud.CALENDAR_ATLAS_DAYS || {}
  const want = {}
  atlasDays.forEach((x) => { want[x.d] = x.a })
  const keys = new Set(Object.keys(cloud).concat(Object.keys(want)))
  keys.forEach((k) => { if (cloud[k] !== want[k]) e.push(`K4 云端副本 ${k}：${cloud[k] || '无'} ≠ ${want[k] || '无'}`) })
  // K5
  const exp = expectedHou()
  days.forEach((x, i) => {
    if ((x.j || '') !== (JIEQI[x.d] || '')) e.push(`K5 ${x.d} 交节 ${x.j || '无'} ≠ ${JIEQI[x.d] || '无'}`)
    const w = exp[i]
    if (w && (x.t !== w.t || x.h !== w.h || x.hi !== w.hi)) e.push(`K5 ${x.d} 候应 ${x.t}${x.hi}${x.h} ≠ ${w.t}${w.hi}${w.h}`)
  })
  // K6
  Object.entries(LUNAR_FEST).forEach(([d, l]) => {
    const x = days.find((y) => y.d === d)
    if (!x || x.l !== l) e.push(`K6 ${d} 农历应为 ${l}，实为 ${x ? x.l : '无'}`)
  })
  // K7
  if (!/action === 'collectCalendarDay'[\s\S]{0,80}collectCalendarDay\(db, openid\)/.test(S.indexSrc)) e.push('K7 collectCalendarDay 必须只传 (db, openid)，日期由服务端判定')
  // K8
  const djSeen = {}
  days.forEach((x) => {
    ;['ob', 'bz'].forEach((k) => {
      const n = [...String(x[k] || '')].length
      if (n < 8 || n > 60) e.push(`K8 ${x.d} ${k} ${n} 字（应 8–60）`)
    })
    if (x.g !== undefined && !String(x.g).trim()) e.push(`K8 ${x.d} 古名为空串`)
    if (x.dj !== undefined) {
      const parts = String(x.dj).split('——')
      if (parts.length !== 2 || !parts[0].trim() || !parts[1].trim()) e.push(`K8 ${x.d} 典籍不是「原句——出处」`)
      if (djSeen[x.dj]) e.push(`K8 ${x.d} 典籍与 ${djSeen[x.dj]} 重复`)
      djSeen[x.dj] = x.d
    }
    if (/治愈|神奇/.test([x.g, x.dj, x.ob, x.bz].join(''))) e.push(`K8 ${x.d} 笔记含浮词`)
  })
  // K9
  const plates = S.plates
  days.forEach((x) => {
    let svg = ''
    try { svg = plates.plateSvg(x.d) } catch (err) { e.push(`K9 ${x.d} 图版生成抛错：${err.message}`); return }
    if (!svg || !svg.startsWith('<svg')) return e.push(`K9 ${x.d} 没有图版`)
    if (svg.length > 60000) e.push(`K9 ${x.d} 图版 ${svg.length} 字节 > 60 KB`)
    const tags = (svg.match(/<([a-zA-Z]+)/g) || []).map((t) => t.slice(1)).filter((t) => !['svg', 'g', 'path', 'circle', 'ellipse', 'rect'].includes(t))
    if (tags.length) e.push(`K9 ${x.d} 图版用了 canvas 翻译器不认的元素：${[...new Set(tags)].join(',')}`)
    if (/NaN|undefined/.test(svg)) e.push(`K9 ${x.d} 图版里有 NaN / undefined`)
  })
  // K10
  const C = S.config
  const jieqiDays = days.filter((x) => x.j)
  if (Object.keys(C.TERM_SEALS || {}).length !== 24) e.push('K10 节气印不是 24 枚')
  jieqiDays.forEach((x) => {
    if (!C.TERM_SEALS[x.j]) e.push(`K10 ${x.d} ${x.j} 没有节气印`)
    if (!C.TERM_GIFTS[x.j] || !(C.TERM_GIFTS[x.j].keys || []).length) e.push(`K10 ${x.j} 没有节气礼盒`)
  })
  Object.keys(C.FEST_STAMPS || {}).forEach((k) => {
    const x = days.find((y) => y.d === k)
    if (!x || !x.f) e.push(`K10 纪念邮票 ${k} 当天数据里没有节日`)
    if (!C.STAMP_INK[C.FEST_STAMPS[k].kind]) e.push(`K10 纪念邮票 ${k} 种类未知`)
  })
  if ((C.MONTH_PICKS || []).length !== 12 || C.MONTH_PICKS.some((m) => !(m.keys || []).length)) e.push('K10 当月藏品不是 12 个月齐全')
  // K11
  days.forEach((x) => {
    if ((x.c === '鸟类' || x.c === '兽类') && x.k) e.push(`K11 ${x.d} ${x.n}（${x.c}）不应设馆藏关联词`)
    if (x.k && (!Array.isArray(x.k) || x.k.length > 4 || x.k.some((w) => !w || [...w].length > 8))) e.push(`K11 ${x.d} 关联词格式不对`)
  })
  // K12
  const core = S.coreSrc
  const fn = core.slice(core.indexOf('async function collectCalendarDay'))
  const iStamp = fn.indexOf('stampCalendarDay(db, openid, mmdd')
  const iAtlas = fn.indexOf('CALENDAR_ATLAS_DAYS[mmdd]')
  if (iStamp < 0 || iAtlas < 0 || iStamp > iAtlas) e.push('K12 collectCalendarDay 必须在判图鉴日之前盖戳（非图鉴日也要盖）')
  if (!/stampCalendarDay\(db, openid, mmdd, now \? now\.getTime\(\) : Date\.now\(\)\)/.test(fn)) e.push('K12 盖戳日期必须来自服务端 toCst(now)')
  if (!/_id: `\$\{openid\}_2027`/.test(core)) e.push('K12 集章册必须按本人 openid 取一份')
  if (!/action === 'calendarStamps'[\s\S]{0,120}listCalendarStamps\(db, openid\)/.test(S.indexSrc)) e.push('K12 calendarStamps 只能读本人（不收客户端 openid）')
  if (!/match: 'same'/.test(S.indexSrc) || !/match: 'kin'/.test(S.indexSrc)) e.push('K12 calendarRelated 要标注 same / kin')
  if (!S.reg.rules || !S.reg.schema || !S.reg.cloud) e.push('K12 calendar_stamps 三处同步不全（rules / schema / COLLECTIONS）')
  // K13 内容开关「博物日历」（2026-12-07）：入口可关、深链也不可达、双端都有开关
  if (!/showNatureCalendar: src\.showNatureCalendar !== false/.test(S.flagsFn)) e.push('K13 云端缺 showNatureCalendar 归一化（默认展示）')
  if (!/showNatureCalendar: incoming\.showNatureCalendar/.test(S.flagsFn)) e.push('K13 云端保存没带 showNatureCalendar（会被静默重置）')
  if (!/showNatureCalendar: src\.showNatureCalendar !== false/.test(S.flagsUtil)) e.push('K13 C 端工具没映射 showNatureCalendar')
  if (!/<view class="home-leaf" wx:if="\{\{showNatureCalendar\}\}"/.test(S.homeWxml)) e.push('K13 首页日签没接开关')
  if (!/showNatureCalendar === false/.test(S.calendarPage) || !/wx\.switchTab\(\{\s*url: '\/pages\/index\/index'/.test(S.calendarPage)) e.push('K13 日历页深链没按开关拦截')
  if (!/data-field="showNatureCalendar"/.test(S.mgrWxml)) e.push('K13 店长端内容开关面板没有「博物日历」行')
  if (!/v-model="form\.showNatureCalendar"/.test(S.erpFlags)) e.push('K13 ERP 内容开关没有「博物日历」开关')
  // K14 集章册 2.0
  try {
    const sb = S.stampBook
    const mk = (list) => { const o = {}; list.forEach((k) => { o[k] = 1 }); return o }
    const jan = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => '01' + String(a + i).padStart(2, '0'))
    const s1 = mk(jan(1, 9).concat(['0111', '0112']))
    const t12 = sb.streaks(s1, '2027-01-12')
    const t13 = sb.streaks(s1, '2027-01-13')
    const t14 = sb.streaks(s1, '2027-01-14')
    if (t12.current !== 2 || t12.best !== 9 || !t12.today) e.push(`K14 连续天数算错（今天盖了：期望 2 / 最长 9，实际 ${t12.current} / ${t12.best}）`)
    if (t13.current !== 2 || t13.today) e.push('K14 今天还没盖不该算断（应从昨天往回数）')
    if (t14.current !== 0) e.push('K14 昨天没盖应当断掉连续')
    const b1 = sb.badges(s1, '2027-01-12')
    if (b1.length !== 12) e.push(`K14 章谱应为 12 枚，实际 ${b1.length}`)
    const got = (b) => b.filter((x) => x.got).map((x) => x.id).sort().join(',')
    if (got(b1) !== 'first,week') e.push(`K14 1 月 1–9 + 11–12 日应得「初章 · 七连」，实际 ${got(b1)}`)
    const more = Object.assign({}, s1, mk(['0110']))
    const b2 = sb.badges(more, '2027-01-12')
    if (b1.some((x) => x.got && !b2.find((y) => y.id === x.id).got)) e.push('K14 多盖一枚反而丢了章（章只增不减）')
    const nb = sb.newBadges(s1, more, '2027-01-12').map((x) => x.id).join(',')
    if (nb !== '') e.push(`K14 补上 1 月 10 日并不新得章，newBadges 却报了 ${nb}`)
    const all = mk(S.data.DAYS.map((d) => d.d))
    if (sb.badges(all, '2027-12-31').some((x) => !x.got)) e.push('K14 全年盖满应 12 枚全得')
  } catch (err) { e.push(`K14 跑不动 stampBook：${err.message}`) }
  // K15 日签图片
  const card = S.cardSrc
  const qrPath = (card.match(/const QR_SRC = '([^']+)'/) || [])[1]
  if (!qrPath || !/ctx\.drawImage\(opt\.qr,/.test(card) || !/const qr = await loadImage\(canvas, QR_SRC\)/.test(card)) e.push('K15 日签图片页脚要画小程序码（QR_SRC 加载后 drawImage）')
  else if (!existsSync(join(MP, qrPath.replace(/^\//, '')))) e.push(`K15 小程序码素材不存在：${qrPath}`)
  else {
    const b = readFileSync(join(MP, qrPath.replace(/^\//, '')))
    let w = 0
    for (let i = 2; i < b.length - 8; ) { if (b[i] !== 0xff) break; const mk = b[i + 1]; const len = b.readUInt16BE(i + 2); if (mk >= 0xc0 && mk <= 0xc2) { w = b.readUInt16BE(i + 7); break } i += 2 + len }
    if (w && w < 240) e.push(`K15 小程序码只有 ${w}px，印到日签上可能扫不出（≥ 240）`)
  }
  const ph = (card.match(/poster: \{ w: (\d+), h: (\d+) \}/) || []).slice(1).join('x')
  const ch = (S.dayWxml.match(/id="posterCanvas"[^>]*style="width: (\d+)px; height: (\d+)px;"/) || []).slice(1).join('x')
  if (!ph || ph !== ch) e.push(`K15 日签画幅 ${ph} 与页面离屏 canvas ${ch} 不一致（会裁掉页脚小程序码）`)
  if (!/'sheet\.saved': true/.test(S.dayJs) || !/wx:if="\{\{sheet\.saved\}\}"/.test(S.dayWxml)) e.push('K15 存好日签要在预览图上钤「已存进相册」（不能只在页面底部一行小字）')
  if (/onSavePoster\(\) \{[\s\S]{0,600}saveImageToPhotosAlbum/.test(S.dayJs)) e.push('K15 点「保存日签图片」要先出整页预览，再由人点「存到相册」')
  try {
    const fake = { measureText: (t) => ({ width: [...t].length * 10 }) }
    const lines = S.card.wrapText(fake, '一二三四五六七八九十。后', 100, 3)
    if (lines.some((l) => /^[，。、；：！？]/.test(l))) e.push('K15 折行把句读放到了行首（避头没生效）')
  } catch (err) { e.push(`K15 跑不动 wrapText：${err.message}`) }
  // K16 质感轮
  try {
    const cd = S.calData
    const D = S.data.DAYS
    let bad = 0
    D.forEach((d, i) => {
      const date = `2027-${d.d.slice(0, 2)}-${d.d.slice(2)}`
      const t = cd.termInfo(date)
      if (t.hous.length !== 3 || t.hous.some((h) => !h.name) || t.hous.filter((h) => h.cur).length !== 1) bad++
      if (d.j && t.nth !== 1) bad++
      let n = i + 1
      while (n < D.length && !D[n].j) n++
      if (n < D.length ? !t.next || t.next.name !== D[n].j || t.next.inDays !== n - i : t.next !== null) bad++
    })
    if (bad) e.push(`K16 三候 / 节气天数有 ${bad} 处对不上`)
    const j2 = cd.termInfo('2027-01-02')
    if (j2.term !== '冬至' || j2.nth !== 12) e.push(`K16 1 月 2 日应是冬至第 12 天（2026-12-22 起），实际 ${j2.term} 第 ${j2.nth} 天`)
  } catch (err) { e.push(`K16 跑不动 termInfo：${err.message}`) }
  if (!/const seq = \(this\._flipSeq = /.test(S.dayJs) || !/if \(seq !== this\._flipSeq\) return/.test(S.dayJs)) e.push('K16 连点翻页要只认最后一次（否则会翻到别的日子再跳回来）')
  if (!/onUnload\(\) \{\s*clearTimeout\(this\._flipT1\)\s*clearTimeout\(this\._flipT2\)/.test(S.dayJs)) e.push('K16 离开日签页要清翻页定时器')
  if (/museum-guide\/index\?[^`]*auto=1/.test(S.dayJs)) e.push('K16 问博物君只填进输入框，不得自动发问（会替人花掉次数）')
  if (!/wx:if="\{\{guideOpen && asks\.length\}\}"/.test(S.dayWxml)) e.push('K16 博物君闭馆时不出「问博物君」')
  if (!/if \(stamp\.first\) buzz\('heavy'\)/.test(S.dayJs)) e.push('K16 重触感只给当天首次盖戳')
  // K17 天象
  try {
    const sky = S.sky
    const toMin = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3))
    const REF = [[6, 21, '04:46', '19:46'], [12, 22, '07:33', '16:53'], [3, 21, '06:18', '18:26'], [9, 23, '06:02', '18:12']]
    REF.forEach(([m, d, r, st]) => {
      const t = sky.sunTimes(2027, m, d)
      if (Math.abs(toMin(t.rise) - toMin(r)) > 1 || Math.abs(toMin(t.set) - toMin(st)) > 1) e.push(`K17 ${m} 月 ${d} 日北京日出日落 ${t.rise}/${t.set}，与公布值 ${r}/${st} 相差超过 1 分钟`)
    })
    // 望不能按农历十五推：2027 年中秋（9-15）次日才是望，12 月的望在十七
    const nm = (d) => (sky.moonPhase(d) || {}).name
    const MOON = [['2027-01-08', '新月'], ['2027-01-22', '满月'], ['2027-02-06', '新月'], ['2027-02-21', '满月'], ['2027-09-15', '盈凸月'], ['2027-09-16', '满月'], ['2027-12-14', '满月'], ['2027-12-20', '下弦月'], ['2027-12-31', '蛾眉月']]
    MOON.forEach(([d, n]) => { if (nm(d) !== n) e.push(`K17 ${d} 应是${n}，实际${nm(d)}`) })
    const all = S.data.DAYS.map((x) => ({ l: x.l, p: sky.moonPhase(`2027-${x.d.slice(0, 2)}-${x.d.slice(2)}`) }))
    if (all.some((x) => !x.p || (x.p.key === 'new') !== /初一$/.test(x.l) || (x.p.key === 'full' && (!/十[五六七]$/.test(x.l) || x.p.lit < 0.97)))) e.push('K17 朔应恒在初一，望应在十五至十七且近乎全亮')
    if (sky.moonPhase('') || sky.moonPhase('2028-01-01')) e.push('K17 没有数据的日期不该编月相')
    const cd = S.calData
    let noBand = 0
    let altBad = 0
    for (let m = 1; m <= 12; m++) {
      const g = cd.monthGrid(m)
      const cells = g.cells.filter((c) => !c.empty)
      noBand += cells.filter((c) => !c.band).length
      for (let i = 1; i < cells.length; i++) {
        const a = S.data.DAYS.find((x) => x.d === cells[i - 1].mmdd).t
        const b = S.data.DAYS.find((x) => x.d === cells[i].mmdd).t
        if (a !== b && cells[i - 1].band === cells[i].band) altBad++
      }
      const grow = /^长了/.test(g.light.diff)
      if ((m <= 5 && !grow) || (m >= 7 && m <= 11 && grow)) e.push(`K17 ${m} 月昼长应${m <= 5 ? '变长' : '变短'}，实际「${g.light.diff}」`)
      const firsts = cells.filter((c) => c.moon === 'new').map((c) => c.mmdd)
      firsts.forEach((k) => { if (!/初一$/.test(S.data.DAYS.find((x) => x.d === k).l)) altBad++ })
    }
    if (noBand) e.push(`K17 月历有 ${noBand} 格没有节气色带`)
    if (altBad) e.push(`K17 节气色带相邻两段没有深浅交替 / 朔标错 ${altBad} 处`)
  } catch (err) { e.push(`K17 跑不动天象：${err.message}`) }
  const skyY = Number((S.cardSrc.match(/日出 \$\{sun\.rise\} · 日落 \$\{sun\.set\}`, m, (\d+)\)/) || [])[1])
  // 海报（paintPoster）里的那一处：分享卡（paintShare）在前面也有一处 outlineSeal，取最后一处
  const sealY = Number(([...S.cardSrc.matchAll(/else outlineSeal\(ctx, m, (\d+),/g)].pop() || [])[1])
  if (!skyY || !sealY || sealY - skyY < 18) e.push('K17 日签图片要有天象行，且不压节气块（相隔 ≥ 18px）')
  // K18 今日一题 / 我的观察 / 博物君日签卡
  try {
    let badQ = 0
    let selfQ = 0
    const types = new Set()
    for (let i = 0; i < 365; i++) {
      const q = S.quiz.quizFor(i)
      const q2 = S.quiz.quizFor(i)
      if (!q || !q.q || !q.explain || q.options.length !== 3 || q.options.filter((o) => o.ok).length !== 1 ||
        new Set(q.options.map((o) => o.t)).size !== 3 || JSON.stringify(q) !== JSON.stringify(q2)) { badQ++; continue }
      types.add(q.type)
      if (!q.src || q.src.index === i || (i > 0 && q.src.index > i)) selfQ++
    }
    if (selfQ) e.push(`K18 温故一题有 ${selfQ} 天出自当天或还没翻到的页（当天的答案就印在题目上方）`)
    if (badQ) e.push(`K18 今日一题有 ${badQ} 天出不了合格的三选一（恰一个正确、三项不重复、同一天同一题）`)
    if (types.size < 4) e.push(`K18 今日一题题型应覆盖典籍 / 古名 / 候应 / 学名四类，实际 ${[...types].join('、')}`)
  } catch (err) { e.push(`K18 跑不动今日一题：${err.message}`) }
  if (/note|NOTE_KEY|calendar_notes/i.test(S.cardSrc)) e.push('K18 我的观察是私人笔记，不得画进日签图 / 分享卡')
  if (/callFunction[^\n]*note|noteDraft[^\n]*callFunction/i.test(S.dayJs) || !/const NOTE_KEY = 'calendar_notes_2027'/.test(S.dayJs)) e.push('K18 我的观察只存本机（calendar_notes_2027），不得上云')
  if (!/slice\(0, NOTE_MAX\)/.test(S.dayJs) || !/maxlength="\{\{noteMax\}\}"/.test(S.dayWxml)) e.push('K18 观察笔记要限 120 字（输入框与存储两处）')
  if (!/if \(!quiz \|\| quiz\.pick >= 0\) return/.test(S.dayJs)) e.push('K18 今日一题答过不能再改（防反复点到对为止）')
  // K20 2026-12-24 精简：笔记折叠后，保护物种「不可采集交易」的说明仍须常显；细读卡同时只开一行
  const sf = (S.dayJs.match(/specimenFirst: \/([^/]+)\/\.test\(day\.specimen/) || [])[1]
  const specRow = S.dayWxml.indexOf('wx:if="{{specimenFirst}}"')
  if (!sf || specRow < 0 || specRow > S.dayWxml.indexOf('wx:if="{{notesOpen}}"')) e.push('K20 保护物种的标本说明被折起来了（应常显）')
  else days.forEach((x) => { if (/保护|禁止|违法|不可采/.test(x.bz || '') && !new RegExp(sf).test(x.bz)) e.push(`K20 ${x.d} ${x.n} 的保护说明不会常显`) })
  if (!/const fold = this\.data\.fold === key \? '' : key/.test(S.dayJs)) e.push('K20 今日细读应同时只开一行、再点收起')
  if (!/require\.async\('\.\.\/\.\.\/content\/calendar\/utils\/calendarData\.js'\)/.test(S.mgJs) || !/setTimeout\(\(\) => \{ done = true \}/.test(S.mgJs)) e.push('K18 博物君日签卡要 require.async 按需加载日历分包，并带超时兜底')
  if (!/showNatureCalendar === false\) return/.test(S.mgJs)) e.push('K18 博物日历关着时博物君不出日签卡')
  if (!/wx:if="\{\{cal && !hasAsked && !closed\}\}"/.test(S.mgWxml)) e.push('K18 博物君日签卡只在还没问过、开馆时出')
  if (!/<view class="mg-cal-q"[^>]*bindtap="onTapStarter"/.test(S.mgWxml) && !/<view class="mg-cal-q"[^>]*bindtap="onPrefill"/.test(S.mgWxml)) e.push('K18 博物君日签卡的问题要走开场问题同一条路')
  if (!S.homeJs.includes(`wx.getStorageSync('${S.stampBook.KEY}')`)) e.push(`K14 首页日历撕页读的集章缓存键要与集章册一致（${S.stampBook.KEY}），否则「已盖」永远不亮`)
  if (/collectCalendarDay/.test(S.stampsPage)) e.push('K14 集章册页面不得盖戳（只读；盖戳只在当天打开日签时）')
  if (!/miss: !got && !this\.data\.preview && date < this\._today/.test(S.stampsPage)) e.push('K14「缺」只能标在过去没盖的日子')
  return e
}

const S = {
  stampBook: loadTree('subpackages/content/calendar/utils/stampBook.js'),
  stampsPage: readFileSync(join(MP, 'subpackages/content/calendar/stamps/index.js'), 'utf8'),
  homeJs: readFileSync(join(MP, 'pages/index/index.js'), 'utf8'),
  cardSrc: readFileSync(join(MP, 'subpackages/content/calendar/utils/calendarCard.js'), 'utf8'),
  card: loadCjs('subpackages/content/calendar/utils/calendarCard.js'),
  films: loadTree('subpackages/content/calendar/data/films2027.js').FILMS,
  filmUtil: loadTree('subpackages/content/calendar/utils/films.js'),
  filmCore: loadCjs('cloudfunctions/manageCalendarFilms/filmCore.js'),
  filmFn: readFileSync(join(MP, 'cloudfunctions/manageCalendarFilms/index.js'), 'utf8'),
  filmFinder: loadCjs('cloudfunctions/manageProducts/externalVideos.js').STORE_FINDERS[0],
  filmReg: ['admin/src/cloud.js', 'admin/src/utils/cloudbaseCdnDb.js', 'functions/_lib/cloudbaseCallFn.mjs', 'miniprogram/cloudbaserc.json', 'cloudbase/rules/calendar_films.json', 'cloudbase/schema/calendar_films.md']
    .map((f) => (existsSync(join(ROOT, f)) ? readFileSync(join(ROOT, f), 'utf8') : '')),
  calData: loadTree('subpackages/content/calendar/utils/calendarData.js'),
  sky: loadTree('subpackages/content/calendar/utils/sky.js'),
  dayJs: readFileSync(join(MP, 'subpackages/content/calendar/index/index.js'), 'utf8'),
  dayWxml: readFileSync(join(MP, 'subpackages/content/calendar/index/index.wxml'), 'utf8'),
  quiz: loadTree('subpackages/content/calendar/utils/dayQuiz.js'),
  mgJs: readFileSync(join(MP, 'subpackages/feature/museum-guide/index.js'), 'utf8'),
  mgWxml: readFileSync(join(MP, 'subpackages/feature/museum-guide/index.wxml'), 'utf8'),
  config: loadCjs(P.config),
  plates: loadTree(P.plates),
  coreSrc: readFileSync(join(MP, P.core), 'utf8'),
  reg: {
    rules: existsSync(join(ROOT, 'cloudbase/rules/calendar_stamps.json')),
    schema: existsSync(join(ROOT, 'cloudbase/schema/calendar_stamps.md')),
    cloud: /'calendar_stamps'/.test(readFileSync(join(ROOT, 'admin/src/cloud.js'), 'utf8'))
  },
  data: loadCjs(P.data),
  cloud: loadCjs(P.cloud),
  atlas: loadCjs(P.atlas),
  indexSrc: readFileSync(join(MP, P.index), 'utf8'),
  calendarPage: readFileSync(join(MP, P.calendarPage), 'utf8'),
  flagsFn: readFileSync(join(MP, P.flagsFn), 'utf8'),
  flagsUtil: readFileSync(join(MP, P.flagsUtil), 'utf8'),
  homeWxml: readFileSync(join(MP, P.homeWxml), 'utf8'),
  mgrWxml: readFileSync(join(MP, P.mgrWxml), 'utf8'),
  erpFlags: readFileSync(join(ROOT, P.erpFlags.replace('../', '')), 'utf8')
}

if (process.argv.includes('--selftest')) {
  const base = check(S)
  if (base.length) { console.error('✗ 自检前提失败\n  - ' + base.slice(0, 10).join('\n  - ')); process.exit(1) }
  const clone = () => JSON.parse(JSON.stringify(S.data.DAYS))
  const withDays = (fn) => { const d = clone(); fn(d); return { ...S, data: { DAYS: d } } }
  const cases = [
    ['少一天', withDays((d) => d.pop())],
    ['日期错位', withDays((d) => { d[40].d = '0211x' })],
    ['短文含浮词', withDays((d) => { d[5].e = d[5].e.slice(0, 40) + '，很治愈。' })],
    ['同一物种出现两天', withDays((d) => { d[10].n = d[11].n })],
    ['图鉴编号写错', withDays((d) => { const x = d.find((y) => y.a); x.a = '999'; x.s = '999' })],
    ['图鉴物种改了名字', withDays((d) => { const x = d.find((y) => y.a); x.n = x.n + '甲' })],
    ['云端副本漂移', { ...S, cloud: { CALENDAR_ATLAS_DAYS: { ...S.cloud.CALENDAR_ATLAS_DAYS, '0101': '001' } } }],
    ['交节日写错', withDays((d) => { const x = d.find((y) => y.d === '0321'); delete x.j })],
    ['候应错一天', withDays((d) => { d[80].h = '始电' })],
    ['端午农历错', withDays((d) => { d.find((y) => y.d === '0609').l = '五月初四' })],
    ['点亮改成信任客户端日期', { ...S, indexSrc: S.indexSrc.replace('collectCalendarDay(db, openid)', 'collectCalendarDay(db, openid, event.date)') }],
    ['某天没写标本笔记', withDays((d) => { delete d[30].bz })],
    ['典籍没有出处', withDays((d) => { const x = d.find((y) => y.dj); x.dj = x.dj.split('——')[0] })],
    ['两天用了同一句典籍', withDays((d) => { const xs = d.filter((y) => y.dj); xs[1].dj = xs[0].dj })],
    ['笔记含浮词', withDays((d) => { d[3].ob = '冬天最治愈的一种花，香气很神奇。' })],
    ['某天没有图版', { ...S, plates: { plateSvg: (k) => (k === '0101' ? '' : S.plates.plateSvg(k)) } }],
    ['图版用了 text 元素', { ...S, plates: { plateSvg: (k) => S.plates.plateSvg(k).replace('</svg>', '<text>x</text></svg>') } }],
    ['节气礼盒缺一个', { ...S, config: { ...S.config, TERM_GIFTS: { ...S.config.TERM_GIFTS, 立春: undefined } } }],
    ['给没有节日的日子发邮票', { ...S, config: { ...S.config, FEST_STAMPS: { ...S.config.FEST_STAMPS, '0102': { title: '某日', kind: 'trad' } } } }],
    ['给保护兽类设关联词', withDays((d) => { d.find((y) => y.c === '兽类').k = ['标本'] })],
    ['盖戳挪到图鉴判断之后', { ...S, coreSrc: S.coreSrc.replace(/  const stamp = await stampCalendarDay\(db, openid, mmdd, now \? now\.getTime\(\) : Date\.now\(\)\)\n  const speciesId = CALENDAR_ATLAS_DAYS\[mmdd\]\n/, '  const speciesId = CALENDAR_ATLAS_DAYS[mmdd]\n  const stamp = await stampCalendarDay(db, openid, mmdd, now ? now.getTime() : Date.now())\n') }],
    ['集章册改读客户端 openid', { ...S, indexSrc: S.indexSrc.replace('listCalendarStamps(db, openid)', 'listCalendarStamps(db, event.openid)') }],
    ['同类不标注', { ...S, indexSrc: S.indexSrc.replace("match: 'kin'", "match: 'same'") }],
    ['新集合漏登记规则', { ...S, reg: { ...S.reg, rules: false } }],
    ['首页日签拆掉开关', { ...S, homeWxml: S.homeWxml.replace('<view class="home-leaf" wx:if="{{showNatureCalendar}}"', '<view class="home-leaf"') }],
    ['今天没盖就算断', { ...S, stampBook: { ...S.stampBook, streaks: (st, t) => { const r = S.stampBook.streaks(st, t); return r.today ? r : { ...r, current: 0 } } } }],
    ['章谱少一枚', { ...S, stampBook: { ...S.stampBook, badges: (st, t) => S.stampBook.badges(st, t).slice(1) } }],
    ['集章册页面代盖', { ...S, stampsPage: S.stampsPage.replace('onGoToday() {', "onGoToday() {\n    wx.cloud.callFunction({ name: 'manageAtlas', data: { action: 'collectCalendarDay' } })") }],
    ['日出算偏', { ...S, sky: { ...S.sky, sunTimes: (y, m, d) => { const t = S.sky.sunTimes(y, m, d); return { ...t, rise: '05:30' } } } }],
    ['朔望错位', { ...S, sky: { ...S.sky, moonPhase: (d) => { const p = S.sky.moonPhase(d); return p && p.key === 'new' ? { ...p, key: '' } : p } } }],
    ['满月退回按十五推', { ...S, sky: { ...S.sky, moonPhase: (d) => (d === '2027-09-15' ? { ...S.sky.moonPhase(d), name: '满月', key: 'full' } : S.sky.moonPhase(d)) } }],
    ['色带不分段', { ...S, calData: { ...S.calData, monthGrid: (m) => { const g = S.calData.monthGrid(m); return { ...g, cells: g.cells.map((c) => (c.band ? { ...c, band: c.band.replace(/b1$/, 'b0') } : c)) } } } }],
    ['天象行压节气块', { ...S, cardSrc: S.cardSrc.replace('else outlineSeal(ctx, m, 376,', 'else outlineSeal(ctx, m, 360,') }],
    ['三候错一天', { ...S, calData: { termInfo: (d) => { const t = S.calData.termInfo(d); return d === '2027-03-21' ? { ...t, nth: 2 } : t } } }],
    ['年初冬至不补去年天数', { ...S, calData: { termInfo: (d) => { const t = S.calData.termInfo(d); return d === '2027-01-02' ? { ...t, nth: 2 } : t } } }],
    ['连点翻页不认最后一次', { ...S, dayJs: S.dayJs.replace('if (seq !== this._flipSeq) return\n      this.showDate', 'this.showDate') }],
    ['问博物君自动发问', { ...S, dayJs: S.dayJs.replace('?from=daily&q=${', '?from=daily&auto=1&q=${') }],
    ['闭馆仍出问博物君', { ...S, dayWxml: S.dayWxml.replace('wx:if="{{guideOpen && asks.length}}"', 'wx:if="{{asks.length}}"') }],
    ['日签不印小程序码', { ...S, cardSrc: S.cardSrc.replace('ctx.drawImage(opt.qr,', 'ctx.noop(opt.qr,') }],
    ['画幅改了离屏 canvas 没改', { ...S, dayWxml: S.dayWxml.replace('height: 1100px;', 'height: 1000px;') }],
    ['保存又直接存、不出预览', { ...S, dayJs: S.dayJs.replace("this.setData({ saving: false, sheet: { open: true, path,", "wx.saveImageToPhotosAlbum({ filePath: path }); this.setData({ saving: false, sheet: { open: true, path,") }],
    ['存好不钤印', { ...S, dayWxml: S.dayWxml.replace('wx:if="{{sheet.saved}}"', 'wx:if="{{false}}"') }],
    ['折行不避头', { ...S, card: { ...S.card, wrapText: () => ['一二三四五六七八九十', '。后'] } }],
    ['首页撕页读错缓存键', { ...S, homeJs: S.homeJs.replace("wx.getStorageSync('calendar_stamps_2027')", "wx.getStorageSync('calendar_stamps')") }],
    ['未来的日子也标缺', { ...S, stampsPage: S.stampsPage.replace('date < this._today,', 'date !== this._today,') }],
    ['今日一题两个正确项', { ...S, quiz: { quizFor: (i) => { const q = S.quiz.quizFor(i); return i === 9 ? { ...q, options: q.options.map((o) => ({ ...o, ok: true })) } : q } } }],
    ['今日一题每次不同', { ...S, quiz: { quizFor: (i) => { const q = S.quiz.quizFor(i); return i === 3 ? { ...q, q: q.q + Math.random() } : q } } }],
    ['温故一题出自当天', { ...S, quiz: { quizFor: (i) => { const q = S.quiz.quizFor(i); return i === 40 ? { ...q, src: { ...q.src, index: 40 } } : q } } }],
    ['今日一题只剩一种题型', { ...S, quiz: { quizFor: (i) => ({ ...S.quiz.quizFor(i), type: 'latin' }) } }],
    ['观察印上日签图', { ...S, cardSrc: S.cardSrc + '\nconst NOTE_KEY = 1' }],
    ['观察上云', { ...S, dayJs: S.dayJs.replace("const NOTE_KEY = 'calendar_notes_2027'", "const NOTE_KEY = 'calendar_notes'") }],
    ['观察不限字数', { ...S, dayWxml: S.dayWxml.replace('maxlength="{{noteMax}}"', 'maxlength="-1"') }],
    ['保护说明被折', { ...S, dayWxml: S.dayWxml.replace('wx:if="{{specimenFirst}}"', 'wx:if="{{false}}"') }],
    ['保护说明漏判', { ...S, dayJs: S.dayJs.replace('specimenFirst: /保护|', 'specimenFirst: /') }],
    ['答过还能改', { ...S, dayJs: S.dayJs.replace('if (!quiz || quiz.pick >= 0) return', 'if (!quiz) return') }],
    ['博物君日签卡同步引日历分包', { ...S, mgJs: S.mgJs.replace("require.async('../../content/calendar/utils/calendarData.js')", "require('../../content/calendar/utils/calendarData.js')") }],
    ['日历关了博物君仍出日签卡', { ...S, mgJs: S.mgJs.replace('showNatureCalendar === false) return', 'showNatureCalendar === false) {}') }],
    ['问过以后仍出日签卡', { ...S, mgWxml: S.mgWxml.replace('wx:if="{{cal && !hasAsked && !closed}}"', 'wx:if="{{cal}}"') }],
    ['2 月缺一集故事', { ...S, films: Object.fromEntries(Object.entries(S.films).filter(([k]) => k !== '0214')) }],
    ['12 月缺一集故事', { ...S, films: Object.fromEntries(Object.entries(S.films).filter(([k]) => k !== '1217')) }],
    ['故事缺答案', { ...S, films: { ...S.films, '0105': { ...S.films['0105'], a: '' } } }],
    ['故事缺出处', { ...S, films: { ...S.films, '0109': { ...S.films['0109'], src: [] } } }],
    ['没有影片就不出故事', { ...S, filmUtil: { filmOf: (a, d) => { const r = S.filmUtil.filmOf(a, d); return r && r.feedId ? r : null } } }],
    ['没到日子就给影片', { ...S, filmCore: { ...S.filmCore, publicFilms: (r) => S.filmCore.publicFilms(r, Date.parse('2028-01-01')) } }],
    ['按世界时算日子', { ...S, filmCore: { ...S.filmCore, publicFilms: (r, n) => S.filmCore.publicFilms(r, n - 8 * 3600000) } }],
    ['同一条视频挂两天', { ...S, filmCore: { ...S.filmCore, assertNoClash: () => {} } }],
    ['保存不验权限', { ...S, filmFn: S.filmFn.replace('if (!guard.ok) return fail', 'if (false) return fail') }],
    ['换了别家视频号', { ...S, filmCore: { ...S.filmCore, STORE_FINDER: 'sphother' } }],
    ['影片放不出没人管', { ...S, dayWxml: S.dayWxml.replace(' binderror="onFilmError"', '') }],
    ['收起后播放器还在', { ...S, dayWxml: S.dayWxml.replace('wx:if="{{filmOpen && film}}"', 'hidden="{{!filmOpen}}"') }],
    ['翻页不收影片', { ...S, dayJs: S.dayJs.replace("filmOpen: false,\n      filmErr: '',\n      isToday", 'isToday') }],
    ['ERP 放行名单漏一份', { ...S, filmReg: S.filmReg.map((t, i) => (i === 2 ? t.replace("'manageCalendarFilms'", "''") : t)) }],
    ['日历深链不拦', { ...S, calendarPage: S.calendarPage.replace('if (flags && flags.showNatureCalendar === false) {', 'if (false) {') }]
  ]
  let ok = true
  for (const [name, st] of cases) {
    const r = check(st)
    if (r.length) console.log(`  ✓ 检出注入：${name}`)
    else { ok = false; console.error(`  ✗ 漏检：${name}`) }
  }
  if (!ok) process.exit(1)
  console.log(`✓ 自检通过：${cases.length} 条注入全部检出（只改内存副本）`)
  process.exit(0)
}

const errs = check(S)
if (errs.length) {
  console.error(`✗ 博物日历数据 ${errs.length} 处问题：\n  - ` + errs.slice(0, 40).join('\n  - '))
  process.exit(1)
}
console.log('✓ 博物日历：365 天连续、一天一种不重复、图鉴 165 日与云端副本一致、节气候应与农历节日核对通过；2.0 笔记 / 365 幅图版 / 戳印 / 关联词 / 集章册 / 今日一题 / 观察笔记 / 一分钟物种故事契约通过')
