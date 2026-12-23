#!/usr/bin/env node
/**
 * check:share-timeline —— 朋友圈分享（2026-11-30 全局扫描审计 L；2026-12-11 全链路补齐）
 *
 *  T1 公开内容页必须能分享到朋友圈：定义 onShareTimeline，且同时有 onShareAppMessage（微信要求两者都在）
 *  T2 朋友圈打开为单页预览（scene 1154，无登录态、不能跳页）：新开放的页面里，登记的互动入口第一句就拦截
 *  T3 私密页不得开朋友圈：领取口令 / 证书 / 他人鉴定分享 / 个人订单资产等
 *  T4 分享图不传 cloud://（cloud fileID 分享卡渲染不了）
 *
 * 用法：node miniprogram/scripts/check-share-timeline.mjs [--selftest]
 */
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const MP = resolve(dirname(fileURLToPath(import.meta.url)), '..')

const PUBLIC_PAGES = [
  'pages/index/index.js',
  'pages/category/index.js',
  'pages/atelier/index.js',
  'pages/cart/index.js',
  'pages/user/index.js',
  'subpackages/feature/detail/index.js',
  'subpackages/feature/detail/wiki-detail/index.js',
  'subpackages/feature/collection/index.js',
  'subpackages/feature/collection/detail/index.js',
  'subpackages/feature/collection/log/index.js',
  'subpackages/feature/articles/index.js',
  'subpackages/feature/articles/detail/index.js',
  'subpackages/feature/wish-labels/index.js',
  'subpackages/feature/wish-wall/index.js',
  'subpackages/feature/search/index.js',
  'subpackages/feature/community/index.js',
  'subpackages/feature/custom/hub/index.js',
  'subpackages/feature/custom/index.js',
  'subpackages/feature/custom/pet/index.js',
  'subpackages/feature/custom/inquiry/index.js',
  'subpackages/feature/custom/share/index.js',
  'subpackages/feature/care/index.js',
  'subpackages/feature/care/guide/index.js',
  'subpackages/feature/identify/index.js',
  'subpackages/feature/museum-guide/index.js',
  'subpackages/feature/museum-guide/daily/index.js',
  'subpackages/feature/museum-guide/quiz/index.js',
  'subpackages/feature/museum-guide/workshop/index.js',
  'subpackages/feature/museum-guide/notes/index.js',
  'subpackages/feature/gift/hub/index.js',
  'subpackages/business/ar/index.js',
  'subpackages/business/booking/index.js',
  'subpackages/business/store/index.js',
  'subpackages/business/store-zone/index.js',
  'subpackages/business/framer/index.js',
  'subpackages/business/framer-recruit/index.js',
  'subpackages/business/donations/index.js',
  'subpackages/content/comment/index.js',
  'subpackages/content/collection-detail/index.js',
  'subpackages/content/videos/index.js',
  'subpackages/content/live/watch/index.js',
  'subpackages/plays/utils/ritualPlayPage.js',
]
// 新开放页面 → 单页预览里必须先拦截的处理函数
const GUARDED = {
  'subpackages/feature/articles/detail/index.js': { re: /blockIfSinglePage\(\)/, fns: ['toggleCollect', 'toggleLike', 'saveShareCard', 'goToRelatedArticle', 'goBack'] },
  'subpackages/feature/wish-labels/index.js': { re: /this\.blockSinglePage\(\)/, fns: ['openCompose', 'toggleEcho', 'goQian', 'onNavBack'] },
}
const PRIVATE_PAGES = [
  'subpackages/extra/user/care-tickets/index.js',
  'subpackages/content/seasons/index.js',
  'subpackages/content/nature/index.js',
  'subpackages/content/study/index.js',
  'subpackages/content/archive/index.js',
  'subpackages/content/calendar/journal/index.js',
  'subpackages/extra/user/care-log/index.js',
  'subpackages/content/visit/index.js',
  'subpackages/feature/gift/receive/index.js',
  'subpackages/business/certificate/index.js',
  'subpackages/feature/identify/share/index.js',
  'subpackages/business/orders/index.js',
  'subpackages/business/wallet-hub/index.js',
  'subpackages/feature/gift/compose/index.js',
  'subpackages/feature/gift/my-gifts/index.js',
  'subpackages/feature/community/publish/index.js',
  'subpackages/feature/care/my/index.js',
  'subpackages/content/calendar/stamps/index.js',
  'subpackages/ai/ai-center/index.js',
]

const read = (p) => readFileSync(join(MP, p), 'utf8')

function body(src, fn) {
  const m = new RegExp(`\\n  (?:async )?${fn}\\([^)]*\\) \\{\\n`).exec(src)
  if (!m) return null
  return src.slice(m.index + m[0].length, m.index + m[0].length + 400)
}

function timelineBlock(src) {
  const i = src.search(/\bonShareTimeline\s*\(/)
  return i < 0 ? '' : src.slice(i, i + 900)
}

export function check(files) {
  const e = []
  for (const p of PUBLIC_PAGES) {
    const s = files[p]
    if (!/\bonShareTimeline\s*\(/.test(s)) e.push(`T1 ${p} 没有 onShareTimeline`)
    if (!/\bonShareAppMessage\s*\(/.test(s)) e.push(`T1 ${p} 没有 onShareAppMessage（朋友圈分享依赖它）`)
    if (/imageUrl:\s*[^,\n]*cloud:\/\//.test(timelineBlock(s))) e.push(`T4 ${p} 朋友圈分享图传了 cloud://`)
  }
  for (const [p, { re, fns }] of Object.entries(GUARDED)) {
    for (const fn of fns) {
      const b = body(files[p], fn)
      if (b == null) { e.push(`T2 ${p} 找不到 ${fn}`); continue }
      const first = b.split('\n').find((l) => l.trim() && !l.trim().startsWith('//')) || ''
      const firstTwo = b.split('\n').filter((l) => l.trim() && !l.trim().startsWith('//')).slice(0, 2).join('\n')
      if (!re.test(first) && !(fn === 'saveShareCard' && re.test(firstTwo))) e.push(`T2 ${p} 的 ${fn} 没有先拦截单页预览`)
    }
  }
  if (!/if \(mode === 'mine' && this\.blockSinglePage\(\)\) return/.test(files['subpackages/feature/wish-labels/index.js'])) e.push('T2 心愿签「我的」视图未拦截单页预览')
  for (const p of PRIVATE_PAGES) if (/onShareTimeline/.test(files[p])) e.push(`T3 私密页 ${p} 不得分享到朋友圈`)
  // T6 单页预览：全局导航拦截（scene 1154 下所有跳转给「前往小程序」提示，而不是静默失败）
  {
    const util = files['utils/singlePageMode.js'] || ''
    if (!/function installNavigationGuard\(\)/.test(util) ||
        !/\['navigateTo', 'redirectTo', 'switchTab', 'reLaunch', 'navigateBack'\]/.test(util) ||
        !/wx\[name\] = wrapped/.test(util)) {
      e.push('T6 单页预览必须包一层导航拦截（navigateTo/redirectTo/switchTab/reLaunch/navigateBack）')
    }
    if (!/installNavigationGuard\(\)/.test(files['app.js'] || '')) e.push('T6 app.js onLaunch 必须安装单页导航拦截')
  }
  // T5 私密页会话分享：链接必须落到公开入口，不能把私密 id/口令带出去
  {
    const b = body(files['subpackages/business/certificate/index.js'], 'onShareAppMessage') || ''
    if (!/path:\s*'\/pages\/index\/index'/.test(b)) e.push('T5 证书分享必须落到首页公开入口（好友点开不会变成无权限页）')
  }
  return e
}

const all = [...new Set(['app.js', 'utils/singlePageMode.js', ...PUBLIC_PAGES, ...Object.keys(GUARDED), ...PRIVATE_PAGES])]
const SRC = Object.fromEntries(all.map((p) => [p, read(p)]))

if (process.argv.includes('--selftest')) {
  const base = check(SRC)
  if (base.length) { console.error('✗ 自检前提失败\n  - ' + base.join('\n  - ')); process.exit(1) }
  const A = 'subpackages/feature/articles/detail/index.js'
  const W = 'subpackages/feature/wish-labels/index.js'
  const S = 'subpackages/feature/search/index.js'
  const O = 'subpackages/business/orders/index.js'
  const cases = [
    ['文章页删掉 onShareTimeline', { [A]: SRC[A].replace(/\bonShareTimeline\s*\(/, 'onShareTimelineX(') }],
    ['文章收藏不拦截单页', { [A]: SRC[A].replace('  async toggleCollect() {\n    if (blockIfSinglePage()) return', '  async toggleCollect() {\n    ') }],
    ['心愿签写签不拦截单页', { [W]: SRC[W].replace('  async openCompose() {\n    if (this.blockSinglePage()) return\n', '  async openCompose() {\n') }],
    ['心愿签「我的」不拦截', { [W]: SRC[W].replace("if (mode === 'mine' && this.blockSinglePage()) return", '') }],
    ['单页预览不拦跳转', { 'app.js': SRC['app.js'].replace("require('./utils/singlePageMode').installNavigationGuard();", '') }],
    ['证书分享又把私密页发出去', { 'subpackages/business/certificate/index.js': SRC['subpackages/business/certificate/index.js'].replace("      path: '/pages/index/index',\n", '') }],
    ['礼赠领取页开了朋友圈', { 'subpackages/feature/gift/receive/index.js': SRC['subpackages/feature/gift/receive/index.js'] + '\nPage.onShareTimeline = 1\n' }],
    ['朋友圈分享图用 cloud://', { [A]: SRC[A].replace('imageUrl: this.data.shareImageUrl || undefined\n    }\n  },\n\n  // 跳转相关文章', "imageUrl: 'cloud://x'\n    }\n  },\n\n  // 跳转相关文章") }],
    ['搜索页删掉朋友圈', { [S]: SRC[S].replace(/\bonShareTimeline\s*\(/, 'onShareTimelineX(') }],
    ['订单列表误开朋友圈', { [O]: SRC[O] + '\n  onShareTimeline() { return { title: x } }\n' }],
  ]
  let ok = true
  for (const [name, patch] of cases) {
    const m = { ...SRC, ...patch }
    const changed = Object.keys(patch).some((k) => m[k] !== SRC[k])
    const caught = changed && check(m).length > 0
    console.log(`${caught ? '✓' : '✗'} 注入「${name}」${caught ? '被检出' : changed ? '未检出' : '未命中源码'}`)
    if (!caught) ok = false
  }
  if (!ok) process.exit(1)
  console.log(`✓ check:share-timeline 自检通过（${cases.length} 条内存注入，不写盘）`)
} else {
  const e = check(SRC)
  if (e.length) { console.error('✗ check:share-timeline\n  - ' + e.join('\n  - ')); process.exit(1) }
  console.log(`✓ check:share-timeline：${PUBLIC_PAGES.length} 个公开页可分享到朋友圈、新开放页互动先拦单页预览、${PRIVATE_PAGES.length} 个私密页不开朋友圈、分享图不传 cloud://`)
}
