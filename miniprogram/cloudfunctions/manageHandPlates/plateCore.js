/**
 * 博物日历手绘图版 · 规则与读写（2026-12-25，产品负责人：手绘由标本师在标本师工作台上传与初步处理，超管审核）
 *
 * 一件原作一份文档，_id = 编号 SH-P-0001（商品、证书、图版共用）。流转：
 *   sketch 待交草图 → sketchReview 待核对 → paint 待拍手绘 → plateReview 待终审
 *     → mount 可以装裱 → finished 待排期 → live 已上线
 * 标本师自主上传（origin = self）：跳过派单与草图，paint → plateReview → 终审通过即进图库；
 *   物种和日历对得上、那天又空着 → 直接 live；对不上或当天已有别的手绘 → library 已入图库，超管可再排。
 *   退回：sketchReview → sketch、plateReview → paint（都要写原因）；下线：live → finished；作废：void。
 *
 * 硬规则：
 *   · 原作会出售，装裱后扫不了 → 终审通过（mount）之前，标本师端不出现「可以装裱」，也不收成品照。
 *   · 执笔人不能审自己的画（超管也不行）。
 *   · 原图逐字节核对大小后才进终审；原图不返回给顾客端。
 *   · 日历只读接口：手绘到当天（北京时间）才给图，之前只给「这天有手绘」；不返回买家、成交价、openid。
 */
const { CALENDAR_SPECIES } = require('./calendarSpecies')

const COL = 'hand_plates'
const YEAR = 2027
const MAX_ORIGINAL = 40 * 1024 * 1024
const MIN_EDGE = 1600
const STATUS = {
  sketch: '待交草图',
  sketchReview: '草图待核对',
  paint: '待拍手绘',
  plateReview: '待终审',
  mount: '可以装裱',
  finished: '待排期',
  live: '已上线',
  library: '已入图库',
  void: '已作废'
}

class PlateError extends Error {
  constructor(msg, code) {
    super(msg)
    this.code = code || 'BAD_REQUEST'
  }
}

/** 手绘图库 = 终审通过的全部手绘，不论派单还是自主上传 */
const APPROVED = ['mount', 'finished', 'live', 'library']
const PAGE = 30
const MAX_DRAFTS = 10

const text = (v, max) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max)

function speciesOf(mmdd) {
  const row = CALENDAR_SPECIES[String(mmdd || '')]
  return row ? { mmdd: String(mmdd), nameZh: row[0], nameLatin: row[1], category: row[2], guarded: row[3] === 1 } : null
}

/** 比对用：去掉空格、间隔号、大小写差异，以及「标本 / 押花」这类后缀 */
function nameKey(v) {
  return String(v || '').toLowerCase().replace(/[\s·・.()（）]/g, '').replace(/(标本|押花)$/, '')
}

/** 名字或学名完全对得上才算同一种（日历里中文名、学名都不重复）；「闪蝶」对不上「蓝闪蝶」 */
function matchSpecies(nameZh, nameLatin) {
  const zh = nameKey(nameZh)
  const la = nameKey(nameLatin)
  const mmdd = Object.keys(CALENDAR_SPECIES).find((d) => {
    const s = CALENDAR_SPECIES[d]
    return (zh && nameKey(s[0]) === zh) || (la && nameKey(s[1]) === la)
  })
  return mmdd ? speciesOf(mmdd) : null
}

/** 边打字边找：中文名或学名里含这几个字的，最多 6 个 */
function suggestSpecies(keyword) {
  const k = nameKey(text(keyword, 40))
  if (!k) return []
  return Object.keys(CALENDAR_SPECIES).filter((d) => {
    const s = CALENDAR_SPECIES[d]
    return nameKey(s[0]).indexOf(k) !== -1 || (k.length > 2 && nameKey(s[1]).indexOf(k) !== -1)
  }).sort((a, b) => nameKey(CALENDAR_SPECIES[a][0]).length - nameKey(CALENDAR_SPECIES[b][0]).length || (a < b ? -1 : 1)).slice(0, 6).map(speciesOf)
}

const dayText = (mmdd) => `${Number(mmdd.slice(0, 2))} 月 ${Number(mmdd.slice(2))} 日`

/** 北京时间今天 YYYY-MM-DD */
function todayCst(now) {
  return new Date((now || Date.now()) + 8 * 3600 * 1000).toISOString().slice(0, 10)
}

function dateOf(mmdd) {
  return `${YEAR}-${mmdd.slice(0, 2)}-${mmdd.slice(2)}`
}

/** 只收本件目录下的云文件：别人的图、外链、换目录都不认 */
function ownFile(fileID, no) {
  const s = String(fileID || '').trim()
  if (s.length > 512 || !/^cloud:\/\/[^/]+\//.test(s)) return ''
  const path = s.replace(/^cloud:\/\/[^/]+\//, '')
  if (path.indexOf('..') !== -1 || path.indexOf(`hand-plates/${no}/`) !== 0) return ''
  return s
}

/** 读 JPG / PNG 头里的宽高；不是这两种返回 null */
function imageSize(buf) {
  if (!buf || buf.length < 24) return null
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return { type: 'png', width: buf.readUInt32BE(16), height: buf.readUInt32BE(20), alpha: buf[25] === 6 || buf[25] === 4 }
  }
  if (buf[0] === 0xff && buf[1] === 0xd8) {
    let i = 2
    while (i + 9 < buf.length) {
      if (buf[i] !== 0xff) { i += 1; continue }
      const m = buf[i + 1]
      if (m === 0xff) { i += 1; continue }
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
        return { type: 'jpg', height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7), alpha: false }
      }
      if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { i += 2; continue }
      i += 2 + buf.readUInt16BE(i + 2)
    }
  }
  return null
}

/**
 * @param {{ db: object, download: (fileID: string) => Promise<Buffer>, now?: () => number }} deps
 */
function createPlates({ db, download, now }) {
  const _ = db.command
  const clock = now || Date.now

  async function get(no) {
    if (!/^SH-P-\d{4}$/.test(String(no || ''))) throw new PlateError('没有找到这件手绘')
    try {
      const res = await db.collection(COL).doc(no).get()
      if (res && res.data) return Array.isArray(res.data) ? res.data[0] : res.data
    } catch (e) { /* 不存在按没有处理 */ }
    throw new PlateError('没有找到这件手绘', 'NOT_FOUND')
  }

  /** 条件更新：状态还是读到时的那个才写，两个人同时点不会互相覆盖 */
  async function move(row, from, patch, actor, note) {
    if (from.indexOf(row.status) === -1) throw new PlateError(`这件现在是「${STATUS[row.status] || '未知'}」，不能这样操作`, 'BAD_STATUS')
    const at = clock()
    const log = (row.log || []).concat([{ at, by: text(actor.name, 32), to: patch.status || row.status, note: text(note, 120) }]).slice(-40)
    // rev 一并核对：同一状态内的连续改动（如重复提交）也不会互相覆盖
    const res = await db.collection(COL).where({ _id: row._id, status: row.status, rev: row.rev || 0 })
      .update({ data: Object.assign({}, patch, { log, rev: (row.rev || 0) + 1, updatedAt: at }) })
    if (!res || !res.stats || res.stats.updated !== 1) throw new PlateError('刚刚有人改过这件，请刷新后再试', 'CONFLICT')
    return Object.assign({}, row, patch, { log })
  }

  async function readImage(fileID, no, label) {
    const id = ownFile(fileID, no)
    if (!id) throw new PlateError(`${label}没有传好，请重新上传`)
    let buf
    try { buf = await download(id) } catch (e) { throw new PlateError(`${label}没有传好，请重新上传`) }
    const size = imageSize(buf)
    if (!size) throw new PlateError(`${label}要用 JPG 或 PNG 图片`)
    return { fileID: id, bytes: buf.length, width: size.width, height: size.height, alpha: size.alpha, type: size.type }
  }

  async function nextNo() {
    const res = await db.collection(COL).orderBy('_id', 'desc').limit(1).get()
    const last = res.data && res.data[0] ? Number(String(res.data[0]._id).slice(5)) : 0
    return `SH-P-${String(last + 1).padStart(4, '0')}`
  }

  /** 固定 _id 写入：两人同时建单撞号时，后写的那次换下一个号 */
  async function create(data) {
    for (let i = 0; i < 5; i++) {
      const no = await nextNo()
      try {
        await db.collection(COL).add({ data: Object.assign({ _id: no }, data) })
        return no
      } catch (e) {
        if (!/duplicate|exist|E11000/i.test(String((e && (e.errMsg || e.message)) || ''))) throw e
      }
    }
    throw new PlateError('编号没有取到，请再试一次', 'CONFLICT')
  }

  /** 这一天已经上线的手绘编号；没有返回空 */
  async function liveOn(mmdd) {
    const res = await db.collection(COL).where({ mmdd, status: 'live' }).limit(1).get()
    return res.data && res.data[0] ? res.data[0]._id : ''
  }

  const mustArtist = (row, actor) => {
    if (row.artistOpenid !== actor.openid) throw new PlateError('这件不是你的手绘', 'FORBIDDEN')
  }
  const mustNotArtist = (row, actor) => {
    if (row.artistOpenid === actor.openid) throw new PlateError('不能审自己画的，请另一位超管来审', 'SELF_REVIEW')
  }
  const reasonOf = (v) => {
    const r = text(v, 120)
    if (r.length < 2) throw new PlateError('请写明退回原因')
    return r
  }

  return {
    get,

    async assign(actor, ev) {
      const sp = speciesOf(ev.mmdd)
      if (!sp) throw new PlateError('请选日历上的一天')
      if (sp.guarded && ev.sourceChecked !== true) throw new PlateError('这种提示受保护，请先核对标本来源再派单', 'GUARDED')
      const framerId = text(ev.framerId, 64)
      if (!framerId) throw new PlateError('请选标本师')
      let framer = null
      try {
        const res = await db.collection('framers').doc(framerId).get()
        framer = Array.isArray(res.data) ? res.data[0] : res.data
      } catch (e) { framer = null }
      if (!framer) throw new PlateError('没有找到这位标本师')
      if (!framer.staffOpenid) throw new PlateError('这位标本师还没有绑定员工账号，收不到派单')
      const at = clock()
      const data = {
        mmdd: sp.mmdd, nameZh: sp.nameZh, nameLatin: sp.nameLatin, guarded: sp.guarded,
        framerId, artistOpenid: framer.staffOpenid, artistName: text(framer.name, 32),
        origin: 'assign', brief: text(ev.brief, 200), status: 'sketch', reject: '', rev: 0,
        sketch: null, original: null, plate: null, work: null,
        medium: '', sizeText: '', memo: '', source: '', productId: '',
        log: [{ at, by: text(actor.name, 32), to: 'sketch', note: '派单' }],
        createdBy: actor.openid, createdAt: at, updatedAt: at
      }
      return { no: await create(data) }
    },

    /** 自主上传：标本师自己起一件，直接到「待拍手绘」；物种对得上日历就带上那一天 */
    async createSelf(actor, ev) {
      const res = await db.collection('framers').where({ staffOpenid: actor.openid }).limit(1).get()
      const framer = res.data && res.data[0]
      if (!framer) throw new PlateError('还没有你的标本师档案，请联系超管登记后再上传')
      const nameZh = text(ev.nameZh, 24)
      const nameLatin = text(ev.nameLatin, 60)
      if (!nameZh) throw new PlateError('请填画的是什么')
      const mine = await db.collection(COL).where({ artistOpenid: actor.openid, origin: 'self', status: 'paint' }).limit(MAX_DRAFTS).get()
      if ((mine.data || []).length >= MAX_DRAFTS) throw new PlateError(`有 ${MAX_DRAFTS} 件还没拍完，先拍完或撤掉几件`)
      const sp = matchSpecies(nameZh, nameLatin)
      const at = clock()
      const row = {
        origin: 'self', mmdd: sp ? sp.mmdd : '', nameZh: sp ? sp.nameZh : nameZh, nameLatin: sp ? sp.nameLatin : nameLatin, guarded: !!(sp && sp.guarded),
        framerId: framer._id, artistOpenid: actor.openid, artistName: text(framer.name, 32),
        brief: '', status: 'paint', reject: '', rev: 0,
        sketch: null, original: null, plate: null, work: null,
        medium: '', sizeText: '', memo: '', source: '', productId: '',
        log: [{ at, by: text(actor.name, 32), to: 'paint', note: '自主上传' }],
        createdBy: actor.openid, createdAt: at, updatedAt: at
      }
      return { no: await create(row), mmdd: row.mmdd, nameZh: row.nameZh, artist: row.artistName }
    },

    /** 撤掉自己起的、还没交终审的 */
    async withdraw(actor, ev) {
      const row = await get(ev.no)
      mustArtist(row, actor)
      if (row.origin !== 'self') throw new PlateError('派给你的手绘不能自己撤，请找超管')
      await move(row, ['paint'], { status: 'void' }, actor, '自己撤掉')
      return {}
    },

    /** 上传前边打字边对：exact = 就是这一种（与建件时同一规则），species = 看着像的 */
    async match(ev) {
      const exact = matchSpecies(text(ev.keyword, 24), text(ev.nameLatin, 60))
      const found = suggestSpecies(ev.keyword).filter((s) => !exact || s.mmdd !== exact.mmdd).concat(exact || [])
      if (!found.length) return { species: [], exact: null }
      const live = await db.collection(COL).where({ mmdd: _.in(found.map((s) => s.mmdd)), status: 'live' }).limit(10).get()
      const taken = (live.data || []).map((r) => r.mmdd)
      const species = found.map((s) => Object.assign({}, s, { taken: taken.indexOf(s.mmdd) !== -1 }))
      return { species, exact: exact ? species.find((s) => s.mmdd === exact.mmdd) : null }
    },

    async submitSketch(actor, ev) {
      const row = await get(ev.no)
      mustArtist(row, actor)
      const img = await readImage(ev.fileID, row._id, '草图')
      await move(row, ['sketch'], { status: 'sketchReview', reject: '', sketch: img }, actor, '交草图')
      return {}
    },

    async submitPlate(actor, ev) {
      const row = await get(ev.no)
      mustArtist(row, actor)
      if (row.status !== 'paint') throw new PlateError(`这件现在是「${STATUS[row.status] || '未知'}」，不能这样操作`, 'BAD_STATUS')
      const medium = text(ev.medium, 40)
      const sizeText = text(ev.sizeText, 40)
      const source = text(ev.source, 80)
      if (!medium) throw new PlateError('请填画材')
      if (!sizeText) throw new PlateError('请填画的尺寸')
      if (!source) throw new PlateError('请填参考来源')
      const original = await readImage(ev.originalID, row._id, '原图')
      if (Number(ev.originalBytes) !== original.bytes) throw new PlateError('原图没有传完整，请重新上传')
      if (original.bytes > MAX_ORIGINAL) throw new PlateError('原图超过 40 MB，请导出小一点的 JPG')
      if (Math.min(original.width, original.height) < MIN_EDGE) throw new PlateError('原图太小，短边要在 1600 像素以上，请用原图重传')
      const plate = await readImage(ev.plateID, row._id, '处理后的图')
      if (!plate.alpha || plate.width !== plate.height) throw new PlateError('处理后的图不完整，请重新处理')
      await move(row, ['paint'], {
        status: 'plateReview', reject: '', original, plate, medium, sizeText, source,
        memo: text(ev.memo, 30), from: ev.from === 'scan' ? 'scan' : 'photo'
      }, actor, '交手绘')
      return {}
    },

    async submitWork(actor, ev) {
      const row = await get(ev.no)
      mustArtist(row, actor)
      const img = await readImage(ev.fileID, row._id, '成品照')
      // 图库里的补成品照，仍留在图库
      await move(row, ['mount', 'finished', 'library'], { status: row.status === 'library' ? 'library' : 'finished', work: img }, actor, '交成品照')
      return {}
    },

    async reviewSketch(actor, ev) {
      const row = await get(ev.no)
      mustNotArtist(row, actor)
      if (ev.pass === true) await move(row, ['sketchReview'], { status: 'paint', reject: '' }, actor, '草图通过')
      else {
        const why = reasonOf(ev.reason)
        await move(row, ['sketchReview'], { status: 'sketch', reject: why }, actor, `退回草图：${why}`)
      }
      return {}
    },

    async reviewPlate(actor, ev) {
      const row = await get(ev.no)
      mustNotArtist(row, actor)
      if (ev.pass === true && row.origin === 'self') {
        // 派单的在派单时核对过来源；自主上传的没有这一步，放在终审
        if (row.guarded && ev.sourceChecked !== true) throw new PlateError('这种提示受保护，请先核对标本来源再通过', 'GUARDED')
        const day = row.mmdd && !(await liveOn(row.mmdd)) ? row.mmdd : ''
        const status = day ? 'live' : 'library'
        await move(row, ['plateReview'], { status, reject: '', sourceChecked: ev.sourceChecked === true }, actor, day ? `终审通过，排进 ${dayText(day)}` : '终审通过，进图库')
        return { status, mmdd: day }
      }
      if (ev.pass === true) await move(row, ['plateReview'], { status: 'mount', reject: '' }, actor, '终审通过')
      else {
        const why = reasonOf(ev.reason)
        await move(row, ['plateReview'], { status: 'paint', reject: why }, actor, `退回手绘：${why}`)
      }
      return {}
    },

    /** 关联商品：可不关联；关联的要真有这件，且没被别的手绘占用 */
    async linkProduct(actor, ev) {
      const row = await get(ev.no)
      const productId = text(ev.productId, 64)
      if (productId) {
        let p = null
        try {
          const res = await db.collection('products').doc(productId).get()
          p = Array.isArray(res.data) ? res.data[0] : res.data
        } catch (e) { p = null }
        if (!p) throw new PlateError('没有找到这件商品')
        const used = await db.collection(COL).where({ productId, _id: _.neq(row._id) }).limit(1).get()
        if (used.data && used.data.length) throw new PlateError(`这件商品已经关联了 ${used.data[0]._id}`)
      }
      await move(row, APPROVED, { productId }, actor, productId ? '关联商品' : '取消关联商品')
      return {}
    },

    async publish(actor, ev) {
      const row = await get(ev.no)
      const patch = { status: 'live' }
      let day = row.mmdd
      if (row.status === 'library') {
        // 图库里的由超管定哪一天（名字没对上、其实是同一种的，在这里补）；日签上写的是日历里的名字
        const sp = speciesOf(ev.mmdd || row.mmdd)
        if (!sp) throw new PlateError('请选排在日历的哪一天')
        if (sp.guarded && !row.sourceChecked && ev.sourceChecked !== true) throw new PlateError('这种提示受保护，请先核对标本来源', 'GUARDED')
        day = sp.mmdd
        Object.assign(patch, { mmdd: sp.mmdd, nameZh: sp.nameZh, nameLatin: sp.nameLatin, guarded: sp.guarded, sourceChecked: row.sourceChecked === true || ev.sourceChecked === true })
      }
      const used = await liveOn(day)
      if (used && used !== row._id) throw new PlateError(`${dayText(day)}已经用了 ${used}，先把它下线`)
      await move(row, ['finished', 'library'], patch, actor, `排进 ${dayText(day)}`)
      return { mmdd: day }
    },

    async unpublish(actor, ev) {
      const row = await get(ev.no)
      await move(row, ['live'], { status: row.origin === 'self' ? 'library' : 'finished' }, actor, '从日历下线')
      return {}
    },

    async discard(actor, ev) {
      const row = await get(ev.no)
      const why = reasonOf(ev.reason)
      await move(row, ['sketch', 'sketchReview', 'paint', 'plateReview', 'mount', 'finished', 'library'], { status: 'void', reject: why }, actor, `作废：${why}`)
      return {}
    },

    async list(where, limit) {
      const res = await db.collection(COL).where(where).orderBy('updatedAt', 'desc').limit(limit || 100).get()
      return res.data || []
    },

    /** 手绘图库（员工看）：分页；kind = live 已上日历 / free 还没上 / stock 只看「已入图库」，不传 = 全部 */
    async library(ev) {
      const w = { status: _.in(ev.kind === 'live' ? ['live'] : ev.kind === 'stock' ? ['library'] : ev.kind === 'free' ? APPROVED.filter((s) => s !== 'live') : APPROVED) }
      const kw = text(ev.keyword, 20)
      if (kw) w.nameZh = db.RegExp({ regexp: kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), options: 'i' })
      const skip = Math.max(0, Math.min(5000, Math.floor(Number(ev.skip) || 0)))
      const res = await db.collection(COL).where(w).orderBy('updatedAt', 'desc').skip(skip).limit(PAGE + 1).get()
      const rows = res.data || []
      return { rows: rows.slice(0, PAGE), more: rows.length > PAGE }
    },

    /** 哪些天已经有手绘上线：{ mmdd: 编号 } */
    async takenDays() {
      const res = await db.collection(COL).where({ status: 'live' }).limit(400).get()
      const out = {}
      ;(res.data || []).forEach((r) => { out[r.mmdd] = r._id })
      return out
    },

    /** 某一天已经有哪些手绘（派单前看一眼，免得重复派） */
    async onDay(mmdd) {
      const res = await db.collection(COL).where({ mmdd: String(mmdd || ''), status: _.neq('void') }).limit(10).get()
      return (res.data || []).map((r) => ({ no: r._id, artist: r.artistName, statusText: STATUS[r.status] || '' }))
    },

    /** 顾客端：全年哪天有手绘；到当天才给图 */
    async calendar() {
      const today = todayCst(clock())
      const res = await db.collection(COL).where({ status: 'live' }).limit(400).get()
      const rows = res.data || []
      const open = rows.filter((r) => r.plate && dateOf(r.mmdd) <= today)
      const ids = open.map((r) => r.productId).filter(Boolean)
      const stock = {}
      for (let i = 0; i < ids.length; i += 50) {
        try {
          const ps = await db.collection('products').where({ _id: _.in(ids.slice(i, i + 50)) }).limit(50).get()
          ;(ps.data || []).forEach((p) => {
            if (Number(p.stock) > 0) stock[p._id] = p.isOffShelf === true ? '' : 'sale'
            else stock[p._id] = 'gone'
          })
        } catch (e) { /* 查不到就不写在售与否 */ }
      }
      return {
        days: rows.map((r) => r.mmdd).sort(),
        plates: open.map((r) => ({
          no: r._id, mmdd: r.mmdd, artist: r.artistName, framerId: r.framerId, plate: r.plate.fileID,
          work: r.work ? r.work.fileID : '', memo: r.memo || '', medium: r.medium || '', sizeText: r.sizeText || '',
          state: stock[r.productId] || '', productId: stock[r.productId] === 'sale' ? r.productId : ''
        }))
      }
    }
  }
}

module.exports = { createPlates, PlateError, STATUS, COL, APPROVED, speciesOf, matchSpecies, suggestSpecies, ownFile, imageSize, todayCst, dateOf }
