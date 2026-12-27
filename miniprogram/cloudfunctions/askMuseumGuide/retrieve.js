/**
 * 博物君 · 馆方资料检索（2026-12-27 重写物种匹配）
 *
 * 问题 → 该带哪些馆方资料给模型：图鉴 200 种、博物日历 365 种、养护指南 7 份。
 * 原则：宁可少认，不可认错。
 *   - 长名先认，认过的字不再给短名用：「乌桕大蚕蛾」不会又认出「乌桕」；
 *   - 统称（闪蝶 / 押花 / 芋螺…）只告诉模型「馆里这一类有哪几种」，不拿某一种的资料当整类讲；
 *   - 追问（「它吃什么」）才往前找物种，只看访客的话，不看博物君自己的回答。
 */
const ATLAS = require('./atlasDigest')
const CALENDAR = require('./calendarDigest')
const CARE = require('./careDigest')

const SPECIES_MAX = 3
const BINOMIAL = /^[A-Z][a-z]+ (× )?[a-z-]+/

const baseName = (zh) => String(zh || '').replace(/(叶押花|押花|枝叶标本|标本|松塔|叶脉|壳)$/, '')

/** 同一物种在图鉴与日历里的两份资料合成一条：{ zh, latin, category, no?, date?, atlas?, cal? } */
const RECORDS = []
const byKey = new Map()
ATLAS.species.forEach((s) => {
  const r = { no: s.no, zh: s.zh, latin: s.latin, category: s.category, atlas: s, cal: null }
  RECORDS.push(r)
  byKey.set(baseName(s.zh), r)
  if (BINOMIAL.test(s.latin)) byKey.set(s.latin.toLowerCase(), r)
})
CALENDAR.forEach((d) => {
  const hit = byKey.get(baseName(d.zh)) || byKey.get(d.latin.toLowerCase())
  if (hit) { hit.cal = d; hit.date = d.date; return }
  const r = { no: '', date: d.date, zh: d.zh, latin: d.latin, category: d.category, atlas: null, cal: d }
  RECORDS.push(r)
  byKey.set(baseName(d.zh), r)
})

/** 单字名（梅 / 鲤 / 桂）在句子里太容易误中，只认带类别字的写法 */
function calendarNames(r) {
  const n = r.cal.zh
  if (n.length > 1) return [n]
  if (r.cal.category === '植物') return [`${n}花`, `${n}树`]
  if (r.cal.category === '鱼类') return [`${n}鱼`]
  return []
}

const VOCAB = []
const groupMap = new Map()
RECORDS.forEach((r) => {
  const names = new Set()
  if (r.atlas) r.atlas.aliases.forEach((a) => names.add(a))
  if (r.cal) { calendarNames(r).forEach((a) => names.add(a)); if (BINOMIAL.test(r.cal.latin)) names.add(r.cal.latin) }
  names.forEach((name) => VOCAB.push({ name: name.toLowerCase(), rec: r }))
  if (r.atlas) r.atlas.groups.forEach((g) => {
    if (!groupMap.has(g)) groupMap.set(g, [])
    groupMap.get(g).push(r)
  })
})
groupMap.forEach((list, g) => VOCAB.push({ name: g.toLowerCase(), group: g, list }))
VOCAB.sort((a, b) => b.name.length - a.name.length || (a.rec ? -1 : 1))

/**
 * 「白带黑凤蝶」不是「黑凤蝶」：动物名前面还贴着颜色 / 斑纹 / 地名这类限定字，多半是另一种 ——
 * 占住这几个字（短名也别再认），但不当成馆里这一种。
 */
const ANIMAL_END = /[蝶蛾虫甲螺贝蜓蜻蟌]$/
const MODIFIER = /[带斑尾纹翅色大小白黑红黄蓝绿紫金银褐灰国洲洋]$/

const isLatin = (s) => /^[a-z]/.test(s)

/** 一段话里点到的物种与统称，按出现顺序 */
function findNames(text) {
  const t = String(text || '').toLowerCase()
  const taken = new Array(t.length).fill(false)
  const found = []
  VOCAB.forEach((v) => {
    let from = 0
    for (;;) {
      const i = t.indexOf(v.name, from)
      if (i < 0) break
      from = i + 1
      const end = i + v.name.length
      // 拉丁名按整词认；中文不分词，靠「长名先占位」
      if (isLatin(v.name) && (/[a-z]/.test(t[i - 1] || '') || /[a-z]/.test(t[end] || ''))) continue
      if (taken.slice(i, end).some(Boolean)) continue
      for (let k = i; k < end; k++) taken[k] = true
      if (v.rec && ANIMAL_END.test(v.name) && MODIFIER.test(t.slice(0, i))) continue
      found.push({ at: i, v })
    }
  })
  found.sort((a, b) => a.at - b.at)
  const species = []
  const groups = []
  found.forEach(({ v }) => {
    if (v.rec) { if (species.indexOf(v.rec) < 0) species.push(v.rec) }
    else if (!groups.some((g) => g.name === v.group)) groups.push({ name: v.group, list: v.list })
  })
  return { species, groups }
}

function matchSpecies(text, limit) {
  return findNames(text).species.slice(0, limit || SPECIES_MAX)
}

/* ------------------------------ 养护 ------------------------------ */

const CARE_RE = /保存|养护|保养|护理|防潮|防虫|防霉|发霉|长霉|受潮|返潮|褪色|变色|掉色|泛黄|清洁|清洗|水洗|擦|除尘|灰尘|落灰|浮灰|搬家|运输|邮寄|摆放|摆在|放在|挂在|暴晒|日晒|晒|避光|湿度|干燥剂|樟脑|虫蛀|蛀|开裂|断裂|碎屑/
const LIVE_RE = /饲养|养活|喂养|种植|浇水|施肥|养一只|养在/
const CARE_BY_WORD = [
  ['INSECTA', /蝴蝶|昆虫|甲虫|蛾|蝶|蜻蜓|翅/],
  ['PLANTAE', /押花|植物|花|叶|果实|蕨/],
  ['MARINE', /贝|螺|海星|海胆|珊瑚|海洋|湿标本|浸/],
  ['MINERALS', /矿|晶|石|陨/],
  ['ANIMALIA', /剥制|骨骼|头骨|皮毛|羽毛|鸟|兽|动物/],
  ['FRAMING', /相框|画框|木框|金属框|玻璃罩|装裱|背板/]
]
const CARE_BY_CATEGORY = { 昆虫: 'INSECTA', 植物: 'PLANTAE', 海洋: 'MARINE', 矿石: 'MINERALS', 鸟类: 'ANIMALIA', 兽类: 'ANIMALIA' }

/** 养护类问题 → 该看哪几份指南（最多 2 份；说不清是哪类就给通用安放） */
function careCategories(question, species) {
  const q = String(question || '')
  if (!CARE_RE.test(q) || LIVE_RE.test(q)) return []
  const out = []
  const add = (k) => { if (k && out.indexOf(k) < 0) out.push(k) }
  ;(species || []).forEach((s) => add(CARE_BY_CATEGORY[s.category]))
  if (!out.length) CARE_BY_WORD.forEach(([k, re]) => { if (re.test(q)) add(k) })
  if (!out.length && /标本|藏品/.test(q)) add('GENERAL')
  return out.slice(0, 2)
}

/* ------------------------------ 汇总 ------------------------------ */

const PRONOUN_RE = /它|牠|这种|这个|这件|这只|这块|那种|那只|那个|前者|后者|两者|刚才|上面|再讲|再多|继续/

/** 像不像追问：有指代词，或短到没有主语 */
function isFollowUp(question) {
  const q = String(question || '')
  return PRONOUN_RE.test(q) || q.replace(/[？?。！!\s]/g, '').length <= 7
}

/** 问题（+ 最近访客的话）→ { species, groups, care } */
function retrieve(question, history) {
  const now = findNames(question)
  let species = now.species.slice(0, SPECIES_MAX)
  if (!species.length && !now.groups.length && isFollowUp(question)) {
    const users = (history || []).filter((h) => h.role === 'user').slice(-3).reverse()
    for (const h of users) {
      species = matchSpecies(h.content, SPECIES_MAX)
      if (species.length) break
    }
  }
  return { species, groups: now.groups.slice(0, 2), care: careCategories(question, species) }
}

/** 给页面看的「馆方资料」：图鉴 / 日历 / 养护，最多 3 条 */
function basisOf(found, careGuides) {
  const out = []
  found.species.forEach((s) => out.push(s.no ? { type: 'atlas', id: s.no, title: s.zh } : { type: 'calendar', id: s.date, title: s.zh }))
  found.care.forEach((k) => {
    const g = (careGuides || CARE).find((x) => x.category === k)
    if (g) out.push({ type: 'care', id: k, title: g.title })
  })
  return out.slice(0, 3)
}

module.exports = { RECORDS, CARE, BINOMIAL, baseName, findNames, matchSpecies, careCategories, isFollowUp, retrieve, basisOf }
