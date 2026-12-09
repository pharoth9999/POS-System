<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import BaseButton from '@/components/base/BaseButton.vue'
import BaseIcon from '@/components/base/BaseIcon.vue'
import BaseInput from '@/components/base/BaseInput.vue'
import BaseModal from '@/components/base/BaseModal.vue'
import BasePagination from '@/components/base/BasePagination.vue'
import BaseSearchInput from '@/components/base/BaseSearchInput.vue'
import BaseSelect from '@/components/base/BaseSelect.vue'
import BaseTable from '@/components/base/BaseTable.vue'
import { useToast } from '@/composables/useToast'
import { useSettingsStore } from '@/stores/settingsStore'
import type { DemoStockInLine, DemoStockInRequest, DemoStockItem, DemoStockLocation, TableColumn } from '@/types'
import { stockService } from '@/services/stockService'
import { formatDate } from '@/utils/formatDate'
import { formatMoney } from '@/utils/formatMoney'
import { formatQuantity, isQuantity, quantityGreaterThan } from '@/utils/quantity'

type StockRow = DemoStockItem & { status: string; actions: string }
type Dialog = 'stockIn' | 'stockOut' | null

const { t } = useI18n()
const settings = useSettingsStore()
const toast = useToast()
const locations = ref<DemoStockLocation[]>([])
const items = ref<DemoStockItem[]>([])
const locationId = ref('')
const search = ref('')
const category = ref('')
const page = ref(1)
const limit = ref(10)
const dialog = ref<Dialog>(null)
const dialogOpen = computed({
  get: () => dialog.value !== null,
  set: (open: boolean) => { if (!open) dialog.value = null },
})
const saving = ref(false)
const stockType = ref<'purchase' | 'adjustment'>('purchase')
const lines = ref<DemoStockInLine[]>([])
const outProductId = ref('')
const outQuantity = ref('1')
const outReason = ref('')

const columns = computed<TableColumn<StockRow>[]>(() => [
  { key: 'nameEn', label: t('stock.product') },
  { key: 'code', label: t('stock.sku') },
  { key: 'categoryEn', label: t('stock.category') },
  { key: 'buyPrice', label: t('stock.buyPrice'), align: 'right' },
  { key: 'sellPrice', label: t('stock.sellPrice'), align: 'right' },
  { key: 'quantity', label: t('stock.quantity'), align: 'right' },
  { key: 'updatedAt', label: t('stock.updated') },
  { key: 'status', label: t('stock.status'), align: 'center' },
  { key: 'actions', label: t('stock.actions'), align: 'right' },
])

const locale = computed(() => settings.locale)
const categories = computed(() => [...new Set(items.value.map((item) => locale.value === 'km' ? item.categoryKm : item.categoryEn))])
const filtered = computed(() => items.value.filter((item) => {
  const name = locale.value === 'km' ? item.nameKm : item.nameEn
  const categoryName = locale.value === 'km' ? item.categoryKm : item.categoryEn
  const term = search.value.trim().toLocaleLowerCase()
  return (!term || `${name} ${item.nameKm} ${item.nameEn} ${item.code}`.toLocaleLowerCase().includes(term)) && (!category.value || category.value === categoryName)
}))
const totalPages = computed(() => Math.max(1, Math.ceil(filtered.value.length / limit.value)))
const pageRows = computed(() => filtered.value.slice((page.value - 1) * limit.value, page.value * limit.value))
const rows = computed<StockRow[]>(() => pageRows.value.map((item) => ({ ...item, status: '', actions: '' })))
const currentLocation = computed(() => locations.value.find((location) => location.id === locationId.value))

function productName(item: DemoStockItem) { return locale.value === 'km' ? item.nameKm : item.nameEn }
function productCategory(item: DemoStockItem) { return locale.value === 'km' ? item.categoryKm : item.categoryEn }
function isLow(item: DemoStockItem) { return !quantityGreaterThan(item.quantity, item.lowStockAt) }
async function load() { if (locationId.value) items.value = await stockService.demoLevels(locationId.value) }

onMounted(async () => {
  const nextLocations = await stockService.demoLocations()
  locations.value = nextLocations
  locationId.value = nextLocations[0]?.id ?? ''
})
watch(locationId, () => void load())
watch([search, category, limit], () => { page.value = 1 })
watch(totalPages, (count) => { if (page.value > count) page.value = count })

function beginStockIn() {
  stockType.value = 'purchase'
  const first = items.value[0]
  lines.value = [{ productId: first?.id ?? '', quantity: '1', unitCost: first?.buyPrice ?? '' }]
  dialog.value = 'stockIn'
}
function addLine() { lines.value.push({ productId: '', quantity: '1', unitCost: '' }) }
function updateCost(line: DemoStockInLine) { line.unitCost = items.value.find((item) => item.id === line.productId)?.buyPrice ?? '' }
function validStockIn() {
  return locationId.value && lines.value.length > 0 && lines.value.every((line) =>
    line.productId && isQuantity(line.quantity) && (stockType.value !== 'purchase' || /^\d{1,10}(\.\d{1,2})?$/.test(line.unitCost)),
  )
}
async function saveStockIn() {
  if (!validStockIn()) return
  saving.value = true
  try {
    const request: DemoStockInRequest = { locationId: locationId.value, type: stockType.value, lines: lines.value }
    await stockService.demoStockIn(request)
    dialog.value = null
    await load()
    toast.success(t('stock.stockInSuccess'))
  } finally { saving.value = false }
}
function beginStockOut(item?: DemoStockItem) {
  outProductId.value = item?.id ?? items.value[0]?.id ?? ''
  outQuantity.value = '1'
  outReason.value = ''
  dialog.value = 'stockOut'
}
async function saveStockOut() {
  if (!locationId.value || !outProductId.value || !isQuantity(outQuantity.value) || !outReason.value.trim()) return
  saving.value = true
  try {
    await stockService.demoStockOut({ locationId: locationId.value, productId: outProductId.value, quantity: outQuantity.value, reason: outReason.value.trim() })
    dialog.value = null
    await load()
    toast.success(t('stock.stockOutSuccess'))
  } catch (error) {
    toast.error(t(error instanceof Error && error.message === 'insufficient-stock' ? 'stock.insufficientStock' : 'errors.unexpected'))
  } finally { saving.value = false }
}
</script>

<template>
  <div class="flex h-full min-h-0 flex-col gap-5">
    <header class="flex flex-wrap items-start justify-between gap-4">
      <div><h1 class="text-2xl font-bold text-slate-900">{{ t('stock.title') }}</h1><p class="mt-1 text-sm text-slate-500">{{ t('stock.subtitle') }}</p></div>
      <div class="flex gap-2"><BaseButton variant="secondary" @click="beginStockOut"><BaseIcon name="transfer" class="size-4" />{{ t('stock.stockOut') }}</BaseButton><BaseButton @click="beginStockIn"><BaseIcon name="add" class="size-4" />{{ t('stock.stockIn') }}</BaseButton></div>
    </header>

    <div class="grid gap-3 md:grid-cols-3">
      <button v-for="(location, index) in locations" :key="location.id" type="button" :aria-pressed="locationId === location.id" class="relative min-h-28 overflow-hidden rounded-xl border bg-white p-4 text-left shadow-xs transition hover:shadow-md" :class="locationId === location.id ? 'border-brand-500 ring-2 ring-brand-100' : 'border-slate-200'" @click="locationId = location.id">
        <div class="absolute inset-y-0 right-0 w-2/5 bg-gradient-to-br opacity-10" :class="['from-brand-500 to-indigo-600', 'from-cyan-500 to-sky-600', 'from-emerald-500 to-teal-600'][index]" />
        <div class="relative flex items-center justify-between gap-4"><div><p class="text-xs font-semibold uppercase tracking-wide text-slate-500">{{ location.code }}</p><h2 class="mt-1 text-lg font-bold">{{ locale === 'km' ? location.nameKm : location.name }}</h2><p class="mt-1 text-xs text-slate-500">{{ locale === 'km' ? location.descriptionKm : location.description }}</p></div><span class="grid size-12 place-items-center rounded-xl bg-slate-50"><BaseIcon name="stock" class="size-6 text-brand-600" /></span></div>
      </button>
    </div>

    <section class="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
      <div class="flex flex-wrap items-end gap-3 border-b border-slate-200 p-4">
        <span class="mb-0.5 rounded-full bg-brand-50 px-4 py-2 text-sm font-semibold text-brand-700">{{ currentLocation ? (locale === 'km' ? currentLocation.nameKm : currentLocation.name) : '' }}</span>
        <BaseSearchInput v-model="search" :label="t('stock.search')" :placeholder="t('stock.searchPlaceholder')" class="min-w-56 flex-1" />
        <BaseSelect v-model="category" :label="t('stock.allCategories')" hide-label class="min-w-40"><option value="">{{ t('stock.allCategories') }}</option><option v-for="item in categories" :key="item" :value="item">{{ item }}</option></BaseSelect>
      </div>
      <BaseTable :columns="columns" :rows="rows" row-key="id" flush fill>
        <template #cell-nameEn="{ row }"><div class="flex items-center gap-3"><span class="grid size-9 place-items-center rounded-lg bg-slate-50 text-xl">{{ row.icon }}</span><div><p class="font-semibold text-slate-800">{{ productName(row) }}</p><p class="text-xs text-slate-500">{{ row.unitKm }} / {{ row.unitEn }}</p></div></div></template>
        <template #cell-categoryEn="{ row }">{{ productCategory(row) }}</template>
        <template #cell-buyPrice="{ row }">{{ formatMoney(row.buyPrice, { locale: settings.intlLocale }) }}</template>
        <template #cell-sellPrice="{ row }">{{ formatMoney(row.sellPrice, { locale: settings.intlLocale }) }}</template>
        <template #cell-quantity="{ row }"><span class="font-bold tabular" :class="isLow(row) ? 'text-red-600' : 'text-slate-900'">{{ formatQuantity(row.quantity) }} <span class="text-xs font-normal text-slate-400">{{ locale === 'km' ? row.unitKm : row.unitEn }}</span></span></template>
        <template #cell-updatedAt="{ row }"><span class="text-xs text-slate-500">{{ formatDate(row.updatedAt, 'date', settings.intlLocale) }}</span></template>
        <template #cell-status="{ row }"><span class="rounded-full px-3 py-1 text-xs font-semibold" :class="!quantityGreaterThan(row.quantity, '0') ? 'bg-red-50 text-red-700' : isLow(row) ? 'bg-amber-50 text-amber-700' : 'bg-emerald-50 text-emerald-700'">{{ !quantityGreaterThan(row.quantity, '0') ? t('stock.outOfStock') : isLow(row) ? t('stock.lowStock') : t('stock.inStock') }}</span></template>
        <template #cell-actions="{ row }"><div class="flex justify-end"><BaseButton size="sm" variant="ghost" @click="beginStockOut(row)">{{ t('stock.stockOut') }}</BaseButton></div></template>
      </BaseTable>
      <BasePagination :page="page" :total-pages="totalPages" :total="filtered.length" :limit="limit" @update:page="page = $event" @update:limit="limit = $event" />
    </section>

    <BaseModal v-model:open="dialogOpen" :title="t(dialog === 'stockIn' ? 'stock.stockInTitle' : 'stock.stockOutTitle')" size="lg">
      <form v-if="dialog === 'stockIn'" class="space-y-4" @submit.prevent="saveStockIn">
        <div class="grid gap-4 sm:grid-cols-2">
          <BaseSelect v-model="stockType" :label="t('stock.stockType')"><option value="purchase">{{ t('stock.purchase') }}</option><option value="adjustment">{{ t('stock.adjustment') }}</option></BaseSelect>
        </div>
        <div class="space-y-3"><div class="flex items-center justify-between"><h3 class="font-semibold">{{ t('stock.productLines') }}</h3><BaseButton type="button" size="sm" variant="secondary" @click="addLine"><BaseIcon name="add" class="size-4" />{{ t('stock.addLine') }}</BaseButton></div>
          <div v-for="(line, index) in lines" :key="index" class="grid gap-3 rounded-lg border border-slate-200 p-3 sm:grid-cols-[minmax(0,2fr)_1fr_1fr_auto]">
            <BaseSelect v-model="line.productId" :label="t('stock.product')" required @update:model-value="updateCost(line)"><option disabled value="">{{ t('stock.selectProduct') }}</option><option v-for="product in items" :key="product.id" :value="product.id">{{ productName(product) }} · {{ product.code }}</option></BaseSelect>
            <BaseInput v-model="line.quantity" type="text" inputmode="decimal" :label="t('stock.quantity')" required />
            <BaseInput v-if="stockType === 'purchase'" v-model="line.unitCost" type="text" inputmode="decimal" :label="t('stock.unitCost')" required />
            <div class="flex items-end"><BaseButton v-if="lines.length > 1" type="button" variant="ghost" @click="lines.splice(index, 1)">{{ t('stock.removeLine') }}</BaseButton></div>
          </div>
        </div>
      </form>
      <form v-else class="space-y-4" @submit.prevent="saveStockOut">
        <BaseSelect v-model="outProductId" :label="t('stock.product')" required><option v-for="product in items" :key="product.id" :value="product.id">{{ productName(product) }} · {{ product.code }} · {{ formatQuantity(product.quantity) }}</option></BaseSelect>
        <BaseInput v-model="outQuantity" type="text" inputmode="decimal" :label="t('stock.quantity')" required />
        <BaseInput v-model="outReason" :label="t('stock.reason')" :placeholder="t('stock.reasonPlaceholder')" required />
      </form>
      <template #footer="{ close }"><BaseButton type="button" variant="secondary" @click="close">{{ t('common.cancel') }}</BaseButton><BaseButton type="button" :loading="saving" @click="dialog === 'stockIn' ? saveStockIn() : saveStockOut()">{{ t(dialog === 'stockIn' ? 'stock.confirmStockIn' : 'stock.confirmStockOut') }}</BaseButton></template>
    </BaseModal>
  </div>
</template>
