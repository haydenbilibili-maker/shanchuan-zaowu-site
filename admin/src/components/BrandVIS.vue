<template>
  <div class="brand-vis module-wrapper">
    <div class="module-header">
      <div class="title-box">
        <h2>品牌 VIS</h2>
        <span class="subtitle">山海造物与方寸自然的全部 VI 都归在这里，切换品牌即切换内容。{{ LIBRARY_DATE }} 更新</span>
      </div>
    </div>

    <div class="vis-brands" role="group" aria-label="选择品牌">
      <button
        v-for="b in BRANDS"
        :key="b.id"
        type="button"
        class="vis-brand"
        :class="{ on: b.id === brandId }"
        :aria-pressed="b.id === brandId"
        :style="{ background: b.ui.ground, color: b.ui.text }"
        @click="brandId = b.id"
      >
        <span class="vis-brand-logo" v-html="brandButtonLogo(b)"></span>
        <span class="vis-brand-text">
          <b>{{ b.name }}</b>
          <span>{{ b.version }}</span>
        </span>
        <span v-if="b.id === brandId" class="vis-brand-on">当前</span>
      </button>
    </div>
    <p class="vis-role"><b>{{ brand.slogan }}</b>{{ brand.role }}</p>

    <el-tabs v-model="activeTab" class="vis-tabs">
      <!-- 0. 总览 -->
      <el-tab-pane label="总览" name="overview">
        <div class="vis-overview">
          <button v-for="o in lib.overview" :key="o.title" type="button" class="vis-ov" @click="openSection(o)">
            <span class="vis-ov-head"><b>{{ o.title }}</b><el-tag :type="STATUS[o.status].type" size="small">{{ STATUS[o.status].label }}</el-tag></span>
            <span>{{ o.desc }}</span>
          </button>
        </div>
        <h3 class="vis-h3">还没有定的事</h3>
        <dl class="vis-rules">
          <div v-for="r in lib.pending" :key="r[0]"><dt>{{ r[0] }}</dt><dd>{{ r[1] }}</dd></div>
        </dl>
        <p class="vis-note">规则以《山海造物 VI 总规范》为准，本页随总规范更新。要改标志、颜色、字体或吉祥物，先由负责人确认，再改总规范，最后改这里。</p>
      </el-tab-pane>

      <!-- 1. 直播与短视频 -->
      <el-tab-pane label="直播与短视频" name="slates">
        <h3 class="vis-h3 vis-h3-first">改字导出</h3>
        <div class="vis-slate-layout">
          <div class="vis-slate-preview" v-html="slatePreview"></div>
          <div class="vis-slate-side">
            <div class="vis-slate-types" role="group" aria-label="选择画面">
              <button
                v-for="t in SLATE_TYPES"
                :key="t.id"
                type="button"
                class="vis-slate-type"
                :class="{ on: t.id === slateType }"
                :aria-pressed="t.id === slateType"
                @click="slateType = t.id"
              >
                <span class="vis-slate-thumb" v-html="thumbs[t.id]"></span>
                <span>{{ t.name }}</span>
              </button>
            </div>
            <p class="vis-note">{{ currentType.group }} · {{ currentType.when }}</p>

            <div v-for="k in visibleFields" :key="k" class="vis-field">
              <label :for="`vis-field-${k}`">{{ FIELD_LABELS[k] }}</label>
              <el-input
                :id="`vis-field-${k}`"
                v-model="fields[k]"
                :type="k === 'title' ? 'textarea' : 'text'"
                :rows="2"
                :maxlength="k === 'title' ? 24 : 20"
              />
            </div>
            <p v-if="pending.length" class="vis-warn">还有 {{ pending.length }} 处方括号没有替换：{{ pending.join('、') }}</p>

            <div class="vis-actions">
              <el-button type="primary" :loading="exporting" @click="exportPng">导出 PNG</el-button>
              <el-button @click="exportSvg">导出 SVG</el-button>
              <el-button text @click="resetFields">恢复默认文案</el-button>
            </div>
            <p class="vis-note">1080 × 1920 px，可直接放进直播伴侣或剪辑软件。文字用本机字体生成，请先安装思源黑体和思源宋体，否则字形会和预览稿有出入。</p>
          </div>
        </div>
        <BrandVisAssets v-for="g in lib.media" :key="g.title" :title="g.title" :note="g.note" :items="g.items" />
      </el-tab-pane>

      <!-- 2. 标志 -->
      <el-tab-pane label="标志" name="logo">
        <div class="vis-schemes" role="group" aria-label="选择标志颜色">
          <button
            v-for="s in brand.schemes"
            :key="s.id"
            type="button"
            class="vis-scheme"
            :class="{ on: s.id === schemeId }"
            :aria-pressed="s.id === schemeId"
            @click="schemeId = s.id"
          >
            <span class="vis-scheme-dot" :style="{ background: s.bg, color: s.main }">■</span>{{ s.name }}
          </button>
        </div>
        <div class="vis-grid">
          <div v-for="l in brand.logos" :key="l.id" class="vis-card">
            <div class="vis-logo-stage" :style="{ background: scheme.bg }" v-html="logoSvg(brand, l, scheme)"></div>
            <div class="vis-card-body">
              <b>{{ l.name }}</b>
              <p>{{ l.use }}</p>
              <el-button size="small" @click="exportLogo(l)">下载 SVG</el-button>
            </div>
          </div>
        </div>
        <h3 class="vis-h3">使用规则</h3>
        <dl class="vis-rules">
          <div v-for="r in brand.rules" :key="r[0]"><dt>{{ r[0] }}</dt><dd>{{ r[1] }}</dd></div>
        </dl>
        <h3 class="vis-h3">不要这样用</h3>
        <ul class="vis-forbids"><li v-for="f in brand.forbids" :key="f">{{ f }}</li></ul>
      </el-tab-pane>

      <!-- 3. 色彩与字体 -->
      <el-tab-pane label="色彩与字体" name="style">
        <div class="vis-ratio" aria-hidden="true">
          <span v-for="c in ratioColors" :key="c.key" :style="{ background: c.hex, flexGrow: c.share }"></span>
        </div>
        <div class="vis-grid">
          <div v-for="c in brand.colors" :key="c.key" class="vis-card">
            <div class="vis-swatch" :style="{ background: c.hex }"></div>
            <div class="vis-card-body">
              <b>{{ c.name }}<span v-if="c.share" class="vis-share">约 {{ c.share }}%</span></b>
              <p>{{ c.use }}</p>
              <p class="vis-code">{{ c.hex }}<br />CMYK {{ c.cmyk }}</p>
              <el-button size="small" @click="copy(c.hex)">复制色值</el-button>
            </div>
          </div>
        </div>
        <p class="vis-note">CMYK 是起始值，不同纸张偏色不同，以打样签样为准。</p>

        <h3 class="vis-h3">文字配色</h3>
        <div class="vis-pairs">
          <div v-for="q in pairs" :key="q.label" :style="{ background: q.bg, color: q.fg }">
            <b>{{ q.label }}</b><span>对比度 {{ q.ratio }}</span>
          </div>
        </div>

        <h3 class="vis-h3">字体</h3>
        <div class="vis-fonts">
          <div v-for="f in brand.fonts" :key="f.role">
            <div><b>{{ f.role }}</b><p>{{ f.family }}</p></div>
            <span :style="{ fontFamily: f.css, fontWeight: f.weight, fontStyle: f.italic ? 'italic' : 'normal' }">{{ f.sample }}</span>
          </div>
        </div>
        <div class="vis-actions">
          <el-button @click="exportCss">下载 CSS 变量</el-button>
          <el-button @click="exportJson">下载 JSON</el-button>
        </div>
      </el-tab-pane>

      <!-- 山海造物：吉祥物 -->
      <el-tab-pane v-if="lib.mascot" label="吉祥物" name="mascot">
        <p class="vis-lead">{{ lib.mascot.lead }}</p>
        <BrandVisAssets v-for="g in lib.mascot.groups" :key="g.title" :title="g.title" :items="g.items" />
        <h3 class="vis-h3">使用规则</h3>
        <dl class="vis-rules">
          <div v-for="r in lib.mascot.rules" :key="r[0]"><dt>{{ r[0] }}</dt><dd>{{ r[1] }}</dd></div>
        </dl>
      </el-tab-pane>

      <!-- 山海造物：包装 -->
      <el-tab-pane v-if="lib.packaging" label="包装" name="packaging">
        <p class="vis-lead">{{ lib.packaging.lead }}</p>
        <el-alert type="warning" :closable="false" show-icon title="待办" :description="lib.packaging.todo" />
        <BrandVisAssets v-for="g in lib.packaging.groups" :key="g.title" :title="g.title" :items="g.items" />
        <template v-for="t in lib.packaging.tables" :key="t.title">
          <h3 class="vis-h3">{{ t.title }}</h3>
          <p v-if="t.note" class="vis-note">{{ t.note }}</p>
          <div class="vis-table-wrap">
            <table class="vis-table">
              <thead><tr><th v-for="h in t.head" :key="h">{{ h }}</th></tr></thead>
              <tbody>
                <tr v-for="row in t.rows" :key="row[0]"><th>{{ row[0] }}</th><td v-for="(c, i) in row.slice(1)" :key="i">{{ c }}</td></tr>
              </tbody>
            </table>
          </div>
        </template>
        <p class="vis-note">1:1 刀版、打样询价表和采购清单不放在这里，存放在项目文件「包装系统V3.0」文件夹，向负责人取。</p>
      </el-tab-pane>

      <!-- 山海造物：小程序与启动页 -->
      <el-tab-pane v-if="lib.touch" label="小程序与启动页" name="touch">
        <BrandVisAssets v-for="g in lib.touch.groups" :key="g.title" :title="g.title" :note="g.note" :status="g.status" :items="g.items" />
        <h3 class="vis-h3">小程序界面</h3>
        <p class="vis-lead">{{ lib.touch.miniLead }}</p>
        <dl class="vis-rules">
          <div v-for="r in lib.touch.mini" :key="r[0]"><dt>{{ r[0] }}</dt><dd>{{ r[1] }}</dd></div>
        </dl>
      </el-tab-pane>

      <!-- 方寸自然：三个系列 -->
      <el-tab-pane v-if="lib.series" label="三个系列" name="series">
        <div class="vis-schemes" role="group" aria-label="选择系列">
          <button v-for="x in lib.series" :key="x.id" type="button" class="vis-scheme vis-series" :class="{ on: x.id === seriesId }" :aria-pressed="x.id === seriesId" @click="seriesId = x.id">{{ x.name }}</button>
        </div>
        <p class="vis-role"><b>{{ series.version }}</b>{{ series.lead }}</p>
        <BrandVisAssets :key="series.id" title="标识和画面" :items="series.items" />
        <template v-if="series.colors.length">
          <h3 class="vis-h3">颜色</h3>
          <div class="vis-chips">
            <button v-for="c in series.colors" :key="c[1]" type="button" class="vis-chip" :aria-label="`复制 ${c[0]} ${c[1]}`" @click="copy(c[1])">
              <span :style="{ background: c[1] }"></span><b>{{ c[0] }}</b><code>{{ c[1] }}</code><small>{{ c[2] }}</small>
            </button>
          </div>
        </template>
        <template v-if="series.seasons">
          <h3 class="vis-h3">四季色</h3>
          <div class="vis-table-wrap">
            <table class="vis-table">
              <thead><tr><th>季节</th><th>纸</th><th>墨</th><th>点色</th></tr></thead>
              <tbody>
                <tr v-for="x in series.seasons" :key="x[0]">
                  <th>{{ x[0] }}</th>
                  <td v-for="h in x.slice(1)" :key="h"><span class="vis-dot" :style="{ background: h }"></span><span class="vis-code">{{ h }}</span></td>
                </tr>
              </tbody>
            </table>
          </div>
        </template>
        <h3 class="vis-h3">使用规则</h3>
        <dl class="vis-rules">
          <div v-for="r in series.rules" :key="r[0]"><dt>{{ r[0] }}</dt><dd>{{ r[1] }}</dd></div>
        </dl>
      </el-tab-pane>

      <!-- 方寸自然：账号形象 -->
      <el-tab-pane v-if="lib.accounts" label="账号形象" name="accounts">
        <p class="vis-lead">{{ lib.accounts.lead }}</p>
        <el-alert type="warning" :closable="false" show-icon title="抖音账号名待定" :description="lib.accounts.pending" />
        <BrandVisAssets v-for="g in lib.accounts.groups" :key="g.title" :title="g.title" :note="g.note" :items="g.items" />
        <h3 class="vis-h3">简介</h3>
        <div class="vis-bios">
          <div v-for="x in lib.accounts.bios" :key="x.platform">
            <b>{{ x.platform }}</b>
            <p>{{ x.text }}</p>
            <el-button size="small" @click="copy(x.text, `${x.platform}简介`)">复制简介</el-button>
          </div>
        </div>
      </el-tab-pane>

      <!-- 4. 共用规则 -->
      <el-tab-pane label="共用规则" name="shared">
        <p class="vis-lead">以下内容两个品牌都要遵守，不随上方的品牌切换变化。</p>
        <dl class="vis-rules">
          <div v-for="r in SHARED_RULES" :key="r.title"><dt>{{ r.title }}</dt><dd>{{ r.desc }}</dd></div>
        </dl>

        <h3 class="vis-h3">什么时候用哪个品牌</h3>
        <div class="vis-table-wrap">
          <table class="vis-table">
            <thead><tr><th></th><th v-for="b in BRANDS" :key="b.id">{{ b.name }}</th></tr></thead>
            <tbody>
              <tr><th>定位</th><td v-for="b in BRANDS" :key="b.id">{{ b.role }}</td></tr>
              <tr><th>可以说</th><td v-for="b in BRANDS" :key="b.id">{{ b.voice.do }}</td></tr>
              <tr><th>不要说</th><td v-for="b in BRANDS" :key="b.id">{{ b.voice.dont }}</td></tr>
            </tbody>
          </table>
        </div>

        <h3 class="vis-h3">常用尺寸</h3>
        <div class="vis-table-wrap">
          <table class="vis-table">
            <thead><tr><th>用途</th><th>尺寸</th><th>说明</th></tr></thead>
            <tbody><tr v-for="s in SIZE_PRESETS" :key="s.scene"><th>{{ s.scene }}</th><td>{{ s.size }}</td><td>{{ s.note }}</td></tr></tbody>
          </table>
        </div>
      </el-tab-pane>

      <!-- 5. 上线检查 -->
      <el-tab-pane label="上线检查" name="review">
        <p class="vis-lead">新物料发布或下印前逐项核对。勾选只在本页有效，离开后清空。</p>
        <div class="vis-checks">
          <el-checkbox v-for="(c, i) in REVIEW_CHECKS" :key="c.title" v-model="checkStates[i]" class="vis-check">
            <b>{{ c.title }}</b><span>{{ c.desc }}</span>
          </el-checkbox>
        </div>
        <p class="vis-note">已核对 {{ checkedCount }} / {{ REVIEW_CHECKS.length }}</p>
      </el-tab-pane>
    </el-tabs>
  </div>
</template>

<script setup>
import { computed, reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import {
  BRANDS,
  REVIEW_CHECKS,
  SHARED_RULES,
  SIZE_PRESETS,
  brandCssTokens,
  brandJson,
  colorOf,
  contrast,
  getBrand,
  logoSvg
} from '../brandVi/brands.js'
import { SLATE_DEFAULTS, SLATE_TYPES, pendingFields, slateFields, slateSvg } from '../brandVi/slates.js'
import { downloadPng, downloadSvg, downloadText } from '../brandVi/exporter.js'
import { LIBRARY, LIBRARY_DATE, STATUS } from '../brandVi/library.js'
import BrandVisAssets from './BrandVisAssets.vue'

const FIELD_LABELS = { kicker: '栏目与编号', title: '大标题（可换行）', sub: '说明', time: '时间或落款' }

const brandId = ref(BRANDS[0].id)
const activeTab = ref('overview')
const brand = computed(() => getBrand(brandId.value))

// —— 归总：每个品牌自己的素材、系列、触点 ——
const lib = computed(() => LIBRARY[brandId.value])
const seriesId = ref(LIBRARY.fangcun.series[0].id)
const series = computed(() => LIBRARY.fangcun.series.find((x) => x.id === seriesId.value))
const openSection = (o) => {
  if (o.series) seriesId.value = o.series
  activeTab.value = o.tab
}
// 有些分页只属于一个品牌；切品牌后当前分页不存在时回到总览
const SHARED_TABS = ['overview', 'slates', 'logo', 'style', 'shared', 'review']
watch(brandId, () => {
  if (!SHARED_TABS.includes(activeTab.value)) activeTab.value = 'overview'
})

const markOf = (b) => b.logos.find((l) => l.id === 'mark' || l.id === 'mark-m')
const brandButtonLogo = (b) => logoSvg(b, markOf(b), { main: b.ui.accent, sub: b.ui.accent })

// —— 标志 ——
const schemeId = ref(brand.value.schemes[0].id)
const scheme = computed(() => brand.value.schemes.find((s) => s.id === schemeId.value) || brand.value.schemes[0])
watch(brandId, () => { schemeId.value = brand.value.schemes[0].id })
const exportLogo = (l) => downloadSvg(logoSvg(brand.value, l, scheme.value), `${brand.value.name}_${l.name.replace(/[ ·]+/g, '-')}_${scheme.value.name}.svg`)

// —— 开关板：每个品牌 × 每种画面各存一份草稿，切换不丢字 ——
const slateType = ref(SLATE_TYPES[0].id)
const drafts = reactive(JSON.parse(JSON.stringify(SLATE_DEFAULTS)))
const currentType = computed(() => SLATE_TYPES.find((t) => t.id === slateType.value))
const fields = computed(() => drafts[brandId.value][slateType.value])
const visibleFields = computed(() => slateFields(brandId.value, slateType.value))
const slatePreview = computed(() => slateSvg(brandId.value, slateType.value, fields.value))
const thumbs = computed(() => Object.fromEntries(SLATE_TYPES.map((t) => [t.id, slateSvg(brandId.value, t.id, drafts[brandId.value][t.id])])))
const pending = computed(() => pendingFields(Object.fromEntries(visibleFields.value.map((k) => [k, fields.value[k]]))))
const slateFile = (ext) => `${brand.value.name}_${currentType.value.name}_1080x1920.${ext}`
const exporting = ref(false)

const resetFields = () => { Object.assign(fields.value, SLATE_DEFAULTS[brandId.value][slateType.value]) }
const exportSvg = () => downloadSvg(slatePreview.value, slateFile('svg'))
const exportPng = async () => {
  if (pending.value.length) {
    ElMessage.warning('先把方括号里的内容换成实际信息，再导出')
    return
  }
  exporting.value = true
  try {
    await downloadPng(slatePreview.value, slateFile('png'))
  } catch (e) {
    console.error('[BrandVIS] 导出 PNG 失败', e)
    ElMessage.error('图片没有导出成功，请改用 SVG 或换一个浏览器再试')
  } finally {
    exporting.value = false
  }
}

// —— 色彩 ——
const ratioColors = computed(() => brand.value.colors.filter((c) => c.share))
const pairs = computed(() => brand.value.textPairs.map(([f, b]) => {
  const name = (k) => brand.value.colors.find((c) => c.key === k).name
  const fg = colorOf(brand.value, f)
  const bg = colorOf(brand.value, b)
  return { label: `${name(f)}字 / ${name(b)}底`, fg, bg, ratio: contrast(fg, bg).toFixed(1) }
}))
const copy = async (value, label = value) => {
  try {
    await navigator.clipboard.writeText(value)
    ElMessage.success(`已复制 ${label}`)
  } catch (e) {
    console.warn('[BrandVIS] 复制失败', e)
    ElMessage.warning(`浏览器不允许复制，请手动选取 ${label}`)
  }
}
const exportCss = () => downloadText(brandCssTokens(brand.value), `${brand.value.id}-tokens.css`, 'text/css')
const exportJson = () => downloadText(brandJson(brand.value), `${brand.value.id}-tokens.json`, 'application/json')

// —— 上线检查 ——
const checkStates = ref(REVIEW_CHECKS.map(() => false))
const checkedCount = computed(() => checkStates.value.filter(Boolean).length)
</script>

<style scoped>
.brand-vis { padding: 16px; color: var(--light-text-primary); }
.brand-vis button { font: inherit; }

.vis-brands { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
.vis-brand {
  display: flex; align-items: center; gap: 16px; min-height: 96px; padding: 16px 20px;
  border: 0; border-radius: 8px; cursor: pointer; text-align: left; opacity: 0.6; transition: opacity 0.15s;
}
.vis-brand:hover { opacity: 0.85; }
.vis-brand.on { opacity: 1; }
.vis-brand:focus-visible, .vis-slate-type:focus-visible, .vis-scheme:focus-visible, .vis-ov:focus-visible, .vis-chip:focus-visible { outline: 3px solid var(--gold-500); outline-offset: 2px; }
.vis-brand-logo { width: 64px; flex: none; display: flex; }
.vis-brand-logo :deep(svg) { width: 100%; height: 56px; }
.vis-brand-text { display: flex; flex-direction: column; gap: 2px; min-width: 0; font-size: 13px; }
.brand-vis .vis-brand-text b { font-size: 20px; color: inherit; }
.vis-brand-on { margin-left: auto; font-size: 13px; font-weight: 600; white-space: nowrap; }
.vis-role { margin: 12px 0 8px; font-size: 14px; line-height: 1.7; color: var(--light-text-secondary); }
.vis-role b { color: var(--light-text-primary); margin-right: 12px; }

.vis-h3 { margin: 28px 0 12px; font-size: 16px; font-weight: 600; }
.brand-vis :deep(.el-alert--warning) { --el-alert-title-font-size: 14px; color: var(--semantic-warning-text); }
.brand-vis :deep(.el-alert--warning .el-alert__title), .brand-vis :deep(.el-alert--warning .el-alert__description) { color: var(--semantic-warning-text); }
.vis-h3-first { margin-top: 8px; }
.vis-overview { display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 12px; }
.vis-ov { display: flex; flex-direction: column; gap: 6px; padding: 16px; text-align: left; cursor: pointer; color: var(--light-text-secondary); border: 1px solid var(--light-border-default); border-radius: 8px; background: var(--light-bg-elevated); }
.brand-vis .vis-ov { font-size: 13px; line-height: 1.6; }
.vis-ov:hover { border-color: var(--gold-700); }
.vis-ov-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.vis-ov-head b { font-size: 16px; color: var(--light-text-primary); }
.vis-chips { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 10px; }
.vis-chip { display: flex; flex-direction: column; gap: 2px; padding: 0 0 10px; overflow: hidden; text-align: left; cursor: pointer; color: inherit; border: 1px solid var(--light-border-default); border-radius: 8px; background: var(--light-bg-elevated); }
.brand-vis .vis-chip { font-size: 14px; }
.vis-chip > span { height: 56px; margin-bottom: 8px; border-bottom: 1px solid var(--light-border-subtle); }
.vis-chip b, .vis-chip code, .vis-chip small { padding: 0 12px; font-size: 13px; }
.vis-chip code { font-family: var(--font-mono); }
.vis-chip small { color: var(--light-text-secondary); }
.vis-dot { display: inline-block; width: 20px; height: 20px; margin-right: 8px; vertical-align: -5px; border: 1px solid var(--light-border-default); border-radius: 4px; }
.vis-code { font-family: var(--font-mono); font-size: 13px; }
.vis-bios { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 14px; }
.vis-bios > div { padding: 14px; border: 1px solid var(--light-border-subtle); border-radius: 8px; background: var(--light-bg-elevated); }
.vis-bios p { margin: 6px 0 12px; font-size: 13px; line-height: 1.7; white-space: pre-line; color: var(--light-text-secondary); }
.vis-note { margin: 8px 0 0; font-size: 13px; line-height: 1.7; color: var(--light-text-secondary); }
.vis-lead { margin: 4px 0 16px; font-size: 14px; line-height: 1.7; color: var(--light-text-secondary); }
.vis-warn { margin: 8px 0 0; font-size: 13px; line-height: 1.7; color: var(--semantic-warning-text); }
.vis-actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 16px; }
.vis-actions .el-button + .el-button { margin-left: 0; }

.vis-slate-layout { display: grid; grid-template-columns: minmax(0, 340px) minmax(0, 1fr); gap: 28px; align-items: start; }
.vis-slate-preview { border: 1px solid var(--light-border-default); line-height: 0; }
.vis-slate-preview :deep(svg) { width: 100%; height: auto; }
.vis-slate-side { max-width: 620px; }
.vis-slate-types { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 10px; }
.vis-slate-type {
  display: flex; flex-direction: column; gap: 6px; align-items: stretch; padding: 4px 4px 8px; cursor: pointer;
  border: 2px solid transparent; border-radius: 6px; background: transparent; color: inherit; text-align: center;
}
.brand-vis .vis-slate-type { font-size: 13px; }
.vis-slate-type.on { border-color: var(--gold-700); font-weight: 600; }
.vis-slate-thumb { line-height: 0; border: 1px solid var(--light-border-default); }
.vis-slate-thumb :deep(svg) { width: 100%; height: auto; }
.vis-field { margin-top: 14px; }
.vis-field label { display: block; margin-bottom: 6px; font-size: 13px; font-weight: 600; }

.vis-schemes { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 14px; }
.vis-scheme {
  display: inline-flex; align-items: center; gap: 8px; min-height: 40px; padding: 4px 14px 4px 6px; cursor: pointer;
  border: 1px solid var(--light-border-default); border-radius: 6px; background: var(--light-bg-elevated); color: inherit;
}
.brand-vis .vis-scheme { font-size: 13px; }
.vis-series { padding: 4px 16px; }
.vis-scheme.on { border-color: var(--gold-700); box-shadow: inset 0 0 0 1px var(--gold-700); font-weight: 600; }
.vis-scheme-dot { width: 28px; height: 28px; border-radius: 4px; border: 1px solid var(--light-border-default); display: grid; place-items: center; font-size: 12px; }

.vis-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 14px; }
.vis-card { border: 1px solid var(--light-border-subtle); border-radius: 8px; overflow: hidden; background: var(--light-bg-elevated); }
.vis-logo-stage { height: 150px; padding: 24px; box-sizing: border-box; border-bottom: 1px solid var(--light-border-subtle); }
.vis-logo-stage :deep(svg) { width: 100%; height: 100%; display: block; }
.vis-swatch { height: 84px; border-bottom: 1px solid var(--light-border-subtle); }
.vis-card-body { padding: 12px 14px 14px; font-size: 14px; }
.vis-card-body p { margin: 4px 0 10px; font-size: 13px; line-height: 1.6; color: var(--light-text-secondary); }
.vis-share { margin-left: 8px; font-size: 13px; font-weight: 400; color: var(--light-text-secondary); }
.vis-card-body .vis-code { font-family: var(--font-mono); }

.vis-rules { margin: 0; display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 16px 28px; }
.vis-rules dt { font-size: 14px; font-weight: 600; }
.vis-rules dd { margin: 4px 0 0; font-size: 14px; line-height: 1.7; color: var(--light-text-secondary); }
.vis-forbids { margin: 0; padding: 0; list-style: none; display: flex; flex-wrap: wrap; gap: 8px; }
.vis-forbids li { padding: 6px 12px; border-radius: 4px; font-size: 13px; background: var(--semantic-error-bg); color: var(--semantic-error-text); }

.vis-ratio { display: flex; height: 28px; margin-bottom: 14px; border: 1px solid var(--light-border-default); }
.vis-ratio span { flex-basis: 0; }
.vis-pairs { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 8px; }
.vis-pairs div { display: flex; flex-direction: column; gap: 2px; padding: 12px 14px; font-size: 13px; border: 1px solid var(--light-border-default); }
.vis-pairs b { font-size: 15px; }
.vis-fonts > div { display: grid; grid-template-columns: 200px minmax(0, 1fr); gap: 16px; align-items: center; padding: 12px 0; border-bottom: 1px solid var(--light-border-subtle); }
.vis-fonts b { font-size: 14px; }
.vis-fonts p { margin: 2px 0 0; font-size: 13px; color: var(--light-text-secondary); }
.vis-fonts span { font-size: 28px; line-height: 1.3; overflow-wrap: anywhere; }

.vis-table-wrap { overflow-x: auto; }
.vis-table { width: 100%; min-width: 560px; border-collapse: collapse; font-size: 14px; line-height: 1.6; }
.vis-table th, .vis-table td { padding: 10px 14px 10px 0; text-align: left; vertical-align: top; border-bottom: 1px solid var(--light-border-subtle); }
.vis-table th { font-weight: 600; }

.vis-checks { display: flex; flex-direction: column; }
.vis-check { height: auto; margin: 0; padding: 12px 0; align-items: flex-start; white-space: normal; border-bottom: 1px solid var(--light-border-subtle); }
.vis-check :deep(.el-checkbox__label) { display: flex; flex-direction: column; gap: 2px; line-height: 1.6; color: var(--light-text-secondary); }
.vis-check b { color: var(--light-text-primary); }

@media (max-width: 760px) {
  .brand-vis { padding: 12px; }
  .vis-brand { flex-direction: column; align-items: flex-start; gap: 8px; padding: 12px; position: relative; }
  .vis-brand-logo { width: 44px; }
  .vis-brand-logo :deep(svg) { height: 40px; }
  .brand-vis .vis-brand-text b { font-size: 16px; }
  .vis-brand-on { position: absolute; top: 12px; right: 12px; }
  .vis-slate-layout { grid-template-columns: minmax(0, 1fr); gap: 16px; }
  .vis-slate-preview { max-width: 260px; margin: 0 auto; }
  .vis-slate-types { gap: 4px; }
  .vis-fonts > div { grid-template-columns: minmax(0, 1fr); gap: 6px; }
  .vis-fonts span { font-size: 24px; }
}
@media (prefers-reduced-motion: reduce) { .vis-brand { transition: none; } }
</style>
