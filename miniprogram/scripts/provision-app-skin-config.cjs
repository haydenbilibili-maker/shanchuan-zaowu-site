#!/usr/bin/env node
/**
 * 建「节日皮肤」配置集合 `app_skin_config`（2026-12-07 多皮肤模式）。
 *
 * 为什么要有：皮肤开关/档期存在该集合的 `main` 文档，但集合本身是**环境初始化步骤**，
 * 不在代码里（规则文件、结构文档、cloud.js 登记都在仓库，静态守卫看不出来"线上还没建"）。
 * 未建时超管保存会提示「请先在云开发控制台创建集合 app_skin_config」——真机上就是这么出现的。
 *
 * 幂等：`createCollectionIfNotExists`；集合建好后请再跑一次
 *   `cd admin && node scripts/apply-database-rules.mjs --only app_skin_config`
 * 把读写全拒的规则应用上去（本脚本只建集合，不改 ACL）。
 *
 * 凭据：`admin/.env` 的 `TCB_SECRET_ID` / `TCB_SECRET_KEY`（不打印）。
 */
const fs = require('node:fs')
const path = require('node:path')

const ENV_ID = process.env.TCB_ENV_ID || 'cloud1-8gnkty5bfff9f0bf'
const COLLECTION = 'app_skin_config'

function readEnv () {
  const file = path.resolve(__dirname, '../../admin/.env')
  if (!fs.existsSync(file)) throw new Error('缺少 admin/.env（需要 TCB_SECRET_ID / TCB_SECRET_KEY）')
  const out = {}
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    const m = line.match(/^([A-Z_0-9]+)=(.*)$/)
    if (m) out[m[1]] = m[2].trim().replace(/^["']|["']$/g, '')
  }
  return out
}

async function main () {
  const env = readEnv()
  if (!env.TCB_SECRET_ID || !env.TCB_SECRET_KEY) throw new Error('admin/.env 缺少 TCB_SECRET_*')
  const tcb = require('@cloudbase/manager-node')
  const Ctor = tcb.CloudBase || tcb.default || tcb
  const app = new Ctor({ secretId: env.TCB_SECRET_ID, secretKey: env.TCB_SECRET_KEY, envId: ENV_ID })
  const created = await app.database.createCollectionIfNotExists(COLLECTION)
  console.log(created.IsCreated ? `✓ 已创建集合 ${COLLECTION}` : `· 集合已存在 ${COLLECTION}`)
  console.log(`完成：env=${ENV_ID} collection=${COLLECTION}`)
  console.log('下一步：cd admin && node scripts/apply-database-rules.mjs --only ' + COLLECTION)
}

main().catch((e) => {
  console.error('✗ 失败：', e && e.message)
  process.exit(1)
})
