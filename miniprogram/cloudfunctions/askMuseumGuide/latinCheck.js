/**
 * 博物君 · 学名核对（2026-12-27）
 *
 * 大模型最容易编、又最不容易被看出来的就是拉丁学名。回答写完后逐个对馆方资料：
 *   - 「大蓝闪蝶（Morpho didius）」：名字馆里有、学名对不上 → 换成馆方资料里的学名；
 *   - 馆方资料里没有的学名 → 不删，列进 unverified，页面如实注明「未经本馆核对」。
 * 只处理确定的情形：中文名须与馆方名称完全一致，不做近似猜测。
 */
const { RECORDS, BINOMIAL, baseName } = require('./retrieve')

const BY_ZH = new Map()
const KNOWN = new Set()
RECORDS.forEach((r) => {
  if (!BINOMIAL.test(r.latin)) return
  KNOWN.add(binomialOf(r.latin))
  ;[r.zh, baseName(r.zh)].forEach((n) => { if (n.length >= 2 && !BY_ZH.has(n)) BY_ZH.set(n, r.latin) })
})

function binomialOf(latin) {
  return String(latin).replace(/×\s*/g, '').split(' ').slice(0, 2).join(' ').toLowerCase()
}

const LATIN = '[A-Z][a-z]{2,} (?:× )?[a-z][a-z-]{2,}(?: (?:var\\. |subsp\\. )?[a-z][a-z-]{2,})?'
const PAIR_RE = new RegExp(`([\\u4e00-\\u9fa5]{2,14})(\\s*[（(]\\s*(?:学名)?[：:]?\\s*)(${LATIN})(?=\\s*[)）,，])`, 'g')
const LATIN_RE = new RegExp(`\\b${LATIN}`, 'g')
/** 中文名前面允许出现的字：这些字之后才算名字的开头（「例如大蓝闪蝶」认，「白带黑凤蝶」不认） */
const LEAD = /(?:^|[是叫为和与及或如即种的指称])$/

function nameAtEnd(run) {
  for (let i = 0; i <= run.length - 2; i++) {
    const n = run.slice(i)
    if (BY_ZH.has(n)) return LEAD.test(run.slice(0, i)) ? n : ''
  }
  return ''
}

/** 回答 → { answer, fixed: 改正了几处, unverified: 馆方资料里没有的学名（≤ 3） } */
function checkLatin(answer) {
  let fixed = 0
  const text = String(answer || '').replace(PAIR_RE, (m, run, open, latin) => {
    const name = nameAtEnd(run)
    if (!name || binomialOf(latin) === binomialOf(BY_ZH.get(name))) return m
    fixed += 1
    return `${run}${open}${BY_ZH.get(name)}`
  })
  const unverified = []
  ;(text.match(LATIN_RE) || []).forEach((l) => {
    const b = binomialOf(l)
    if (KNOWN.has(b)) return
    const shown = l.replace(/^(\S+ (?:× )?\S+).*$/, '$1')
    if (unverified.indexOf(shown) < 0) unverified.push(shown)
  })
  return { answer: text, fixed, unverified: unverified.slice(0, 3) }
}

module.exports = { checkLatin }
