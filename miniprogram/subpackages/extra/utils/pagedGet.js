/**
 * 小程序端直读数据库的分页取数（2026-12-26）。
 * 客户端单次 get() 最多回 20 条，limit 写再大也只有 20 —— 收藏超过 20 件时后面的就看不到了。
 *
 * 副本：feature/utils 与 extra/utils 各一份（主包用不到，跨分包不能互相 require），须逐字一致（check:list-reliability L4）。
 *
 * @param {() => object} buildQuery 每页都要重新建一次查询（where / orderBy 写在里面，不带 skip / limit）
 * @param {number} max 最多取多少条
 * @returns {Promise<object[]>} 任一页失败即整体抛错，不返回残缺的列表
 */
const PAGE = 20

async function pagedGet(buildQuery, max = 100) {
  const out = []
  while (out.length < max) {
    const size = Math.min(PAGE, max - out.length)
    const res = await buildQuery().skip(out.length).limit(size).get()
    const rows = (res && res.data) || []
    out.push(...rows)
    if (rows.length < size) break
  }
  return out
}

module.exports = { pagedGet }
