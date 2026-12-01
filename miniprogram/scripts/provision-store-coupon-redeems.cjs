#!/usr/bin/env node
/**
 * 建 `store_coupon_redeems`（门店券核销流水）集合 + 幂等唯一索引 dedupeKey_1。
 *
 * 为什么要有：2026-12-01 只读预检发现这个集合在云端**根本不存在** ——
 * `verifyStoreCoupon` 写核销流水时会 `COLLECTION_NOT_EXIST`，而规则/结构文件都在仓库里，
 * 静态守卫完全看不出来（规则文件存在 ≠ 集合已建）。建集合是环境初始化步骤，不是业务逻辑。
 *
 * 幂等：`createCollectionIfNotExists`；索引已存在则跳过。
 * 凭据：`admin/.env` 的 `TCB_SECRET_ID` / `TCB_SECRET_KEY`（本脚本不打印密钥）。
 */
const fs = require('node:fs')
const path = require('node:path')

const ENV_ID = process.env.TCB_ENV_ID || 'cloud1-8gnkty5bfff9f0bf'
const COLLECTION = 'store_coupon_redeems'
const INDEX_NAME = 'dedupeKey_1'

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

  const info = await app.database.describeCollection(COLLECTION)
  const has = (info.Indexes || []).some((i) => String(i.Name || '').includes('dedupeKey'))
  if (has) {
    console.log('· 幂等索引已存在，跳过')
  } else {
    await app.database.updateCollection(COLLECTION, {
      CreateIndexes: [{ IndexName: INDEX_NAME, MgoKeySchema: { MgoIndexKeys: [{ Name: 'dedupeKey', Direction: '1' }], MgoIsUnique: true } }]
    })
    console.log(`✓ 已创建唯一索引 ${INDEX_NAME}`)
  }
  console.log(`完成：env=${ENV_ID} collection=${COLLECTION}`)
}

main().catch((e) => {
  console.error('✗ 失败：', e && e.message)
  process.exit(1)
})
