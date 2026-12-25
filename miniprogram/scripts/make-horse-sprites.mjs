#!/usr/bin/env node
/**
 * 生成「马上有」动画精灵图（可复现，不手搓二进制）。画源：scripts/horse/rig.mjs
 *
 *   run  奔跑 12 帧（4×3）   idle 静立 25 帧（5×5）   nod 点头 20 帧（5×4）
 *
 * 为什么是精灵图：小程序 wxml 不支持内联 svg；远程 lottie 要多背一个库、首帧还要等网络。
 * 本地精灵图 + transform steps() 只动合成层，加载态本来就该在没网时也能动。
 * 网格排布（不是一长条）：单边 ≤ 1200px，避开部分安卓 4096 纹理上限。
 *
 * 颜色：黑身体 + 暖宣纸描边与白线；腮红一点朱砂。自编码 4-bit 索引 PNG（≤16 色），体积最小。
 * 依赖：rsvg-convert、ImageMagick convert（只在出图机器上需要，运行时与 CI 都不需要）。
 *
 * 用法：node miniprogram/scripts/make-horse-sprites.mjs
 */
import { spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, rmSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { deflateSync, crc32 as zcrc } from 'node:zlib'
import { horse, gallop, idle, nod, VB, SHEETS, CELL } from './horse/rig.mjs'

const OUT = resolve(dirname(fileURLToPath(import.meta.url)), '../components/HorseMotion/assets')
/** 深底稿：身体仍是黑的（它是黑马），外面一圈暖宣纸描边把它从夜墨页面里托出来；白线、腮红同手册第 07 页 */
const CREAM = [244, 238, 223]
const INK = [14, 12, 10]
const RED = [190, 74, 56] // 朱砂在暗底上提亮一档，否则腮红看不见
const OUTLINE = 8 // 描边宽（300 单位网格，外侧露出一半）
const FN = { run: gallop, idle, nod }

const table = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0 })
const crc = (b) => (zcrc ? zcrc(b) : (() => { let c = 0xffffffff; for (const x of b) c = table[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0 })())
const chunk = (type, data) => { const t = Buffer.concat([Buffer.from(type), data]); const l = Buffer.alloc(4); l.writeUInt32BE(data.length); const e = Buffer.alloc(4); e.writeUInt32BE(crc(t)); return Buffer.concat([l, t, e]) }

function encode(rgb, w, h) {
  // 索引：0 透明 · 1–5 描边外缘（5 档透明度）· 6–12 墨 → 宣纸（不透明，7 档）· 13–15 墨 → 朱砂（3 档）
  const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t))
  const pal = [[0, 0, 0], ...Array(5).fill(CREAM), ...Array.from({ length: 7 }, (_, i) => mix(INK, CREAM, i / 6)), ...[1 / 3, 2 / 3, 1].map((t) => mix(INK, RED, t))].flat()
  const alpha = [0, 51, 102, 153, 204, 238, ...Array(10).fill(255)]
  const row = Math.ceil(w / 2)
  const raw = Buffer.alloc((row + 1) * h)
  for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) {
    const i = (y * w + x) * 3
    const [c, k, r] = [rgb[i], rgb[i + 1], rgb[i + 2]] // 出图时宣纸 = 红通道、墨 = 绿通道、朱砂 = 蓝通道
    const all = c + k + r
    let v
    if (all < 24) v = 0
    else if (all < 232 && k < 24 && r < 24) v = Math.min(5, Math.max(1, Math.round((all / 255) * 5)))
    else if (r > c && r > 42) v = 12 + Math.max(1, Math.round((r / all) * 3))
    else v = 6 + Math.round((c / (c + k || 1)) * 6)
    raw[y * (row + 1) + 1 + (x >> 1)] |= x & 1 ? v : v << 4
  }
  const head = Buffer.alloc(13)
  head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 4; head[9] = 3
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('PLTE', Buffer.from(pal)), chunk('tRNS', Buffer.from(alpha)), chunk('IDAT', deflateSync(raw, { level: 9, memLevel: 9 })), chunk('IEND', Buffer.alloc(0))])
}

/** 描边 = 剪影整体加粗一圈垫在下面，再把马画上去 */
function frame(pose) {
  const back = horse(pose, { ink: '#f00', line: '#f00', red: '#f00' }, false).svg.replace(/ stroke="[^"]*"| stroke-width="[^"]*"| stroke-linejoin="[^"]*"/g, '').replace(/<path /g, `<path stroke="#f00" stroke-width="${OUTLINE}" stroke-linejoin="round" `)
  return back + horse(pose, { ink: '#0f0', line: '#f00', red: '#00f' }).svg
}

const tmp = mkdtempSync(join(tmpdir(), 'horse-'))
mkdirSync(OUT, { recursive: true })
for (const [name, { cols, rows }] of Object.entries(SHEETS)) {
  const n = cols * rows
  const [w, h] = [CELL[0] * cols, CELL[1] * rows]
  let o = ''
  for (let i = 0; i < n; i += 1) o += `<svg x="${(i % cols) * CELL[0]}" y="${Math.floor(i / cols) * CELL[1]}" width="${CELL[0]}" height="${CELL[1]}" viewBox="${name === 'run' ? 4 : 0} 0 ${VB.join(' ')}">${frame(FN[name](i / n))}</svg>`
  const f = join(tmp, name + '.svg')
  writeFileSync(f, `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}"/>${o}</svg>`)
  const a = spawnSync('rsvg-convert', [f, '-o', f + '.png'])
  if (a.status !== 0) throw new Error('rsvg-convert 失败：' + a.stderr)
  const b = spawnSync('convert', [f + '.png', '-depth', '8', 'rgb:-'], { maxBuffer: 1 << 28 })
  if (b.status !== 0 || b.stdout.length !== w * h * 3) throw new Error('convert 失败：' + b.stderr)
  const png = encode(b.stdout, w, h)
  writeFileSync(join(OUT, name + '.png'), png)
  console.log(`${name}.png  ${w}×${h}  ${n} 帧  ${png.length} B`)
}
rmSync(tmp, { recursive: true, force: true })
