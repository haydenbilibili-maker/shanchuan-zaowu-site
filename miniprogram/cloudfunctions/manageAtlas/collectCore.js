const {
  METHODS,
  ATLAS_SERIES,
  ATLAS_SPECIES,
  getSpeciesById,
  getSpotById,
  matchSpeciesByNames,
  parseSpotCode,
  publicSpecies,
  isFrostDescent,
  toCst
} = require('./catalog')

const COL_ATLAS = 'user_atlas'
const COL_LOGS = 'atlas_logs'
const COL_STAMPS = 'calendar_stamps'

function isMissingCol(e) {
  const msg = (e && (e.message || e.errMsg)) || ''
  const str = JSON.stringify(e || {})
  return /COLLECTION_NOT_EXIST|not exist|502005|ResourceNotFound/i.test(msg + str)
}

async function listUnlocks(db, openid) {
  try {
    const res = await db.collection(COL_ATLAS).where({ _openid: openid }).limit(200).get()
    return res.data || []
  } catch (e) {
    if (isMissingCol(e)) return []
    throw e
  }
}

async function listLogs(db, openid, speciesId, limit) {
  try {
    let q = db.collection(COL_LOGS).where(
      speciesId ? { _openid: openid, speciesId } : { _openid: openid }
    )
    q = q.orderBy('createdAt', 'desc').limit(limit || 50)
    const res = await q.get()
    return res.data || []
  } catch (e) {
    if (isMissingCol(e)) return []
    throw e
  }
}

async function findUnlock(db, openid, speciesId) {
  try {
    const res = await db
      .collection(COL_ATLAS)
      .where({ _openid: openid, speciesId })
      .limit(1)
      .get()
    return (res.data && res.data[0]) || null
  } catch (e) {
    if (isMissingCol(e)) return null
    throw e
  }
}

function methodLabel(method) {
  return (METHODS[method] && METHODS[method].logLabel) || '记下'
}

async function writeLog(db, openid, row) {
  const now = Date.now()
  try {
    await db.collection(COL_LOGS).add({
      data: Object.assign(
        {
          _openid: openid,
          createdAt: now
        },
        row
      )
    })
  } catch (e) {
    if (isMissingCol(e)) {
      return { skipped: true, reason: 'atlas_logs 集合未创建' }
    }
    throw e
  }
  return { ok: true }
}

async function unlockSpecies(db, openid, species, extra) {
  const existing = await findUnlock(db, openid, species.id)
  const now = Date.now()
  const log = {
    speciesId: species.id,
    speciesName: species.nameZh,
    method: extra.method,
    source: extra.source || '',
    place: extra.place || '',
    recordId: extra.recordId || '',
    orderId: extra.orderId || '',
    spotId: extra.spotId || '',
    wild: false
  }
  if (existing) {
    await writeLog(db, openid, log)
    return { already: true, first: false, species }
  }
  try {
    await db.collection(COL_ATLAS).add({
      data: {
        _openid: openid,
        speciesId: species.id,
        rarity: species.rarity,
        method: extra.method,
        unlockedAt: now,
        place: extra.place || ''
      }
    })
  } catch (e) {
    if (isMissingCol(e)) {
      return { success: false, msg: '图鉴库尚未装订，请在云开发中创建 user_atlas、atlas_logs 集合后重试' }
    }
    throw e
  }
  await writeLog(db, openid, log)
  return { already: false, first: true, species }
}

function seriesProgress(unlockedIds) {
  const set = {}
  unlockedIds.forEach((id) => {
    set[id] = true
  })
  return ATLAS_SERIES.map((s) => {
    const got = s.speciesIds.filter((id) => set[id]).length
    return {
      id: s.id,
      name: s.name,
      blurb: s.blurb,
      total: s.speciesIds.length,
      got,
      complete: got >= s.speciesIds.length && s.speciesIds.length > 0
    }
  })
}

function buildStats(unlocks) {
  const ids = unlocks.map((u) => u.speciesId)
  const byRarity = { common: 0, rare: 0, legendary: 0 }
  ATLAS_SPECIES.forEach((sp) => {
    if (ids.indexOf(sp.id) === -1) return
    byRarity[sp.rarity] = (byRarity[sp.rarity] || 0) + 1
  })
  const total = ATLAS_SPECIES.length
  const unlocked = ids.filter((id) => ATLAS_SPECIES.some((s) => s.id === id)).length
  return {
    total,
    unlocked,
    percent: total ? Math.round((unlocked / total) * 100) : 0,
    byRarity,
    series: seriesProgress(ids)
  }
}

async function collectBySpot(db, openid, code, storeName) {
  const spotId = parseSpotCode(code)
  const spot = getSpotById(spotId)
  if (!spot) {
    return { success: false, msg: '这枚印记还不被图鉴认识。' }
  }
  const species = getSpeciesById(spot.speciesId)
  if (!species) return { success: false, msg: '对应的一页还没装订。' }
  const result = await unlockSpecies(db, openid, species, {
    method: 'discover',
    source: 'spot',
    spotId: spot.id,
    place: storeName || spot.hint
  })
  if (result.success === false) return result
  return {
    success: true,
    already: result.already,
    first: result.first,
    method: 'discover',
    species: publicSpecies(species, true),
    msg: result.already ? '这一页已经在你的本子上了。' : '藏在馆里的一页，被你翻开了。'
  }
}

async function collectByPhoto(db, openid, names, recordId, place) {
  const species = matchSpeciesByNames(names)
  if (!species) {
    const zh = (Array.isArray(names) ? names[0] : names) || ''
    await writeLog(db, openid, {
      speciesId: '',
      speciesName: zh || '未命名',
      method: 'photo',
      source: 'identify',
      recordId: recordId || '',
      place: place || '野外',
      wild: true
    })
    return {
      success: true,
      matched: false,
      wild: true,
      msg: zh ? `记下了「${zh}」。图鉴里还没有对应的一页。` : '这一笔写在野外笔记里。'
    }
  }
  const result = await unlockSpecies(db, openid, species, {
    method: 'photo',
    source: 'identify',
    recordId: recordId || '',
    place: place || '镜头'
  })
  if (result.success === false) return result
  return {
    success: true,
    matched: true,
    already: result.already,
    first: result.first,
    method: 'photo',
    species: publicSpecies(species, true),
    msg: result.already ? '这一页已经点亮过了。' : '图鉴卡点亮，采集日志已落笔。'
  }
}

async function collectByPurchase(db, openid, names, orderId) {
  const species = matchSpeciesByNames(names)
  if (!species) {
    return { success: true, matched: false, msg: '' }
  }
  const result = await unlockSpecies(db, openid, species, {
    method: 'behavior',
    source: 'purchase',
    orderId: orderId || '',
    place: '随收藏落入'
  })
  if (result.success === false) return result
  return {
    success: true,
    matched: true,
    already: result.already,
    first: result.first,
    method: 'behavior',
    species: publicSpecies(species, true),
    msg: result.already ? '' : `「${species.nameZh}」写入图鉴。`
  }
}

async function collectEncounter(db, openid, storeName) {
  if (!isFrostDescent(new Date())) {
    return { success: true, matched: false, msg: '' }
  }
  const species = getSpeciesById('023')
  if (!species) return { success: true, matched: false }
  const result = await unlockSpecies(db, openid, species, {
    method: 'encounter',
    source: 'frost',
    place: storeName || '山海馆'
  })
  if (result.success === false) return result
  return {
    success: true,
    matched: true,
    already: result.already,
    first: result.first,
    method: 'encounter',
    species: publicSpecies(species, true),
    msg: result.already ? '' : '霜降这一天，血漪蛱蝶愿意被慢慢看见。'
  }
}

/**
 * 博物日历（2026-12-06）：打开当天日签 → 点亮当天的图鉴物种（偶遇采集）。
 * 只认服务端的「今天」（北京时间）：客户端不能指定日期，翻到别的日子不会点亮。
 * 已点亮过则直接返回，不再写足迹（避免每天打开都刷一条日志）。
 */
/**
 * 博物日历集章册：当天打开日签 = 盖一枚日戳（2026-12-07）。一人一年一份文档，days[MMDD] = 盖戳时间。
 * 日期只由服务端判定（与点亮图鉴同口径）；集合未创建时静默跳过，不影响点亮图鉴。
 */
async function stampCalendarDay(db, openid, mmdd, now) {
  const id = `${openid}_2027`
  const at = now || Date.now()
  try {
    const col = db.collection(COL_STAMPS)
    const got = await col.where({ _id: id }).limit(1).get()
    const doc = got && got.data && got.data[0]
    if (doc) {
      const days = doc.days || {}
      const had = Object.keys(days).length
      if (days[mmdd]) return { stamped: true, first: false, count: had }
      await col.doc(id).update({ data: { [`days.${mmdd}`]: at, updatedAt: at } })
      return { stamped: true, first: true, count: had + 1 }
    }
    await col.add({ data: { _id: id, _openid: openid, year: 2027, days: { [mmdd]: at }, createdAt: at, updatedAt: at } })
    return { stamped: true, first: true, count: 1 }
  } catch (e) {
    if (isMissingCol(e)) return { stamped: false, skipped: true }
    console.warn('stampCalendarDay', e && e.message)
    return { stamped: false }
  }
}

/** 集章册：本人 2027 年已盖的日戳（MMDD → 时间） */
async function listCalendarStamps(db, openid) {
  try {
    const got = await db.collection(COL_STAMPS).where({ _id: `${openid}_2027` }).limit(1).get()
    const doc = got && got.data && got.data[0]
    return { days: (doc && doc.days) || {} }
  } catch (e) {
    if (isMissingCol(e)) return { days: {}, skipped: true }
    throw e
  }
}

async function collectCalendarDay(db, openid, now) {
  const { CALENDAR_ATLAS_DAYS } = require('./calendarDays')
  const cst = toCst(now || new Date())
  if (cst.getFullYear() !== 2027) return { success: true, matched: false, reason: 'out_of_year' }
  const mmdd = String(cst.getMonth() + 1).padStart(2, '0') + String(cst.getDate()).padStart(2, '0')
  const stamp = await stampCalendarDay(db, openid, mmdd, now ? now.getTime() : Date.now())
  const speciesId = CALENDAR_ATLAS_DAYS[mmdd]
  if (!speciesId) return { success: true, matched: false, reason: 'not_atlas_day', mmdd, stamp }
  const species = getSpeciesById(speciesId)
  if (!species) return { success: true, matched: false, reason: 'unknown_species', mmdd, stamp }
  const existing = await findUnlock(db, openid, species.id)
  if (existing) {
    return { success: true, matched: true, already: true, first: false, method: 'encounter', mmdd, stamp, species: publicSpecies(species, true) }
  }
  const result = await unlockSpecies(db, openid, species, { method: 'encounter', source: 'calendar', place: '博物日历' })
  if (result.success === false) return Object.assign({}, result, { stamp, mmdd })
  return {
    success: true,
    matched: true,
    already: false,
    first: true,
    method: 'encounter',
    mmdd,
    stamp,
    species: publicSpecies(species, true),
    msg: `今天的日签，翻开了图鉴第 ${species.no} 页。`
  }
}

module.exports = {
  COL_ATLAS,
  collectCalendarDay,
  listCalendarStamps,
  COL_STAMPS,
  COL_LOGS,
  isMissingCol,
  listUnlocks,
  listLogs,
  buildStats,
  collectBySpot,
  collectByPhoto,
  collectByPurchase,
  collectEncounter,
  publicSpecies
}
