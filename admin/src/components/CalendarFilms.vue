<template>
  <el-card v-loading="loading" class="films-card">
    <h3>博物日历 · 一分钟影片</h3>
    <p class="hint">
      影片发到本馆视频号后，在「视频号助手 › 动态管理」复制每条视频的 ID，贴到这里。小程序的博物日历会在当天放出这一集，提前登记也不会提前播。
    </p>
    <el-input
      v-model="text"
      type="textarea"
      :rows="6"
      placeholder="一行一集，日期和视频 ID 中间空一格，例如：&#10;1月1日 export/UzFf…&#10;1月2日 export/UzFf…"
    />
    <p v-for="e in parsed.errors" :key="e" class="err">{{ e }}</p>
    <p class="hint">只写日期、不写视频 ID，就是撤下那一天。</p>
    <el-button type="primary" :loading="saving" :disabled="!parsed.items.length || !!parsed.errors.length" @click="save">
      保存{{ parsed.items.length ? ` ${parsed.items.length} 天` : '' }}
    </el-button>
    <el-button :loading="loading" @click="load">刷新</el-button>

    <p v-if="loadError" class="err">{{ loadError }}</p>
    <el-table v-else :data="list" size="small" max-height="420" class="films-table" empty-text="还没有登记影片">
      <el-table-column label="日期" width="120">
        <template #default="{ row }">{{ dayText(row.mmdd) }}</template>
      </el-table-column>
      <el-table-column label="视频 ID" prop="feedId" show-overflow-tooltip />
    </el-table>
  </el-card>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { callCloudFunction } from '../cloud'
import { dayText, parseFilmLines } from '../utils/calendarFilms'

const FN = 'manageCalendarFilms'
const text = ref('')
const list = ref([])
const loading = ref(false)
const saving = ref(false)
const loadError = ref('')
const parsed = computed(() => parseFilmLines(text.value))

async function call(data) {
  const res = await callCloudFunction(FN, data)
  if (!res || res.success !== true) throw new Error((res && res.msg) || '没有连上云端')
  return res.data || {}
}

async function load() {
  loading.value = true
  loadError.value = ''
  try {
    list.value = (await call({ action: 'list' })).list || []
  } catch (e) {
    loadError.value = `没有读到已登记的影片：${e.message || e}。请确认云函数 ${FN} 已部署。`
  } finally {
    loading.value = false
  }
}

async function save() {
  saving.value = true
  try {
    const { changed } = await call({ action: 'save', items: parsed.value.items })
    ElMessage.success(changed ? `已保存 ${changed} 天` : '和已登记的一样，没有改动')
    text.value = ''
    await load()
  } catch (e) {
    ElMessage.error(`保存失败：${e.message || e}`)
  } finally {
    saving.value = false
  }
}

onMounted(load)
</script>

<style scoped>
.films-card {
  max-width: 720px;
  margin-top: 16px;
  border-radius: 12px;
}
.films-card h3 {
  margin: 0 0 8px;
  font-size: 16px;
}
.hint {
  margin: 8px 0;
  font-size: 12px;
  color: #6b6560;
  line-height: 1.6;
}
.err {
  margin: 8px 0;
  font-size: 12px;
  color: #b04535;
}
.films-table {
  margin-top: 16px;
}
</style>
