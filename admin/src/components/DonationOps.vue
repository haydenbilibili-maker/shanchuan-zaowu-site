<template>
  <div v-loading="loading" class="donation">
    <div class="bar">
      <el-select v-model="year" style="width: 140px" @change="reload">
        <el-option v-for="y in years" :key="y" :label="y ? `${y} 年度` : '历年累计'" :value="y" />
      </el-select>
      <el-button @click="reload(true)">刷新</el-button>
      <el-button :loading="exporting" :disabled="!data" @click="exportCsv">导出每位顾客应捐</el-button>
    </div>
    <p v-if="error" class="err">{{ error }}</p>

    <template v-if="data">
      <div class="cards">
        <div class="card"><span>应捐合计</span><b>¥{{ yuan(data.total.pledgeFen) }}</b></div>
        <div class="card"><span>小程序净实付</span><b>¥{{ yuan(data.total.netFen) }}</b></div>
        <div class="card"><span>已登记捐款</span><b>¥{{ yuan(data.donatedFen) }}</b></div>
        <div class="card"><span>{{ gap > 0 ? '还差' : '已多捐' }}</span><b>¥{{ yuan(Math.abs(gap)) }}</b></div>
      </div>
      <p class="hint">
        只算小程序订单：扣券后、含运费，退款扣回；{{ data.total.orderCount }} 笔，{{ data.customerCount }} 位顾客。
        总览的「应捐 1%」也按小程序实付算，但退款按退款日期扣，跨期时会有差额。
        <template v-if="data.unowned">有 {{ data.unowned.orderCount }} 笔认不出顾客，应捐 ¥{{ yuan(data.unowned.pledgeFen) }}，已计入合计。</template>
        <template v-if="data.capped">订单太多，没有全部读完，合计偏少。</template>
      </p>

      <h3>捐款登记</h3>
      <p class="hint">登记捐款、上传证明和发私信在小程序「超管工作台 › 1% 捐赠」里操作。</p>
      <el-table :data="data.donations" size="small" empty-text="还没有登记捐款">
        <el-table-column label="年度" prop="year" width="80" />
        <el-table-column label="受捐机构" prop="recipient" min-width="180" />
        <el-table-column label="金额" width="130" align="right">
          <template #default="{ row }">¥{{ yuan(row.amountFen) }}</template>
        </el-table-column>
        <el-table-column label="捐出日期" prop="paidDate" width="110" />
        <el-table-column label="证明" width="110">
          <template #default="{ row }">
            <el-image
              v-if="row.proofs.length"
              class="proof"
              :src="row.proofs[0].url"
              :preview-src-list="row.proofs.map((p) => p.url).filter(Boolean)"
              fit="cover"
              preview-teleported
            />
            <span class="hint"> {{ row.proofs.length }} 张</span>
          </template>
        </el-table-column>
        <el-table-column label="在捐赠页展示" width="120">
          <template #default="{ row }">
            <el-switch :model-value="row.showOnPage" :loading="toggling === row.id" @change="(v) => setShow(row, v)" />
          </template>
        </el-table-column>
        <el-table-column label="私信" width="130">
          <template #default="{ row }">{{ letterText(row) }}</template>
        </el-table-column>
      </el-table>

      <h3>每位顾客应捐</h3>
      <el-input v-model="keyword" class="search" placeholder="昵称或手机号，回车查找" clearable @keyup.enter="loadCustomers(1)" @clear="loadCustomers(1)" />
      <el-table :data="customers" size="small" empty-text="没有符合的顾客">
        <el-table-column label="顾客" prop="name" min-width="140" />
        <el-table-column label="手机" prop="phone" width="130" />
        <el-table-column label="订单" prop="orderCount" width="80" align="right" />
        <el-table-column label="净实付" width="140" align="right">
          <template #default="{ row }">¥{{ yuan(row.netFen) }}</template>
        </el-table-column>
        <el-table-column label="应捐 1%" width="130" align="right">
          <template #default="{ row }">¥{{ yuan(row.pledgeFen) }}</template>
        </el-table-column>
      </el-table>
      <el-pagination
        class="pager"
        layout="total, prev, pager, next"
        :total="customerTotal"
        :page-size="PAGE_SIZE"
        :current-page="page"
        @current-change="loadCustomers"
      />
    </template>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { callCloudFunction } from '../cloud'
import { donationCsv, yuan } from '../utils/donationOps'

const FN = 'manageDonations'
const PAGE_SIZE = 50
const year = ref(null)
const years = ref([])
const data = ref(null)
const customers = ref([])
const customerTotal = ref(0)
const page = ref(1)
const keyword = ref('')
const loading = ref(false)
const exporting = ref(false)
const toggling = ref('')
const error = ref('')
const gap = computed(() => (data.value ? data.value.total.pledgeFen - data.value.donatedFen : 0))
let customerSeq = 0
let overviewSeq = 0

async function call(payload) {
  const res = await callCloudFunction(FN, payload)
  if (!res || res.success !== true) throw new Error((res && res.msg) || '没有连上云端')
  return res.data || {}
}

function letterText(row) {
  if (row.letterDone) return `已发 ${row.letterSent} 位`
  if (row.letterStarted) return `发了 ${row.letterSent} 位，未完`
  return row.sendLetter ? '还没发' : '不发'
}

async function reload(fresh) {
  const seq = ++overviewSeq
  loading.value = true
  error.value = ''
  try {
    const d = await call({ action: 'overview', year: year.value, fresh: fresh === true })
    if (seq !== overviewSeq) return
    data.value = d
    year.value = d.year
    years.value = d.years.concat(0)
    await loadCustomers(1)
  } catch (e) {
    if (seq === overviewSeq) error.value = `没有读到捐赠数据：${e.message || e}。请确认云函数 ${FN} 已部署。`
  } finally {
    if (seq === overviewSeq) loading.value = false
  }
}

async function loadCustomers(p) {
  const seq = ++customerSeq
  try {
    const d = await call({ action: 'customers', year: year.value, page: p, pageSize: PAGE_SIZE, keyword: keyword.value })
    if (seq !== customerSeq) return
    page.value = p
    customers.value = d.list
    customerTotal.value = d.total
  } catch (e) {
    if (seq === customerSeq) ElMessage.error(`顾客名单没有读到：${e.message || e}`)
  }
}

async function setShow(row, show) {
  toggling.value = row.id
  try {
    await call({ action: 'setShow', id: row.id, show })
    row.showOnPage = show
    ElMessage.success(show ? '已在捐赠页展示' : '已从捐赠页撤下')
  } catch (e) {
    ElMessage.error(`开关没有改成：${e.message || e}`)
  } finally {
    toggling.value = ''
  }
}

async function exportCsv() {
  exporting.value = true
  try {
    const rows = []
    for (let p = 1; ; p += 1) {
      const d = await call({ action: 'customers', year: year.value, page: p, pageSize: 200 })
      rows.push(...d.list)
      if (!d.list.length || rows.length >= d.total) break
    }
    const url = URL.createObjectURL(new Blob([donationCsv(rows)], { type: 'text/csv;charset=utf-8' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `每位顾客应捐_${year.value || '累计'}.csv`
    a.click()
    URL.revokeObjectURL(url)
  } catch (e) {
    ElMessage.error(`导出失败：${e.message || e}`)
  } finally {
    exporting.value = false
  }
}

onMounted(() => reload())
</script>

<style scoped>
.bar {
  display: flex;
  gap: 8px;
}
.cards {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
  gap: 12px;
  margin-top: 16px;
}
.card {
  padding: 16px;
  border: 1px solid var(--el-border-color-light);
  border-radius: 12px;
}
.card span {
  display: block;
  font-size: 12px;
  color: #6b6560;
}
.card b {
  display: block;
  margin-top: 6px;
  font-size: 20px;
  font-variant-numeric: tabular-nums;
}
h3 {
  margin: 24px 0 8px;
  font-size: 16px;
}
.hint {
  font-size: 12px;
  line-height: 1.6;
  color: #6b6560;
}
.err {
  font-size: 13px;
  color: #b04535;
}
.proof {
  width: 40px;
  height: 40px;
  border-radius: 6px;
  vertical-align: middle;
}
.search {
  width: 260px;
  margin-bottom: 8px;
}
.pager {
  margin-top: 12px;
}
</style>
