<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import BaseTable from '@/components/base/BaseTable.vue'
import BaseButton from '@/components/base/BaseButton.vue'
import { reportService, type DebtReportRow } from '@/services/reportService'
import { formatMoney } from '@/utils/formatMoney'
const { t, locale } = useI18n()
const rows = ref<DebtReportRow[]>([])
const loading = ref(true)
const failed = ref(false)
const columns = computed(() => [
  { key: 'name' as const, label: t('dashboard.customer') },
  { key: 'code' as const, label: t('reports.columns.code') },
  { key: 'balanceUsd' as const, label: t('dashboard.currentBalance'), align: 'right' as const },
])
async function load() {
  loading.value = true
  failed.value = false
  try {
    rows.value = (await reportService.debts({})).rows.filter((row) => row.balanceUsd !== '0.00')
  } catch {
    failed.value = true
  } finally {
    loading.value = false
  }
}
onMounted(load)
</script>
<template>
  <section class="space-y-4">
    <h1 class="text-2xl font-bold">{{ t('dashboard.customerDebts') }}</h1>
    <p class="text-sm text-slate-500">{{ t('dashboard.currentBalance') }}</p>
    <div v-if="failed">
      <p role="alert">{{ t('reports.loadFailed') }}</p>
      <BaseButton variant="secondary" @click="load">{{ t('dashboard.retry') }}</BaseButton>
    </div>
    <BaseTable v-else :columns="columns" :rows="rows" :loading="loading" row-key="id">
      <template #cell-name="{ row }"
        ><RouterLink
          :to="{ name: 'memberDetail', params: { id: row.id } }"
          class="text-blue-600 hover:underline"
          >{{ row.name }}</RouterLink
        ></template
      >
      <template #cell-balanceUsd="{ value }">{{ formatMoney(String(value), { locale }) }}</template>
      <template #empty>{{ t('dashboard.noDebts') }}</template>
    </BaseTable>
  </section>
</template>
