<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import BaseButton from '@/components/base/BaseButton.vue'
import BaseSelect from '@/components/base/BaseSelect.vue'
import BaseTable from '@/components/base/BaseTable.vue'
import { useToast } from '@/composables/useToast'
import { reportService, type DateRange, type MemberLevelSummary } from '@/services/reportService'
import { saveFile } from '@/utils/download'
import { formatDate } from '@/utils/formatDate'
import { formatMoney } from '@/utils/formatMoney'
import type { TableColumn } from '@/types'

type Kind = 'sales' | 'profit' | 'stock' | 'debts' | 'members'
const { t, locale } = useI18n()
const toast = useToast()
const tabs: Kind[] = ['sales', 'profit', 'stock', 'debts', 'members']
const route = useRoute()
const active = ref<Kind>(
  route?.query.tab === 'profit' ? 'profit' : route?.query.tab === 'debts' ? 'debts' : 'sales',
)
const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Phnom_Penh' })
const queryDate = (value: unknown, fallback: string) =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : fallback
const from = ref(queryDate(route?.query.from, today.slice(0, 7) + '-01'))
const to = ref(queryDate(route?.query.to, today))
const groupBy = ref<'day' | 'month'>('day')
const locationId = ref('')
const locations = ref<Array<{ id: string; code: string; name: string }>>([])
const rows = ref<Array<Record<string, unknown>>>([])
const memberLevels = ref<MemberLevelSummary[]>([])
const loading = ref(false)
const loadError = ref(false)
const dateRangeError = computed(() => Boolean(from.value && to.value && from.value > to.value))
const columns = computed<TableColumn<Record<string, unknown>>[]>(() => {
  const keys: Record<Kind, string[]> = {
    sales: ['period', 'salesCount', 'salesUsd', 'paidUsd', 'creditUsd'],
    profit: ['period', 'salesUsd', 'costUsd', 'profitUsd'],
    stock: [
      'locationCode',
      'code',
      locale.value === 'km' ? 'nameKm' : 'nameEn',
      'quantity',
      'status',
    ],
    debts: ['code', 'name', 'balanceUsd', 'creditUsd', 'repaidUsd'],
    members: ['code', 'name', 'level', 'salesCount', 'spendUsd'],
  }
  return keys[active.value].map((key) => ({
    key,
    label: t(`reports.columns.${key}`),
    align: [
      'salesCount',
      'salesUsd',
      'paidUsd',
      'creditUsd',
      'costUsd',
      'profitUsd',
      'quantity',
      'balanceUsd',
      'repaidUsd',
      'spendUsd',
    ].includes(key)
      ? 'right'
      : 'left',
  }))
})
const levelColumns = computed<TableColumn<Record<string, unknown>>[]>(() => [
  { key: 'level', label: t('reports.columns.level') },
  { key: 'memberCount', label: t('reports.columns.memberCount'), align: 'right' },
  { key: 'spendUsd', label: t('reports.columns.spendUsd'), align: 'right' },
])
const dateQuery = computed<DateRange>(() => ({ from: from.value, to: to.value }))
function formatReportMoney(value: string) {
  return formatMoney(value, { locale: locale.value === 'km' ? 'km-KH' : 'en-US' })
}
const displayPeriod = (period: string) =>
  locale.value === 'km' && /^\d{4}-\d{2}-\d{2}$/.test(period)
    ? formatDate(period, 'date', 'en-GB')
    : period
const chartRows = computed(() => {
  if (active.value !== 'sales' && active.value !== 'profit') return []
  const amountKey = active.value === 'sales' ? 'salesUsd' : 'profitUsd'
  const max = Math.max(0, ...rows.value.map((row) => Number(row[amountKey] ?? 0)))
  return rows.value.map((row) => ({
    period: String(row.period ?? ''),
    amount: String(row[amountKey] ?? '0'),
    width: max > 0 ? (Number(row[amountKey] ?? 0) / max) * 100 : 0,
  }))
})
const displayRows = computed(() =>
  rows.value.map((row, index) => {
    const formatted = { ...row }
    if (typeof row.period === 'string') formatted.period = displayPeriod(row.period)
    if (formatted.nameEn == null && formatted.nameKm != null) {
      formatted.nameEn = formatted.nameKm
    }
    for (const key of [
      'salesUsd',
      'paidUsd',
      'creditUsd',
      'costUsd',
      'profitUsd',
      'balanceUsd',
      'repaidUsd',
      'spendUsd',
    ]) {
      if (formatted[key] !== undefined) formatted[key] = formatReportMoney(String(formatted[key]))
    }
    if (typeof formatted.status === 'string') {
      formatted.status = t(`reports.stockStatus.${formatted.status}`)
    }
    if (typeof formatted.level === 'string') {
      formatted.level = t(`reports.memberLevels.${formatted.level}`)
    }
    return { ...formatted, id: String(row.id ?? row.period ?? `${active.value}-${index}`) }
  }),
)
const displayLevelRows = computed(() =>
  memberLevels.value.map((row) => ({
    ...row,
    id: row.level ?? 'unassigned',
    level: row.level ? t(`reports.memberLevels.${row.level}`) : t('reports.unassigned'),
    spendUsd: formatReportMoney(row.spendUsd),
  })),
)
async function load() {
  if (dateRangeError.value) {
    rows.value = []
    memberLevels.value = []
    return
  }
  loading.value = true
  loadError.value = false
  rows.value = []
  memberLevels.value = []
  try {
    if (active.value === 'members') {
      const result = await reportService.members(dateQuery.value)
      rows.value = result.topSpenders as unknown as Array<Record<string, unknown>>
      memberLevels.value = result.byLevel
      return
    }
    const result =
      active.value === 'sales'
        ? await reportService.sales({ ...dateQuery.value, groupBy: groupBy.value })
        : active.value === 'profit'
          ? await reportService.profit({ ...dateQuery.value, groupBy: groupBy.value })
          : active.value === 'stock'
            ? await reportService.stock(locationId.value || undefined)
            : active.value === 'debts'
              ? await reportService.debts(dateQuery.value)
              : await reportService.members(dateQuery.value)
    rows.value = result.rows as unknown as Array<Record<string, unknown>>
  } catch {
    loadError.value = true
    toast.error(t('reports.loadFailed'))
  } finally {
    loading.value = false
  }
}
async function exportCsv() {
  if (dateRangeError.value) return
  try {
    saveFile(
      await reportService.export(active.value, {
        ...dateQuery.value,
        groupBy: groupBy.value,
        locationId: locationId.value || undefined,
      }),
      `reports-${active.value}.csv`,
    )
  } catch {
    toast.error(t('reports.exportFailed'))
  }
}
watch([active, from, to, groupBy, locationId], load)
onMounted(async () => {
  try {
    locations.value = (
      await (await import('@/services/locationService')).locationService.list()
    ).filter((location) => location.code !== 'IN_TRANSIT')
  } catch {}
  await load()
})
</script>
<template>
  <section class="space-y-5 p-6">
    <header class="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 class="text-2xl font-semibold text-slate-900">{{ t('reports.title') }}</h1>
        <p class="mt-1 text-sm text-slate-500">{{ t('reports.subtitle') }}</p>
      </div>
      <BaseButton variant="secondary" @click="exportCsv">{{ t('reports.exportCsv') }}</BaseButton>
    </header>
    <nav class="flex flex-wrap gap-2" :aria-label="t('reports.title')">
      <BaseButton
        v-for="tab in tabs"
        :key="tab"
        size="sm"
        :variant="active === tab ? 'primary' : 'secondary'"
        @click="active = tab"
        >{{ t(`reports.tabs.${tab}`) }}</BaseButton
      >
    </nav>
    <div class="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-4">
      <label v-if="active !== 'stock'" class="flex flex-col gap-1 text-sm text-slate-600"
        >{{ t('reports.from')
        }}<input
          v-model="from"
          type="date"
          class="min-h-11 rounded-lg border border-slate-300 px-3 text-slate-900"
      /></label>
      <label v-if="active !== 'stock'" class="flex flex-col gap-1 text-sm text-slate-600"
        >{{ t('reports.to')
        }}<input
          v-model="to"
          type="date"
          class="min-h-11 rounded-lg border border-slate-300 px-3 text-slate-900"
      /></label>
      <BaseSelect
        v-if="active === 'sales' || active === 'profit'"
        v-model="groupBy"
        :label="t('reports.groupBy')"
        ><option value="day">{{ t('reports.day') }}</option>
        <option value="month">{{ t('reports.month') }}</option></BaseSelect
      >
      <BaseSelect v-if="active === 'stock'" v-model="locationId" :label="t('reports.location')"
        ><option value="">{{ t('reports.allLocations') }}</option>
        <option v-for="loc in locations" :key="loc.id" :value="loc.id">
          {{ loc.code }}
        </option></BaseSelect
      >
    </div>
    <p v-if="dateRangeError" role="alert" class="text-sm text-red-700">
      {{ t('reports.invalidRange') }}
    </p>
    <p v-if="loadError" role="alert" class="text-sm text-red-700">
      {{ t('reports.loadFailed') }}
    </p>
    <article
      v-if="active === 'sales' || active === 'profit'"
      class="rounded-xl border border-slate-200 bg-white p-4"
      :aria-label="t(`reports.tabs.${active}`)"
      role="img"
    >
      <h2 class="mb-3 font-semibold">{{ t('reports.chartTitle') }}</h2>
      <p v-if="loading" class="py-6 text-center text-sm text-slate-500">
        {{ t('common.loading') }}
      </p>
      <p v-else-if="!chartRows.length" class="py-6 text-center text-sm text-slate-500">
        {{ t('common.noData') }}
      </p>
      <div v-else class="space-y-2" :aria-label="t(`reports.tabs.${active}`)">
        <div
          v-for="bar in chartRows"
          :key="bar.period"
          class="grid grid-cols-[8rem_1fr_auto] items-center gap-3 text-sm"
        >
          <span class="truncate text-slate-600">{{ displayPeriod(bar.period) }}</span>
          <span class="h-3 overflow-hidden rounded-full bg-slate-100">
            <span
              class="block h-full rounded-full bg-brand-600"
              :style="{ width: `${bar.width}%` }"
            />
          </span>
          <span class="tabular-nums text-slate-700">{{ formatReportMoney(bar.amount) }}</span>
        </div>
      </div>
    </article>
    <article v-if="active === 'members'" class="rounded-xl border border-slate-200 bg-white p-4">
      <h2 class="mb-3 font-semibold">{{ t('reports.byLevel') }}</h2>
      <BaseTable
        :columns="levelColumns"
        :rows="displayLevelRows"
        :loading="loading"
        row-key="id"
        flush
      />
    </article>
    <h2 v-if="active === 'members'" class="font-semibold text-slate-800">
      {{ t('reports.topSpenders') }}
    </h2>
    <BaseTable :columns="columns" :rows="displayRows" :loading="loading" row-key="id" flush />
  </section>
</template>
