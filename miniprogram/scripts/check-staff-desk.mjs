/**
 * 员工工作台口径守卫（2026-12-27 员工后台升级）
 *
 * 守四件会静默出错的事：
 *   ① 待办数字的口径：店员「今日预约」只数今天、标本师待办不催已结束的工单，读不到不算 0（直接跑真模块）；
 *   ② 云端读库失败时回的是 success + fallback + 空列表，页面必须当成「没读到」，不能显示「没有记录」。
 *   ③ 失败提示函数要从真正导出它的模块取：2026-12-27 查出考勤 / 请假 / 报销 / 清单 / 审批 / 工资条共 8 页
 *      从 storePoints 取 formatCloudFnError（那里没有），一失败就抛错、员工看不到任何提示。
 *   ④ 看板营收环比 = 本月截至昨天 对 上月同期（Hayden 2026-12-27 定），不对比上月整月。
 *
 *   node miniprogram/scripts/check-staff-desk.mjs [--selftest]
 */
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const MP = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const STAFF = 'subpackages/extra/staff'
const FILES = {
  queue: `${STAFF}/utils/bookingQueue.js`,
  todos: 'subpackages/b2bdesk/utils/artisanTodos.js',
  hub: `${STAFF}/index.js`,
  review: `${STAFF}/utils/reviewPage.js`,
  leave: `${STAFF}/leave/index.js`,
  reimburse: `${STAFF}/reimbursements/index.js`,
  attendance: `${STAFF}/attendance/index.js`,
  reimburseWxml: `${STAFF}/reimbursements/index.wxml`,
  todoPage: `${STAFF}/store-todos/index.js`,
  compare: 'subpackages/manager/manager/monthCompare.js',
  payslip: 'subpackages/manager/payslip/index.js',
  payslipAdmin: 'subpackages/manager/payslip/admin/index.js',
  extraScan: 'subpackages/extra/utils/memberScan.js',
  managerScan: 'subpackages/manager/utils/memberScan.js'
}
const disk = Object.fromEntries(Object.entries(FILES).map(([k, rel]) => [k, readFileSync(join(MP, rel), 'utf8')]))

function load(code) {
  const mod = { exports: {} }
  new Function('module', 'exports', 'require', code)(mod, mod.exports, () => ({ pagedGet: async () => [] }))
  return mod.exports
}

function check(src) {
  const bad = []
  const ok = (cond, msg) => { if (!cond) bad.push(msg) }

  const { arrange } = load(src.queue)
  const now = new Date(2026, 11, 27, 10, 0)
  const q = arrange([
    { _id: 'future', date: '2027-01-03', time: '10:00', storeId: 'a' },
    { _id: 'past', date: '2026-12-25', time: '10:00', storeId: 'a' },
    { _id: 'late', date: '2026-12-27', time: '15:00', storeId: 'a' },
    { _id: 'early', date: '2026-12-27', time: '11:00' },
    { _id: 'other', date: '2026-12-27', time: '11:00', storeId: 'b' }
  ], 'a', now)
  ok(q.todayCount === 2, `今日预约应只数本店今天的 2 位，实为 ${q.todayCount}`)
  ok(q.list.map((r) => r._id).join() === 'early,late,future,past', `预约排序应为今天、以后、已过：${q.list.map((r) => r._id).join()}`)

  const { petNeedsAccept, buildTodoView } = load(src.todos)
  ok(petNeedsAccept({ status: 'pending' }) && !petNeedsAccept({ status: 'cancelled' }), '已结束的伴宠工单仍算「待接单」')
  const failed = buildTodoView({ jobPendingMake: 0 }, { jobs: 'fail', pet: 'ok' })
  ok(failed.failed === 1 && !failed.clear, '标本师待办读取失败时显示成「没有待办」')

  const { samePeriod, compareLabel, sumBefore } = load(src.compare)
  const p = samePeriod(new Date(2026, 11, 27, 9, 0))
  ok(p.end === '2026-12-26' && p.prevYm === '2026-11' && p.prevEnd === '2026-11-26', `环比区间应为截至昨天对上月同一天：${JSON.stringify(p)}`)
  ok(samePeriod(new Date(2027, 2, 31)).prevEnd === '2027-02-28' && samePeriod(new Date(2027, 0, 9)).prevEnd === '2026-12-08', '环比区间在月末或跨年时算错')
  ok(samePeriod(new Date(2026, 11, 1)) === null, '1 号没有完整的一天，不应出环比')
  ok(compareLabel(90, 100).momLabel === '-10%' && compareLabel(null, 100).momLabel === '—' && compareLabel(5, null).momLabel === '—', '环比取数缺一边时仍算出了百分比')
  ok(sumBefore([{ createTime: 1, a: 3 }, { createTime: 10, a: 5 }], 10, (o) => o.a) === 3, '环比把今天的订单也算进去了')

  for (const k of ['hub', 'review', 'leave', 'reimburse', 'attendance']) {
    ok(/\.fallback/.test(src[k]), `${FILES[k]} 没有识别云端 fallback：读库失败会显示成「没有记录」`)
  }
  ok(!/counts\.\w+ = 0/.test(src.hub), `${FILES.hub} 读取失败又记成 0`)
  ok(/reviewNote/.test(src.review), '驳回没有把理由带给云端')
  ok(!/<shan-img[^>]*bindtap="removeImage"/.test(src.reimburseWxml), '报销凭证点一下图就删除')
  ok(/settleUnsaved\(\)\)\) return[\s\S]*settleUnsaved\(\)\)\) return/.test(src.todoPage), '早晚清单换班次 / 换店会丢掉没保存的勾选')
  for (const k of ['review', 'leave', 'reimburse', 'attendance', 'todoPage', 'payslip', 'payslipAdmin']) {
    ok(/\{ formatCloudFnError \} = require\('[./]+utils\/memberScan'\)/.test(src[k]), `${FILES[k]} 的失败提示函数取错了模块：一失败就抛错`)
  }
  for (const k of ['extraScan', 'managerScan']) {
    ok(/module\.exports = \{[\s\S]*\bformatCloudFnError\b/.test(src[k]), `${FILES[k]} 不再导出 formatCloudFnError`)
  }
  return bad
}

const INJECT = [
  ['环比退回对上月整月', 'compare', (t) => t.replace('Math.min(days, new Date(y, m, 0).getDate())', 'new Date(y, m, 0).getDate()'), /环比区间应为/],
  ['环比算进今天', 'compare', (t) => t.replace('t < beforeMs', 't <= beforeMs'), /今天的订单/],
  ['失败提示函数取错模块', 'leave', (t) => t.replace('utils/memberScan', 'utils/storePoints'), /取错了模块/],
  ['今日预约把以后的也数进去', 'queue', (t) => t.replace("todayCount: list.filter((r) => String(r.date || '') === today).length", 'todayCount: list.length'), /只数本店今天/],
  ['已结束工单继续催接单', 'todos', (t) => t.replace('!row.acceptedAt && !petClosed(row)', '!row.acceptedAt'), /已结束的伴宠工单/],
  ['标本师失败当成清空', 'todos', (t) => t.replace('clear: !items.length && !failed && !waiting', 'clear: !items.length'), /显示成「没有待办」/],
  ['审批列表忽略 fallback', 'review', (t) => t.replace('!result.success || result.fallback', '!result.success'), /没有识别云端 fallback/],
  ['驳回不带理由', 'review', (t) => t.replaceAll('reviewNote', 'x'), /驳回没有把理由/],
  ['凭证点图即删', 'reimburseWxml', (t) => t.replace('bindtap="previewImage"', 'bindtap="removeImage"'), /点一下图就删除/],
  ['清单换班次不问', 'todoPage', (t) => t.replace('shift === this.data.shift || !(await this.settleUnsaved())', 'shift === this.data.shift'), /丢掉没保存的勾选/]
]

if (process.argv.includes('--selftest')) {
  let missed = 0
  for (const [name, key, fn, want] of INJECT) {
    const next = fn(disk[key])
    const hit = next !== disk[key] && check({ ...disk, [key]: next }).some((m) => want.test(m))
    if (!hit) { missed += 1; console.error(`✗ 没检出：${name}`) }
  }
  if (missed) process.exit(1)
  console.log(`✓ check:staff-desk 自检：${INJECT.length} 处注入全部检出`)
} else {
  const bad = check(disk)
  if (bad.length) {
    console.error(`✗ check:staff-desk ${bad.length} 处不符合：\n${bad.map((b) => '  - ' + b).join('\n')}`)
    process.exit(1)
  }
  console.log('✓ check:staff-desk 员工工作台待办口径与失败提示均在')
}
