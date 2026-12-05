#!/usr/bin/env node
/**
 * 工作通知音频 → 云存储 work-notice/（2026-12-05 小程序审计第二轮）
 *
 * 为什么：17 个提示音（约 340 KB）原先随 manager 分包上传，manager 只剩 74.7 KiB 余量。
 * 现在源文件仍留在仓库（TTS 产物 + manifest，`check:work-notice` 以它为准），
 * 但被 project.config.json 的 packOptions.ignore 排除；播放改走
 * `workNoticeCatalog.AUDIO_CLOUD_DIR`（cloud://…/work-notice/<file>）。
 *
 * **必须在上传新版小程序之前跑一次**（以及每次 `npm run tts:work-notice` 重录之后），
 * 否则工作台的提示音会播不出来（引擎会退化为轻震动，不报错）。
 *
 * 用法：
 *   node miniprogram/scripts/upload-work-notice-audio.cjs            # 上传 + 校验
 *   node miniprogram/scripts/upload-work-notice-audio.cjs --check    # 只校验云端是否齐全，不上传
 * 凭证：读 admin/.env 与 admin/.env.local 的 TCB_SECRET_ID / TCB_SECRET_KEY（与 check:cloud-files 相同）。
 * SDK：@cloudbase/node-sdk（仓库根 / admin / CLOUDBASE_SDK_DIR）。
 * 退出码：有文件缺失或上传失败为 1；缺凭证 / 缺 SDK 为 2。
 */
const fs = require('fs')
const path = require('path')

const ROOT = path.join(__dirname, '..', '..')
const MP = path.join(ROOT, 'miniprogram')
const ENV_ID = 'cloud1-8gnkty5bfff9f0bf'
const AUDIO_DIR = path.join(MP, 'subpackages', 'manager', 'assets', 'audio', 'work-notice')
const CATALOG_FILE = path.join(MP, 'subpackages', 'manager', 'utils', 'workNoticeCatalog.js')

function readEnv(file) {
  const out = {}
  try {
    for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)
      if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, '')
    }
  } catch (e) { /* 文件不存在则忽略 */ }
  return out
}

/** 小程序 .js 是 CJS，但仓库根 package.json 为 "type":"module"，不能直接 require —— 用 vm 包一层 */
function loadMiniProgramCjs(file) {
  const vm = require('vm')
  const mod = { exports: {} }
  const fn = vm.runInThisContext(`(function (module, exports, require) {\n${fs.readFileSync(file, 'utf8')}\n})`, { filename: file })
  fn(mod, mod.exports, require)
  return mod.exports
}

function loadSdk() {
  const candidates = [
    process.env.CLOUDBASE_SDK_DIR && path.join(process.env.CLOUDBASE_SDK_DIR, '@cloudbase/node-sdk'),
    path.join(ROOT, 'node_modules/@cloudbase/node-sdk'),
    path.join(ROOT, 'admin/node_modules/@cloudbase/node-sdk'),
  ].filter(Boolean)
  for (const c of candidates) {
    try { return require(c) } catch (e) { /* 试下一个 */ }
  }
  return null
}

async function main() {
  const checkOnly = process.argv.includes('--check')
  // 清单 = 真源：只上传清单登记的文件，云端路径与 audioPath 同一份拼法
  const catalog = loadMiniProgramCjs(CATALOG_FILE)
  const cloudDir = String(catalog.AUDIO_CLOUD_DIR || '')
  const m = cloudDir.match(/^cloud:\/\/[^/]+\/(.+)$/)
  if (!m) {
    console.error(`✗ AUDIO_CLOUD_DIR 不是 cloud:// fileID 前缀：${cloudDir}`)
    process.exit(1)
  }
  const cloudPrefix = m[1]
  const entries = catalog.listAudioEntries()
  const missingLocal = entries.filter((t) => !fs.existsSync(path.join(AUDIO_DIR, t.file)))
  if (missingLocal.length) {
    console.error(`✗ 本地缺音频（先跑 npm run tts:work-notice）：${missingLocal.map((t) => t.file).join(', ')}`)
    process.exit(1)
  }

  const env = { ...readEnv(path.join(ROOT, 'admin/.env')), ...readEnv(path.join(ROOT, 'admin/.env.local')) }
  if (!env.TCB_SECRET_ID || !env.TCB_SECRET_KEY) {
    console.error('缺少 TCB_SECRET_ID / TCB_SECRET_KEY（应在 admin/.env 或 admin/.env.local）')
    process.exit(2)
  }
  const tcb = loadSdk()
  if (!tcb) {
    console.error('找不到 @cloudbase/node-sdk：在仓库根 npm i -D @cloudbase/node-sdk，或设 CLOUDBASE_SDK_DIR')
    process.exit(2)
  }
  const app = tcb.init({ env: ENV_ID, secretId: env.TCB_SECRET_ID, secretKey: env.TCB_SECRET_KEY })

  let failed = 0
  if (!checkOnly) {
    for (const t of entries) {
      const cloudPath = `${cloudPrefix}/${t.file}`
      try {
        const res = await app.uploadFile({ cloudPath, fileContent: fs.createReadStream(path.join(AUDIO_DIR, t.file)) })
        const expect = `${cloudDir}/${t.file}`
        if (res.fileID !== expect) {
          failed += 1
          console.error(`  ✗ ${t.file} 上传后 fileID 与 audioPath 不一致：${res.fileID} ≠ ${expect}`)
        } else {
          console.log(`  ↑ ${t.file}`)
        }
      } catch (e) {
        failed += 1
        console.error(`  ✗ ${t.file} 上传失败：${(e && e.message) || e}`)
      }
    }
  }

  // 校验：每个 audioPath 都能取到临时链接（= 云端真的有这个文件）
  const fileList = entries.map((t) => catalog.audioPath(t.type))
  const res = await app.getTempFileURL({ fileList })
  for (const item of res.fileList || []) {
    if (item.code !== 'SUCCESS' || !item.tempFileURL) {
      failed += 1
      console.error(`  ✗ 云端缺文件：${item.fileID}（${item.code}）`)
    }
  }
  if (failed) {
    console.error(`✗ 工作通知音频云端不齐：${failed} 处问题`)
    process.exit(1)
  }
  console.log(`✓ 工作通知音频云端齐全：${entries.length} 个（${cloudDir}/）`)
}

main().catch((e) => {
  console.error(`✗ ${(e && e.message) || e}`)
  process.exit(1)
})
