<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import BaseButton from '@/components/base/BaseButton.vue'
import BaseModal from '@/components/base/BaseModal.vue'
import BaseTable from '@/components/base/BaseTable.vue'
import { reportService, type StockReportRow } from '@/services/reportService'
import { productService } from '@/services/productService'
import { fetchAllPages } from '@/utils/pagination'
import { formatQuantity } from '@/utils/quantity'

import type { TableColumn } from '@/types'

const props = defineProps<{ status: 'OUT' | 'LOW' | null }>()
defineEmits<{ close: [] }>()
const { t, locale } = useI18n()
const rows = ref<StockReportRow[]>([])
const loading = ref(true)
const failed = ref(false)
const columns = computed<TableColumn<StockReportRow>[]>(() => [
  { key: 'nameKm', label: t('reports.columns.nameKm') },
  { key: 'locationName', label: t('reports.location') },
  { key: 'quantity', label: t('reports.columns.quantity') },
])

let requestId = 0
async function load() {
  const current = ++requestId
  if (!props.status) return
  loading.value = true
  failed.value = false
  try {
    // Dashboard counts exclude inactive products. The stock report also includes
    // inactive products with units left, so apply the same eligibility rule here.
    const [report, products] = await Promise.all([
      reportService.stock(),
      fetchAllPages((query) => productService.list({ ...query, isActive: true })),
    ])
    if (current !== requestId) return
    const active = new Set(products.map((product) => product.id))
    rows.value = report.rows.filter(
      (row) => row.status === props.status && active.has(row.productId),
    )
  } catch {
    if (current === requestId) failed.value = true
  } finally {
    if (current === requestId) loading.value = false
  }
}
watch(() => props.status, load)
</script>
<template>
  <BaseModal
    :open="!!status"
    :title="t(status === 'OUT' ? 'dashboard.outOfStock' : 'dashboard.lowStockLabel')"
    @update:open="$emit('close')"
  >
    <div v-if="failed" role="alert">
      {{ t('reports.loadFailed') }}
      <BaseButton variant="ghost" @click="load">{{ t('dashboard.retry') }}</BaseButton>
    </div>
    <BaseTable v-else :columns="columns" :rows="rows" :loading="loading" row-key="id" flush>
      <template #cell-nameKm="{ row }">{{
        locale === 'km' ? row.nameKm : row.nameEn || row.nameKm
      }}</template>
      <template #cell-locationName="{ row }">{{
        ['WH_A', 'WH_B', 'SHOP_C'].includes(row.locationCode)
          ? t(`dashboard.locations.${row.locationCode}`)
          : row.locationName
      }}</template>
      <template #cell-quantity="{ row }">{{ formatQuantity(row.quantity) }}</template>
    </BaseTable>
  </BaseModal>
</template>
