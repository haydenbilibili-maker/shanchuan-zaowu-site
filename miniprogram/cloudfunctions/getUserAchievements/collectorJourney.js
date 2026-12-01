/**
 * 藏家成长线（2026-11-30 全局扫描审计 J，产品负责人点名「继续做藏家成长线，重点优化升级」）
 *
 * 把分散的六个体验串成一条线：拍一只标本 → 点亮图鉴 → 问博物君 → 点亮成就 → 入藏一件 → 到店一次。
 * 每一步都已有页面，这里只做两件事：
 *   1. 用同一份口径算出每一步走到了哪（全部来自既有集合，只读，不新增写入）；
 *   2. 给出「下一步」—— 第一步没走完的那一站；六站都走完后，引导继续点亮图鉴。
 *
 * 纯函数：输入 metrics（数字），输出 journey；取数在 index.js，守卫 test:collector-journey 直接调本文件。
 *
 * 开关：AI 鉴定（content_display_flags.showAiIdentify）与博物君（museumGuideOpen）关闭时，
 * 对应一站**整站不出现**（不显示、不计入总数、不作为下一步）—— 2026-11-25 审核驳回口径：关闭后不得残留 AI 入口。
 */

/** 站点顺序即成长顺序；url 均为既有页面，type: 'tab' 用 switchTab */
const STAGES = [
  {
    key: 'identify',
    short: '鉴定',
    en: 'IDENTIFY',
    title: '拍一只标本',
    unit: '次鉴定',
    target: 1,
    hint: '用 AI 鉴定认识一件标本',
    cta: '去鉴定',
    url: '/subpackages/feature/identify/index?from=journey'
  },
  {
    key: 'atlas',
    short: '图鉴',
    en: 'ATLAS',
    title: '点亮图鉴',
    unit: '页',
    target: 1,
    hint: '把认识的物种收进山海图鉴',
    cta: '翻开图鉴',
    url: '/subpackages/feature/collection/index'
  },
  {
    key: 'guide',
    short: '博物君',
    en: 'ASK',
    title: '问博物君',
    unit: '问',
    target: 1,
    hint: '向博物君追问一个自然问题',
    cta: '问博物君',
    url: '/subpackages/feature/museum-guide/index?from=user'
  },
  {
    key: 'badge',
    short: '成就',
    en: 'BADGES',
    title: '点亮成就',
    unit: '枚',
    target: 3,
    hint: '点亮 3 枚馆志成就',
    cta: '看成就',
    url: '/subpackages/extra/user/achievements/index'
  },
  {
    key: 'collect',
    short: '入藏',
    en: 'COLLECT',
    title: '入藏一件',
    unit: '件',
    target: 1,
    hint: '把第一件标本带回家',
    cta: '逛馆藏',
    url: '/pages/category/index',
    type: 'tab'
  },
  {
    key: 'visit',
    short: '到店',
    en: 'VISIT',
    title: '到店一次',
    unit: '次',
    target: 1,
    hint: '来门店看看真实的标本',
    cta: '预约参观',
    url: '/subpackages/business/booking/index'
  }
]

/** 走完几站 → 藏家称号（0–6 站） */
const RANKS = ['山海访客', '初识自然', '采集者', '博物学徒', '藏家', '资深藏家', '山海馆友']

/** 图鉴总页数（与 manageAtlas 卷册同口径；六站走完后「下一步」指向继续点亮图鉴） */
const ATLAS_TOTAL_DEFAULT = 200

/** 首次到达某站的时间 → 北京时间「MM·DD」与「YYYY.MM.DD」；取不到返回空串（徽章站没有解锁时间，恒为空） */
function toBeijing(t) {
  if (t == null || t === '') return null
  let ms = null
  if (typeof t === 'number') ms = t
  else if (t instanceof Date) ms = t.getTime()
  else if (typeof t === 'object' && t.$date) ms = new Date(t.$date).getTime()
  else if (/^\d{8}$/.test(String(t))) {
    const s = String(t)
    ms = Date.UTC(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8), 4) // 当天北京中午，避免跨日
  } else ms = new Date(t).getTime()
  if (!Number.isFinite(ms) || ms <= 0) return null
  const d = new Date(ms + 8 * 3600 * 1000)
  return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate() }
}

function stageDate(t) {
  const b = toBeijing(t)
  if (!b) return { date: '', dateFull: '' }
  const mm = String(b.m).padStart(2, '0')
  const dd = String(b.d).padStart(2, '0')
  return { date: `${mm}·${dd}`, dateFull: `${b.y}.${mm}.${dd}` }
}

function toCount(v) {
  const n = Math.floor(Number(v))
  return Number.isFinite(n) && n > 0 ? n : 0
}

/**
 * @param {{ identifyCount?: number, atlasCount?: number, guideCount?: number, badgeCount?: number, orderCount?: number, visitCount?: number, atlasTotal?: number, closed?: { identify?: boolean, guide?: boolean } }} metrics
 */
function buildJourney(metrics = {}) {
  const counts = {
    identify: toCount(metrics.identifyCount),
    atlas: toCount(metrics.atlasCount),
    guide: toCount(metrics.guideCount),
    badge: toCount(metrics.badgeCount),
    collect: toCount(metrics.orderCount),
    visit: toCount(metrics.visitCount)
  }
  const atlasTotal = toCount(metrics.atlasTotal) || ATLAS_TOTAL_DEFAULT

  const closed = metrics.closed || {}
  const openStages = STAGES.filter((s) => !(closed[s.key] === true))
  const stages = openStages.map((s, i) => {
    const count = counts[s.key]
    const done = count >= s.target
    const when = done ? stageDate((metrics.firstAt || {})[s.key]) : { date: '', dateFull: '' }
    return {
      key: s.key,
      no: String(i + 1).padStart(2, '0'),
      en: s.en,
      title: s.title,
      short: s.short,
      hint: s.hint,
      count,
      target: s.target,
      done,
      countText: s.key === 'atlas' ? `${Math.min(count, atlasTotal)} / ${atlasTotal} ${s.unit}` : `${count} ${s.unit}`,
      cta: s.cta,
      url: s.url,
      navType: s.type === 'tab' ? 'tab' : 'page',
      // 藏家护照（2026-12-01）：每站一枚邮戳，盖戳日 = 首次到达该站的日子
      stamp: `st-${s.key}`,
      date: when.date,
      dateFull: when.dateFull
    }
  })

  const doneCount = stages.filter((s) => s.done).length
  const firstOpen = stages.find((s) => !s.done) || null
  const percent = stages.length ? Math.round((doneCount / stages.length) * 100) : 0
  // 称号按完成比例落到 7 档（有站点被关闭时总数变少，比例口径保证称号不因开关跳档失真）
  const rankIndex = stages.length ? Math.round((doneCount / stages.length) * (RANKS.length - 1)) : 0

  let next
  if (firstOpen) {
    next = {
      key: firstOpen.key,
      title: firstOpen.title,
      hint: firstOpen.hint,
      cta: firstOpen.cta,
      url: firstOpen.url,
      navType: firstOpen.navType
    }
  } else {
    const left = Math.max(0, atlasTotal - counts.atlas)
    next = left > 0
      ? {
          key: 'atlas_more',
          title: '继续点亮图鉴',
          hint: `山海图鉴还有 ${left} 页未点亮`,
          cta: '翻开图鉴',
          url: '/subpackages/feature/collection/index',
          navType: 'page'
        }
      : {
          key: 'complete',
          title: '图鉴已全部点亮',
          hint: '你已走完整条成长线',
          cta: '看成就',
          url: '/subpackages/extra/user/achievements/index',
          navType: 'page'
        }
  }

  /**
   * 继续探索（2026-12-01 产品负责人：六站走完后「下一站」只指图鉴，AI 识别 / 博物君 / 到店没有动线）。
   * 与「下一站」互补：下一站是**还没走完的**那一站；这里是**已经走过、值得再走**的入口，
   * 每条都带「你已经走了多少次」，让老用户有下一步可点，而不是停在「图鉴已全亮」。
   * 只列当前开放（未被开关关闭）的模块 —— 关闭的模块不得残留入口。
   */
  const revisitOf = [
    { key: 'identify', label: '再拍一件', hint: '拍一张没鉴定过的标本', cta: '去鉴定' },
    { key: 'guide', label: '再问一个', hint: '把刚看到的现象问博物君', cta: '去提问' },
    { key: 'visit', label: '再去一次门店', hint: '到店看看真实的标本与展陈', cta: '预约到店' }
  ]
  const revisit = revisitOf
    .filter((it) => openStages.some((st) => st.key === it.key) && counts[it.key] > 0)
    .map((it) => {
      const st = openStages.find((x) => x.key === it.key) || STAGES.find((x) => x.key === it.key)
      if (!st) return null
      return {
        key: it.key,
        label: it.label,
        hint: it.hint,
        cta: it.cta,
        meta: st.key === 'atlas' ? `${counts.atlas} 页` : `${counts[it.key]} ${st.unit}`,
        url: st.url,
        navType: st.type === 'tab' ? 'tab' : 'page'
      }
    })
    .filter(Boolean)

  return {
    version: 1,
    rank: RANKS[rankIndex],
    nextRank: rankIndex < RANKS.length - 1 ? RANKS[rankIndex + 1] : '',
    doneCount,
    total: stages.length,
    percent,
    stages,
    next,
    revisit
  }
}

/** 取数失败时的兜底：AI 两站按关处理（fail-closed，与开关缺字段同口径） */
function emptyJourney() {
  return buildJourney({ closed: { identify: true, guide: true } })
}

module.exports = { STAGES, RANKS, ATLAS_TOTAL_DEFAULT, buildJourney, emptyJourney, stageDate }
