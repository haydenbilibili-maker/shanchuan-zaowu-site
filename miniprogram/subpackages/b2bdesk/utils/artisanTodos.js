/**
 * 标本师工作台「今日待办」口径（纯函数，2026-12-27）。首页与伴宠页共用。
 *
 * 一路数据没读到时保留上次的数、并单独报「没读到」，不拿 0 冒充；
 * 只有全部读到且都为 0，才说「手上没有待办」。
 */

/** 已经结束的伴宠工单：没点过接单也不再催 */
const PET_CLOSED = ['declined', 'cancelled', 'canceled', 'completed', 'closed']
/** 手绘图版里轮到标本师动手的三步（其余是等审核或已收齐） */
const PLATE_MINE = ['sketch', 'paint', 'mount']

function petClosed(row) {
  return !!row && PET_CLOSED.indexOf(String(row.status || '')) !== -1
}

function petNeedsAccept(row) {
  return !!row && !row.acceptedAt && !petClosed(row)
}

function plateNeedsMe(row) {
  return !!row && PLATE_MINE.indexOf(String(row.status || '')) !== -1
}

/** 按「客人在等 → 该动手 → 等确认」排；src = 数据来自哪一路（与页面 refresh 的 key 一致） */
const TODOS = [
  { id: 'pet', label: '伴宠待接单', src: 'pet', field: 'petOrderTodo', tap: 'goPetOrders' },
  { id: 'make', label: '待制作', src: 'jobs', field: 'jobPendingMake', tap: 'goJobs', filter: 'pending_make' },
  { id: 'framing', label: '装裱中', src: 'jobs', field: 'jobInProgress', tap: 'goJobs', filter: 'framing' },
  { id: 'ship', label: '待发货', src: 'jobs', field: 'jobPendingShip', tap: 'goJobs', filter: 'packing' },
  { id: 'plate', label: '手绘待完成', src: 'plates', field: 'plateTodo', tap: 'goPlates' },
  { id: 'deposit', label: '定金待办', src: 'deposits', field: 'depositTodo', tap: 'goDeposit' },
  { id: 'shelf', label: '待确认作品', src: 'works', field: 'workPendingShelf', tap: 'goWorks', filter: 'pending' }
]

/**
 * @param {object} data  页面 data
 * @param {Record<string, 'ok'|'fail'|undefined>} state 各路读取结果；没有值 = 还在读。只传本人有权限的几路
 */
function buildTodoView(data, state) {
  const st = state || {}
  const keys = Object.keys(st)
  const items = TODOS
    .filter((t) => keys.indexOf(t.src) !== -1 && Number(data[t.field]) > 0)
    .map((t) => ({ id: t.id, label: t.label, count: Number(data[t.field]), tap: t.tap, filter: t.filter || '' }))
  const failed = keys.filter((k) => st[k] === 'fail').length
  const waiting = keys.some((k) => !st[k])
  return {
    items,
    total: items.reduce((n, it) => n + it.count, 0),
    failed,
    waiting,
    clear: !items.length && !failed && !waiting
  }
}

module.exports = { PET_CLOSED, TODOS, petClosed, petNeedsAccept, plateNeedsMe, buildTodoView }
