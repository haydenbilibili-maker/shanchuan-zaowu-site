<template>
  <!-- 山海造物标志 S 版（小尺寸实心晶体）；夜墨底、平面黄铜，铺满外层并继承其圆角 -->
  <svg class="brand-glyph" viewBox="20 20 200 200" aria-hidden="true" focusable="false" :style="{ background: ui.ground, color: ui.accent }">
    <path :d="SHANHAI_PATHS.markS" fill="currentColor" fill-rule="evenodd" />
  </svg>
</template>

<script setup>
import { SHANHAI_PATHS } from '../brandVi/logoPaths.js'
import { getBrand } from '../brandVi/brands.js'

const { ui } = getBrand('shanhai')
</script>

<style scoped>
.brand-glyph {
  display: block; width: 100%; height: 100%; padding: 13%; box-sizing: border-box;
  border-radius: inherit;
}
</style>
