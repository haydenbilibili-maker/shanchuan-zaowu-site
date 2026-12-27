<template>
  <section class="bva">
    <h3 v-if="title" class="bva-h3">
      {{ title }}
      <el-tag v-if="status" :type="STATUS[status].type" size="small">{{ STATUS[status].label }}</el-tag>
    </h3>
    <p v-if="note" class="bva-note">{{ note }}</p>
    <div class="bva-grid">
      <article v-for="a in items" :key="a.id" class="bva-card" :class="{ wide: a.wide }">
        <video v-if="playing === a.id" class="bva-media" :src="a.video" :poster="a.preview" controls autoplay loop playsinline></video>
        <div v-else class="bva-stage" :style="a.bg ? { background: a.bg } : undefined">
          <img :src="a.preview" :alt="a.name" loading="lazy" />
          <button v-if="a.video" type="button" class="bva-play" :aria-label="`播放${a.name}`" @click="playing = a.id">播放</button>
        </div>
        <div class="bva-body">
          <b>{{ a.name }}</b>
          <p>{{ a.note }}</p>
          <div class="bva-files">
            <a v-for="f in a.files" :key="f.filename" :href="f.url" :download="f.filename" :aria-label="`下载 ${f.filename}`">{{ f.label }}</a>
          </div>
        </div>
      </article>
    </div>
  </section>
</template>

<script setup>
/** 品牌 VIS 的素材卡片组：预览、播放、下载。数据来自 brandVi/library.js */
import { ref } from 'vue'
import { STATUS } from '../brandVi/library.js'

defineProps({
  title: { type: String, default: '' },
  note: { type: String, default: '' },
  status: { type: String, default: '' },
  items: { type: Array, required: true }
})
const playing = ref('')
</script>

<style scoped>
.bva-h3 { display: flex; align-items: center; gap: 8px; margin: 28px 0 8px; font-size: 16px; font-weight: 600; }
.bva-note { margin: 0 0 12px; font-size: 13px; line-height: 1.7; color: var(--light-text-secondary); }
.bva-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 14px; }
.bva-card { display: flex; flex-direction: column; border: 1px solid var(--light-border-subtle); border-radius: 8px; overflow: hidden; background: var(--light-bg-elevated); }
.bva-card.wide { grid-column: span 2; }
.bva-stage { position: relative; height: 240px; padding: 12px; box-sizing: border-box; background: var(--light-bg-secondary); border-bottom: 1px solid var(--light-border-subtle); }
.bva-stage img { width: 100%; height: 100%; object-fit: contain; display: block; }
.bva-media { width: 100%; height: 240px; background: var(--light-text-primary); display: block; }
.bva-play { position: absolute; right: 10px; bottom: 10px; min-height: 36px; padding: 0 14px; border: 0; border-radius: 6px; background: var(--light-text-primary); color: var(--light-bg-primary); font: inherit; font-size: 13px; cursor: pointer; }
.bva-play:focus-visible, .bva-files a:focus-visible { outline: 3px solid var(--gold-500); outline-offset: 2px; }
.bva-body { display: flex; flex-direction: column; flex: 1; padding: 12px 14px 14px; font-size: 14px; }
.bva-body p { margin: 4px 0 12px; font-size: 13px; line-height: 1.6; color: var(--light-text-secondary); }
.bva-files { display: flex; flex-wrap: wrap; gap: 8px; margin-top: auto; }
.bva-files a { display: inline-flex; align-items: center; min-height: 32px; padding: 0 12px; border: 1px solid var(--light-border-default); border-radius: 4px; font-size: 13px; color: var(--light-text-primary); text-decoration: none; }
.bva-files a:hover { border-color: var(--gold-700); }
@media (max-width: 760px) {
  .bva-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
  .bva-stage, .bva-media { height: 190px; }
  .bva-body { padding: 10px; }
  .bva-files a { min-height: 40px; }
}
</style>
