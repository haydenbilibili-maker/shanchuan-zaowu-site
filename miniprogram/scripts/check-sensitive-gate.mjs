#!/usr/bin/env node
/**
 * check:sensitive-gate —— 柜门轻掩再设计（2026-12-01 产品负责人点名）
 *
 *  G1 结构：门后虚化 + 两扇柜门 + 门钮 + 馆签；开柜后柜子 visibility 延时隐藏且不吃点击；读屏念「柜门轻掩…轻触开柜」
 *  G2 「掩上」恒为动作词（旧「已启视」是状态词却承担掩上动作）；详情导航钮同口径
 *  G3 偏好询问不打断：不再用居中确认框（root-portal / ui-pop-dialog）；只在 hero 首次开柜后出「门边小签」，有自动收起与关闭
 *  G4 同一商品多处出现时开 / 掩同步（mark / clear 都广播，组件订阅并在卸载时退订）
 *  G5 无发光：门、签、角标、小签不用 box-shadow / text-shadow / filter（图的虚化除外）
 *
 * 用法：node miniprogram/scripts/check-sensitive-gate.mjs [--selftest]
 */
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const MP = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const P = {
  js: 'components/SensitiveBlurGate/index.js',
  wxml: 'components/SensitiveBlurGate/index.wxml',
  wxss: 'components/SensitiveBlurGate/index.wxss',
  util: 'utils/sensitiveBlur.js',
  detailJs: 'subpackages/feature/detail/index.js',
  // 2026-12-01：标本师档案页的「代表作品」也是商品封面流 —— 敏感形态必须同样轻掩
  framerJs: 'subpackages/business/framer/index.js',
  framerWxml: 'subpackages/business/framer/index.wxml',
  manageStaff: 'cloudfunctions/manageStaff/index.js',
  // 2026-12-02：礼赠页与首页同一套敏感形态展示（选礼 / 收礼两页 + 两处云端载荷）
  giftComposeWxml: 'subpackages/feature/gift/compose/index.wxml',
  giftComposeJs: 'subpackages/feature/gift/compose/index.js',
  giftReceiveWxml: 'subpackages/feature/gift/receive/index.wxml',
  giftReceiveJs: 'subpackages/feature/gift/receive/index.js',
  giftHubJs: 'subpackages/feature/gift/hub/index.js',
  giftMeta: 'cloudfunctions/manageGift/giftMeta.js',
  giftSceneFn: 'cloudfunctions/getGiftSceneProducts/index.js',
}
const SRC = Object.fromEntries(Object.entries(P).map(([k, p]) => [k, readFileSync(join(MP, p), 'utf8')]))

function check(s) {
  const e = []
  const w = s.wxml.replace(/<!--[\s\S]*?-->/g, '')
  for (const cls of ['sb-media', 'sb-cabinet', 'sb-door sb-door-l', 'sb-door sb-door-r', 'sb-knobs', 'sb-label']) {
    if (!w.includes(`class="${cls}`)) e.push(`G1 缺 ${cls}`)
  }
  if (!/aria-label="柜门轻掩：敏感形态藏品，轻触开柜查看"/.test(w)) e.push('G1 柜门缺读屏名')
  const css = s.wxss.replace(/\/\*[\s\S]*?\*\//g, '')
  if (!/\.sb-cabinet\.is-open \{[^}]*visibility: hidden;[^}]*pointer-events: none;[^}]*transition: visibility 0s linear \d+ms;/.test(css)) e.push('G1 开柜后柜子未延时隐藏 / 仍吃点击')
  if (!/\.sb-cabinet\.is-open \.sb-door-l \{[^}]*rotateY\(-\d+deg\)/.test(css) || !/\.sb-cabinet\.is-open \.sb-door-r \{[^}]*rotateY\(\d+deg\)/.test(css)) e.push('G1 两扇门没有向两侧推开')
  if (!/badge: '掩上'/.test(s.util)) e.push('G2 角标文案不是动作词「掩上」')
  const strip = (t) => t.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '')
  if (/['"`][^'"`\n]*已启视/.test(strip(s.util + s.js + s.detailJs))) e.push('G2 文案里仍出现「已启视」')
  if (/PREF_CLEAR \? '掩上' : COPY\.badge/.test(s.detailJs)) e.push('G2 详情导航钮仍按偏好切换文案')
  if (/root-portal|ui-pop-dialog|showPrefModal/.test(s.wxml + s.js)) e.push('G3 偏好询问回到了居中确认框')
  if (!/if \(this\.properties\.size === 'hero' && !hasSensitiveBlurPref\(\)\) this\.openPrefStrip\(\)/.test(s.js)) e.push('G3 门边小签不只在 hero 首次开柜出现')
  if (!/_prefTimer = setTimeout\(\(\) => this\.setData\(\{ showPrefStrip: false \}\), PREF_STRIP_MS\)/.test(s.js)) e.push('G3 门边小签缺自动收起')
  if (!/catchtap="onPrefDismiss"/.test(w)) e.push('G3 门边小签缺关闭')
  if (!/wx:if="\{\{size === 'hero'\}\}"/.test(w)) e.push('G3 门边小签未限定 hero')
  const markFn = (s.util.match(/function markSensitiveRevealed[\s\S]*?\n}/) || [''])[0]
  const clearFn = (s.util.match(/function clearSensitiveRevealed[\s\S]*?\n}/) || [''])[0]
  if (!/notifyReveal\(key\)/.test(markFn) || !/notifyReveal\(key\)/.test(clearFn)) e.push('G4 开 / 掩没有广播到其它实例')
  if (!/this\._unsubReveal = subscribeSensitiveReveal\(/.test(s.js) || !/this\._unsubReveal\(\)/.test(s.js)) e.push('G4 组件未订阅或未退订开 / 掩广播')
  if (!/attachSensitiveFlags/.test(s.framerJs)) e.push('G6 标本师档案页未给作品补敏感标记')
  if (!/sensitive-blur-gate/.test(s.framerWxml)) e.push('G6 标本师档案页作品卡未挂柜门')
  if (!/sensitiveBlur: item\.sensitiveBlur === true \|\| item\.contentWarning === true/.test(s.manageStaff)) {
    e.push('G6 getPublicFramer 的作品白名单没下发 sensitiveBlur（客户端永远判不出敏感）')
  }
  // G7 礼赠页（2026-12-02 产品负责人：礼赠页敏感商品对齐主页交互）
  if (!/<sensitive-blur-gate[^>]*enabled="\{\{sensitiveEnabled\}\}"[^>]*product-id="\{\{product\._id\}\}"/.test(s.giftComposeWxml)) {
    e.push('G7 选礼页商品封面没挂柜门')
  }
  if (!/sensitiveEnabledOf\(product\)/.test(s.giftComposeJs) || !/setData\(\{ sensitiveEnabled \}\)/.test(s.giftComposeJs)) {
    e.push('G7 选礼页没按商品算敏感标记')
  }
  if ((s.giftReceiveWxml.match(/<sensitive-blur-gate[^>]*enabled="\{\{sensitiveEnabled\}\}"/g) || []).length < 2) {
    e.push('G7 收礼页两处商品图没都挂柜门')
  }
  if ((s.giftReceiveJs.match(/sensitiveEnabledOf\(product\)/g) || []).length < 2) {
    e.push('G7 收礼页（送礼人 / 收礼人两条分支）没都算敏感标记')
  }
  if (!/sensitiveBlur: p\.sensitiveBlur === true \|\| p\.contentWarning === true/.test(s.giftMeta)) {
    e.push('G7 礼赠快照缺 sensitiveBlur（收礼页永远判不出敏感）')
  }
  if (!/sensitiveBlur: row\.sensitiveBlur === true \|\| row\.contentWarning === true/.test(s.giftSceneFn)) {
    e.push('G7 礼赠场景列表缺 sensitiveBlur（选礼页永远判不出敏感）')
  }
  const noMedia = css.replace(/\.sb-[a-z]+ \.sb-media\.is-blurred \{[^}]*\}|\.sb-media\.is-blurred \{[^}]*\}|\.sb-media \{[^}]*\}/g, '')
  if (/box-shadow|text-shadow|filter\s*:/.test(noMedia)) e.push('G5 门 / 签 / 角标 / 小签里有发光、阴影或滤镜')
  return e
}

if (process.argv.includes('--selftest')) {
  const base = check(SRC)
  if (base.length) { console.error('✗ 自检前提失败\n  - ' + base.join('\n  - ')); process.exit(1) }
  const cases = [
    ['去掉右门', { wxml: SRC.wxml.replace('<view class="sb-door sb-door-r"', '<view class="sb-x"') }],
    ['开柜后仍吃点击', { wxss: SRC.wxss.replace('.sb-cabinet.is-open { visibility: hidden; pointer-events: none;', '.sb-cabinet.is-open { visibility: hidden;') }],
    ['角标回到「已启视」', { util: SRC.util.replace("badge: '掩上'", "badge: '已启视'") }],
    ['回到确认框', { wxml: SRC.wxml + '\n<root-portal></root-portal>\n' }],
    ['列表卡也弹小签', { js: SRC.js.replace("if (this.properties.size === 'hero' && !hasSensitiveBlurPref()) this.openPrefStrip()", 'if (!hasSensitiveBlurPref()) this.openPrefStrip()') }],
    ['小签不自动收起', { js: SRC.js.replace('this._prefTimer = setTimeout(() => this.setData({ showPrefStrip: false }), PREF_STRIP_MS)', 'this._prefTimer = null') }],
    ['掩上不广播', { util: SRC.util.replace(/(function clearSensitiveRevealed[\s\S]*?)\n  notifyReveal\(key\)\n}/, '$1\n}') }],
    ['档案页去掉敏感标记', { framerJs: SRC.framerJs.split('attachSensitiveFlags').join('identity') }],
    ['档案页作品卡拆掉柜门', { framerWxml: SRC.framerWxml.replace('<sensitive-blur-gate', '<view').replace('</sensitive-blur-gate>', '</view>') }],
    ['服务端白名单漏掉 sensitiveBlur', { manageStaff: SRC.manageStaff.replace('sensitiveBlur: item.sensitiveBlur === true || item.contentWarning === true', '') }],
    ['选礼页封面拆掉柜门', { giftComposeWxml: SRC.giftComposeWxml.replace('<sensitive-blur-gate', '<view').replace('</sensitive-blur-gate>', '</view>') }],
    ['礼赠快照漏掉敏感标记', { giftMeta: SRC.giftMeta.replace('sensitiveBlur: p.sensitiveBlur === true || p.contentWarning === true,', '') }],
    ['馆签加了阴影', { wxss: SRC.wxss.replace('  background: rgba(22, 20, 17, 0.82);\n  text-align: center;', '  background: rgba(22, 20, 17, 0.82);\n  box-shadow: 0 0 20rpx #C4A76C;\n  text-align: center;') }],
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
  console.log(`✓ check:sensitive-gate 自检通过（${cases.length} 条内存注入，不写盘）`)
} else {
  const e = check(SRC)
  if (e.length) { console.error('✗ check:sensitive-gate\n  - ' + e.join('\n  - ')); process.exit(1) }
  console.log('✓ check:sensitive-gate：两扇柜门推开 / 合上、开柜后不挡点击、「掩上」恒为动作词、偏好不打断（只在详情首次开柜出门边小签）、多处同步、无发光')
}
