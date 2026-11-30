#!/usr/bin/env node
/**
 * test:identify-quota —— AI 鉴定每人每日上限（2026-11-30 全局扫描审计 C）
 *
 * 断言：
 *   Q1 只数当天（北京时间）status ∈ {success, failed} 的鉴定日志：同图复用（reused）不计
 *   Q2 用到上限即拒，返回 code DAILY_LIMIT + 大白话文案（含「同一张照片重复识别不计次数」）
 *   Q3 计数查询出错 → 放行（失败放行，不因统计故障拦顾客）
 *   Q4 上限读 IDENTIFY_DAILY_LIMIT，5–200 之外回落默认 20
 *   Q5 无 openid 不拦
 *   Q6 index.js：限额在「同图复用」之后、取临时链接 / 调模型之前，且 mock 不计
 *
 * 用法：node miniprogram/scripts/test-identify-quota.mjs [--selftest]
 * 自检：对模块源码 / index.js 做内存注入（不写盘），每条注入都必须被检出。
 */
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const FN_DIR = join(ROOT, 'cloudfunctions/identifySpecimen')
const QUOTA_SRC = readFileSync(join(FN_DIR, 'identifyQuota.js'), 'utf8')
const INDEX_SRC = readFileSync(join(FN_DIR, 'index.js'), 'utf8')

function loadModule(src) {
  const module = { exports: {} }
  vm.runInNewContext(src, { module, exports: module.exports, require: () => ({}), console: { warn() {} }, process: { env: {} } })
  return module.exports
}

/** 内存假库：logs 为全部日志；where 只支持本模块用到的条件 */
function fakeDb(logs, { fail = false } = {}) {
  const _ = { in: (arr) => ({ $in: arr }) }
  const db = {
    collection: () => ({
      where: (q) => ({
        count: async () => {
          if (fail) throw new Error('db down')
          const total = logs.filter((l) => Object.entries(q).every(([k, v]) =>
            v && v.$in ? v.$in.includes(l[k]) : l[k] === v)).length
          return { total }
        }
      })
    })
  }
  return { db, _ }
}

async function check(quotaSrc, indexSrc) {
  const errors = []
  let m
  try { m = loadModule(quotaSrc) } catch (e) { return [`模块无法加载：${e.message}`] }
  const now = Date.parse('2026-11-30T16:30:00Z') // UTC 仍是 11-30，北京时间已是 12-01 00:30
  const day = m.beijingDay(now)
  if (day !== '2026-12-01') errors.push(`北京时间换日错误：${day}（应为 2026-12-01）`)
  const mk = (n, status, d = '2026-12-01', openid = 'u1') => Array.from({ length: n }, () => ({ openid, day: d, status }))

  // Q1 + Q2
  const logs = [...mk(19, 'success'), ...mk(30, 'reused'), ...mk(5, 'success', '2026-11-30'), ...mk(9, 'success', '2026-12-01', 'u2')]
  let { db, _ } = fakeDb(logs)
  const r1 = await m.checkIdentifyQuota(db, _, 'u1', now, '')
  if (!(r1.ok && r1.used === 19 && r1.cap === 20)) errors.push(`Q1 计数口径错误：${JSON.stringify(r1)}（应只数当天本人 success/failed = 19）`)
  ;({ db, _ } = fakeDb([...logs, ...mk(1, 'failed')]))
  const r2 = await m.checkIdentifyQuota(db, _, 'u1', now, '')
  if (r2.ok) errors.push('Q2 用满 20 次仍放行（failed 也消耗模型，应计入）')
  const ex = m.quotaExceededResult(20)
  if (!(ex.success === false && ex.code === 'DAILY_LIMIT' && /同一张照片重复识别不计次数/.test(ex.msg))) errors.push('Q2 超限出参不合约定')
  // Q3
  ;({ db, _ } = fakeDb(logs, { fail: true }))
  const r3 = await m.checkIdentifyQuota(db, _, 'u1', now, '')
  if (!r3.ok) errors.push('Q3 计数失败时拦截了顾客（应放行）')
  // Q4
  if (m.identifyDailyLimit('50') !== 50 || m.identifyDailyLimit('3') !== 20 || m.identifyDailyLimit('999') !== 20 || m.identifyDailyLimit('') !== 20) errors.push('Q4 上限解析错误')
  // Q5
  const r5 = await m.checkIdentifyQuota(db, _, '', now, '')
  if (!r5.ok) errors.push('Q5 无 openid 被拦')
  // Q6
  const iCache = indexSrc.indexOf("console.warn('identification_cache 查询失败")
  const iQuota = indexSrc.indexOf('checkIdentifyQuota(db, _, wxContext.OPENID)')
  const iTemp = indexSrc.indexOf('cloud.getTempFileURL({ fileList: [image_file_id] })', iCache)
  if (iQuota < 0) errors.push('Q6 index.js 未调用 checkIdentifyQuota')
  else {
    if (!(iCache > 0 && iQuota > iCache && iTemp > iQuota)) errors.push('Q6 限额位置错误：须在同图复用之后、取临时链接之前')
    const before = indexSrc.slice(Math.max(0, iQuota - 160), iQuota)
    if (!/if \(!forceMock\) \{\s*const quota = await $/.test(before)) errors.push('Q6 mock 也被计入限额（须包在 if (!forceMock) 内）')
    if (!/if \(!quota\.ok\) return quotaExceededResult\(quota\.cap\)/.test(indexSrc)) errors.push('Q6 超限未直接返回 quotaExceededResult')
  }
  return errors
}

const main = async () => {
  if (process.argv.includes('--selftest')) {
    const base = await check(QUOTA_SRC, INDEX_SRC)
    if (base.length) { console.error('✗ 自检前提失败：当前源码不通过\n  - ' + base.join('\n  - ')); process.exit(1) }
    const cases = [
      ['复用也计数', QUOTA_SRC.replace("_.in(['success', 'failed'])", "_.in(['success', 'failed', 'reused'])"), INDEX_SRC],
      ['只数 success 不数 failed', QUOTA_SRC.replace("_.in(['success', 'failed'])", "_.in(['success'])"), INDEX_SRC],
      ['计数失败改为拦截', QUOTA_SRC.replace("console.warn('[identifyQuota] 计数失败，放行', e && e.message)\n    return { ok: true, used: 0, cap }", "return { ok: false, used: 0, cap }"), INDEX_SRC],
      ['用 UTC 日期分天', QUOTA_SRC.replace('new Date(ts + 8 * 3600 * 1000)', 'new Date(ts)'), INDEX_SRC],
      ['上限放宽到 1000', QUOTA_SRC.replace('n <= 200', 'n <= 1000').replace('DEFAULT_DAILY_LIMIT = 20', 'DEFAULT_DAILY_LIMIT = 1000'), INDEX_SRC],
      ['index.js 漏调用', QUOTA_SRC, INDEX_SRC.replace('const quota = await checkIdentifyQuota(db, _, wxContext.OPENID)', 'const quota = { ok: true }')],
      ['mock 也计数', QUOTA_SRC, INDEX_SRC.replace(/if \(!forceMock\) \{\s*const quota = await checkIdentifyQuota/, '{\n      const quota = await checkIdentifyQuota')],
      ['超限不返回', QUOTA_SRC, INDEX_SRC.replace('if (!quota.ok) return quotaExceededResult(quota.cap)', 'if (!quota.ok) console.log(quota)')],
    ]
    let ok = true
    for (const [name, q, i] of cases) {
      const changed = q !== QUOTA_SRC || i !== INDEX_SRC
      const caught = changed && (await check(q, i)).length > 0
      console.log(`${caught ? '✓' : '✗'} 注入「${name}」${caught ? '被检出' : changed ? '未检出' : '未命中源码'}`)
      if (!caught) ok = false
    }
    if (!ok) process.exit(1)
    console.log(`✓ test:identify-quota 自检通过（${cases.length} 条内存注入全部检出，未写盘）`)
    return
  }
  const errors = await check(QUOTA_SRC, INDEX_SRC)
  if (errors.length) { console.error('✗ test:identify-quota\n  - ' + errors.join('\n  - ')); process.exit(1) }
  console.log('✓ test:identify-quota：只数当天本人真实调用、用满即拒、统计故障放行、上限 5–200（默认 20）、限额位于同图复用之后且 mock 不计')
}
main()
