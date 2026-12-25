#!/usr/bin/env node
/**
 * check:identify-dock —— AI 鉴定结果页行动区（2026-11-23 重排，产品负责人「继续优化 AI 标本鉴定页面」）
 *
 * 原先两颗描边钮 + 图鉴钮 + 四个文字链 + 两个页脚链（九个出口三种样式）。重排为三层：
 *   ① 主行动：存进 / 已在山海图鉴（逻辑不变）
 *   ② 四格工具：问问博物君 / 分享海报 / 馆藏同类 / 再拍一张（按条件出，最多 4 格）
 *   ③ 一行小字：识别纠错 · 鉴定疑问（相关藏品 / 我的图鉴与上面的馆藏同类 / 已加入图鉴重复，2026-12-24 撤）
 *
 *   D1 八个出口全部还在、处理函数在 JS 里真实存在（重排不许丢功能）
 *   D2 工具带最多 4 格；「再拍一张」在低置信 / 非标本时不出（上面已有「重新拍摄」主按钮，不重复）
 *   D3 问问博物君只在识别出物种时出；馆藏同类非标本不出
 *   D4 旧的页脚链 / 双描边钮不回来；死样式已清
 *   D5 鉴定百科不再「只剩标题」：没有可见正文区块（来源块不算）、不在补全也没失败时出空态卡；整理档案只给本人
 *   D6 鉴定台：「三步」收成按钮下一行小字（等待卡三步仍在）；拍摄建议可折叠，按本机记录决定首帧收展，手动点过不再自动改
 *
 *   node miniprogram/scripts/check-identify-dock.mjs [--selftest]
 */
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const MP = join(dirname(fileURLToPath(import.meta.url)), '..')
const F = {
  entryWxml: join(MP, 'subpackages/feature/identify/index.wxml'),
  entryJs: join(MP, 'subpackages/feature/identify/index.js'),
  wxml: join(MP, 'subpackages/feature/identify/result/index.wxml'),
  wxss: join(MP, 'subpackages/feature/identify/result/index.wxss'),
  js: join(MP, 'subpackages/feature/identify/result/index.js'),
  speciesCardWxml: join(MP, 'subpackages/feature/components/SpeciesCard/index.wxml')
}

let INJECT = null
const read = (f) => {
  const src = readFileSync(f, 'utf8')
  if (!INJECT || INJECT.file !== f) return src
  if (src.indexOf(INJECT.find) === -1) throw new Error(`注入锚点失效：${INJECT.name}`)
  return src.replace(INJECT.find, INJECT.replace)
}

function runChecks() {
  const fails = []
  const ok = (name, cond) => { if (!cond) fails.push(name) }
  const wxml = read(F.wxml).replace(/<!--[\s\S]*?-->/g, '')
  const wxss = read(F.wxss)
  const js = read(F.js)
  const dockAt = wxml.indexOf('<view class="action-dock">')
  const dock = dockAt >= 0 ? wxml.slice(dockAt, wxml.indexOf('<view class="ui-pop-mask is-center fb-mask"', dockAt)) : ''

  const HANDLERS = ['onSaveAtlas', 'onGoAtlas', 'onAskGuide', 'onGoShare', 'onGoGallery', 'onRetake', 'openFeedback', 'onExpertHelp']
  const missing = HANDLERS.filter((h) => !dock.includes(`bindtap="${h}"`) || !new RegExp(`\\n  (async )?${h}\\(`).test(js))
  ok(`D1 八个出口全在且处理函数存在（缺：${missing.join('、') || '无'}）`, dock && missing.length === 0)

  const grid = (/<view class="tool-grid">([\s\S]*?)\n      <\/view>\n/.exec(dock) || [])[1] || ''
  const tools = grid.match(/<view class="tool"[^>]*>/g) || []
  ok('D2 工具带最多 4 格、每格有按压态', tools.length > 0 && tools.length <= 4 && tools.every((t) => /hover-class="tool-press"/.test(t)))
  const again = tools.find((t) => /bindtap="onRetake"/.test(t)) || ''
  ok('D2 再拍一张：低置信 / 非标本时不出（不与「重新拍摄」重复）', /wx:if="\{\{confidenceLevel !== 'low' && speciesInfo\.is_specimen !== false\}\}"/.test(again) &&
    /<view class="retake-row" wx:if="\{\{confidenceLevel === 'low' \|\| speciesInfo\.is_specimen === false\}\}">/.test(wxml) &&
    /class="act ghost retake-btn" bindtap="onGoShare"/.test(wxml) &&
    /<view class="tool" wx:if="\{\{confidenceLevel !== 'low' && speciesInfo\.is_specimen !== false\}\}" bindtap="onGoShare"/.test(wxml))
  const ask = tools.find((t) => /bindtap="onAskGuide"/.test(t)) || ''
  // 2026-11-25 审核驳回：博物君关掉后 C 端不得残留入口 → 条件前面多一层 guideOpen
  ok('D3 问问博物君只在识别出物种、且博物君开馆时出', /wx:if="\{\{guideOpen && speciesInfo\.species_name_zh && speciesInfo\.is_specimen !== false\}\}"/.test(ask))
  const cab = tools.find((t) => /bindtap="onGoGallery"/.test(t)) || ''
  ok('D3 馆藏同类：非标本不出', /wx:if="\{\{speciesInfo\.is_specimen !== false\}\}"/.test(cab))
  ok('D3 识别纠错只在有记录时出；重复出口不回来', /<block wx:if="\{\{recordId\}\}">\s*<text class="meta-link" bindtap="openFeedback"/.test(dock) &&
    !/>相关藏品<|>我的图鉴</.test(dock))

  ok('D4 旧页脚链 / 双描边钮不回来', !/class="foot-links"|class="act-grid"|act ghost compact/.test(wxml))
  ok('D4 死样式已清（foot-link / act-grid / .act.compact）', !/\.foot-link|\.act-grid|\.act\.compact/.test(wxss))
  ok('D4 工具带样式齐备', ['.tool-grid {', '.tool {', '.tool-press {', '.tool-t {'].every((c) => wxss.includes(c)))
  ok('D4 主行动按钮满宽（button 默认 inline-flex，缺 width 会被内容撑窄），单格工具按次按钮横排',
    /\.act \{[^}]*width: 100%;/.test(wxss) && /\.tool:only-child \{[^}]*flex-direction: row;/.test(wxss))

  /* D5 百科空态 */
  const emptyAt = js.indexOf('function archiveIsEmpty(profile)')
  let archiveIsEmpty = null
  try { archiveIsEmpty = new Function(js.slice(emptyAt, js.indexOf('\n}\n', emptyAt) + 2) + '\nreturn archiveIsEmpty')() } catch (e) { archiveIsEmpty = null }
  ok('D5 只剩来源块 / 全不可见 / 无块 → 空；有一块可见正文 → 不空',
    typeof archiveIsEmpty === 'function' && archiveIsEmpty({ blocks: [{ visible: true, type: 'source' }, { visible: false, type: 'text' }] }) === true &&
    archiveIsEmpty(null) === true && archiveIsEmpty({ blocks: [{ visible: true, type: 'text' }] }) === false)
  ok('D5 首次加载与补全成功都重算空态', /archiveEmpty: archiveIsEmpty\(speciesProfile\),/.test(js) && /archiveEmpty: archiveIsEmpty\(next\),/.test(js))
  ok('D5 空态卡：不在补全 / 没失败时才出；整理档案只给本人', /<view class="ency-empty-card" wx:if="\{\{archiveEmpty && !profileEnriching && !profileEnrichError\}\}">/.test(wxml) &&
    /class="ency-empty-btn" wx:if="\{\{isOwner && recordId\}\}" bindtap="retryEnrichProfile"/.test(wxml) && // 2026-11-25 审核驳回：空态里的「问问博物君」同样跟开关
    /class="ency-empty-btn is-ghost" wx:if="\{\{guideOpen && speciesInfo\.species_name_zh\}\}" bindtap="onAskGuide"/.test(wxml))

  /* D6 鉴定台 */
  const ew = read(F.entryWxml).replace(/<!--[\s\S]*?-->/g, '')
  const ej = read(F.entryJs)
  ok('D6 三步收成一行小字、不再有独立三步区块；等待卡三步仍在', !/class="flow"|flowSteps/.test(ew) && /<text class="act-meta">入镜 → 归档 → 解读/.test(ew) &&
    /class="step \{\{loadingStep >= 3 \? 'done' : ''\}\}">解读/.test(ew))
  ok('D6 拍摄建议可折叠（头部可点、按 tipsOpen 出）', /class="tips-head" bindtap="onToggleTips"/.test(ew) && /<view class="tip-grid" wx:if="\{\{tipsOpen\}\}">/.test(ew))
  ok('D6 首帧按本机记录决定收展；列表回来后对齐；手动点过不再自动改',
    /tipsOpen: !hasRecord/.test(ej) && /if \(!this\._tipsTouched\) patch\.tipsOpen = list\.length === 0/.test(ej) && /this\._tipsTouched = true/.test(ej) && /wx\.setStorageSync\(HAS_RECORD_KEY/.test(ej))

  /* D7 等待卡里显示刚拍 / 刚选的照片（2026-11-23 产品负责人截图） */
  const ewRaw = read(F.entryWxml)
  ok('D7 鉴定中：扫描框里显示本次照片（进入鉴定的同一次 setData 记下本地临时图），扫描线压在照片上',
    /this\.setData\(\{\n      busy: true,\n(?:      \w+: [^\n]+\n){0,4}      scanPhoto: localPath,/.test(ej) &&
    /<view class="scan \{\{scanPhoto \? 'has-photo' : ''\}\}[^"]*" aria-hidden="true">[\s\S]*?<shan-img ext-class="scan-photo" wx:if="\{\{scanPhoto\}\}" src="\{\{scanPhoto\}\}"[\s\S]*?<view class="scan-line"><\/view>/.test(ewRaw) &&
    !/scanPhoto[^\n]*(uploadFile|callFunction)/.test(ej), fails)
  /* D9 顶部 AI 说明条已按产品要求去掉，但「AI 生成」标识必须仍在页面上（审核：深度合成需显著说明） */
  const cardWxml = read(F.speciesCardWxml)
  ok('D9 顶部不再有 AI 说明条；「AI 生成」标识并入物种卡免责声明（合规标识未丢）',
    !/ai-gen-note/.test(wxml) && /AI 生成/.test(cardWxml) && /标本鉴定仅供参考/.test(cardWxml))
  /* D8 上传：只调一次 uploadFile、失败重试、真实错误可诊断（2026-12-07 真机「上传失败，请检查网络」） */
  ok('D8 上传只调用一次 uploadFile（不再回调 + thenable 两条路各传一次）',
    (ej.match(/wx\.cloud\.uploadFile\(/g) || []).length === 1 &&
    /const up = task && typeof task\.then === 'function' \? await task : await viaCallback/.test(ej))
  ok('D8 上传失败会重试（2 次 + 退避），且把真实错误码记进埋点、按原因给文案',
    /for \(let attempt = 0; attempt < 2; attempt \+= 1\)/.test(ej) &&
    /identify_upload_fail/.test(ej) && /errCode \|\| err\.code/.test(ej) &&
    /云存储拒绝了这次上传/.test(ej) && !/上传失败，请检查网络/.test(ej))
  return fails
}

const INJECTIONS = [
  { name: '丢了识别纠错', file: F.wxml, find: '<text class="meta-link" bindtap="openFeedback"', replace: '<text class="meta-link"' },
  { name: 'AI 生成标识被整页删掉', file: F.speciesCardWxml, find: '<text class="disclaimer-ai">AI 生成</text> · ', replace: '' },
  { name: '上传又退回只看网络', file: F.entryJs, find: "        ? '网络有点慢，图片没传上去，请重试'", replace: "        ? '上传失败，请检查网络'" },
  { name: '处理函数被删', file: F.js, find: '\n  onGoGallery(', replace: '\n  onGoGalleryOld(' },
  { name: '重复出口回来', file: F.wxml, find: '>鉴定疑问</text>', replace: '>鉴定疑问</text><text class="meta-link">我的图鉴</text>' },
  { name: '工具带塞第五格', file: F.wxml, find: '<view class="tool-grid">', replace: '<view class="tool-grid">\n        <view class="tool" bindtap="onExpertHelp" hover-class="tool-press" hover-stay-time="80"><text class="tool-t">鉴定疑问</text></view>' },
  { name: '低置信时再拍一张重复出', file: F.wxml, find: `wx:if="{{confidenceLevel !== 'low' && speciesInfo.is_specimen !== false}}" bindtap="onRetake"`, replace: 'bindtap="onRetake"' },
  { name: '没物种也出问问博物君', file: F.wxml, find: 'wx:if="{{guideOpen && speciesInfo.species_name_zh && speciesInfo.is_specimen !== false}}" bindtap="onAskGuide"', replace: 'bindtap="onAskGuide"' },
  { name: '非标本也出馆藏同类', file: F.wxml, find: 'wx:if="{{speciesInfo.is_specimen !== false}}" bindtap="onGoGallery"', replace: 'bindtap="onGoGallery"' },
  { name: '页脚链回来', file: F.wxml, find: '<view class="action-group-meta">', replace: '<view class="foot-links"></view>\n      <view class="action-group-meta">' },
  { name: '主按钮又变窄', file: F.wxss, find: '  width: 100%;\n  height: 88rpx;\n  line-height: 88rpx;', replace: '  height: 88rpx;\n  line-height: 88rpx;' },
  { name: '死样式回来', file: F.wxss, find: '.tool-grid {', replace: '.foot-links { display: flex; }\n.tool-grid {' },
  { name: '来源块也算正文', file: F.js, find: "b && b.visible && b.type !== 'source'", replace: 'b && b.visible' },
  { name: '补全后不重算空态', file: F.js, find: '        archiveEmpty: archiveIsEmpty(next),\n', replace: '' },
  { name: '补全中也出空态', file: F.wxml, find: 'wx:if="{{archiveEmpty && !profileEnriching && !profileEnrichError}}"', replace: 'wx:if="{{archiveEmpty}}"' },
  { name: '他人也能整理档案', file: F.wxml, find: 'wx:if="{{isOwner && recordId}}" bindtap="retryEnrichProfile"', replace: 'bindtap="retryEnrichProfile"' },
  { name: '独立三步区块回来', file: F.entryWxml, find: '  <view class="recent"', replace: '  <view class="flow"></view>\n  <view class="recent"' },
  { name: '拍摄建议不能收', file: F.entryWxml, find: '<view class="tip-grid" wx:if="{{tipsOpen}}">', replace: '<view class="tip-grid">' },
  { name: '手动收起后又被改回', file: F.entryJs, find: 'if (!this._tipsTouched) patch.tipsOpen', replace: 'patch.tipsOpen' },
  { name: '鉴定中不记照片', file: F.entryJs, find: '      scanPhoto: localPath,\n', replace: '' },
  { name: '扫描框不显示照片', file: F.entryWxml, find: '<shan-img ext-class="scan-photo" wx:if="{{scanPhoto}}" src="{{scanPhoto}}" mode="aspectFill" mark="{{false}}" />', replace: '' },
  { name: '工具格没按压态', file: F.wxml, find: 'bindtap="onGoShare" hover-class="tool-press"', replace: 'bindtap="onGoShare"' }
]

if (process.argv.includes('--selftest')) {
  const base = runChecks()
  if (base.length) { console.error('✗ 自检前提：真源须先通过\n  - ' + base.join('\n  - ')); process.exit(1) }
  let bad = 0
  for (const inj of INJECTIONS) {
    INJECT = inj
    let res
    try { res = runChecks() } catch (e) { res = ['抛错：' + e.message] }
    INJECT = null
    if (res.length && /注入锚点失效/.test(res[0])) { bad++; console.log(`✗ 注入「${inj.name}」→ 锚点失效（注入未发生）`) }
    else if (res.length) console.log(`✓ 注入「${inj.name}」→ 检出（${res[0]}）`)
    else { bad++; console.log(`✗ 注入「${inj.name}」→ 未检出`) }
  }
  if (bad) { console.error(`✗ 自检失败：${bad} 条注入未检出 / 锚点失效`); process.exit(1) }
  console.log(`✓ 自检通过：${INJECTIONS.length} 条注入全部检出（内存副本，不写盘）`)
} else {
  const fails = runChecks()
  if (fails.length) { console.error('✗ check:identify-dock 失败：\n  - ' + fails.join('\n  - ')); process.exit(1) }
  console.log('✓ check:identify-dock：鉴定结果页行动区三层 / 百科空态 / 鉴定台三步与拍摄建议折叠')
}
