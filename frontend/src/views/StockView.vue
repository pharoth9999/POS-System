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
import type { Location, ProductStock, StockInLineRequest, StockOutReason, TableColumn } from '@/types'
import { locationService } from '@/services/locationService'
import { stockService } from '@/services/stockService'
import { supplierService } from '@/services/supplierService'
import { toApiError } from '@/services/api'
import { formatDate } from '@/utils/formatDate'
import { formatMoney } from '@/utils/formatMoney'
import { formatQuantity, isQuantity } from '@/utils/quantity'
import uncleCheaImage from '@/assets/images/uncle_chea.png'
import homeMarketImage from '@/assets/images/home_market.png'
import shopImage from '@/assets/images/shop.png'

type StockRow = ProductStock & { stockUpdatedAt: string; actions: string }
type Dialog = 'stockIn' | 'stockOut' | null
type StockLocationCard = Location & { image: string }

const { t } = useI18n()
const settings = useSettingsStore()
const toast = useToast()
const backendLocations = ref<Location[]>([])
const items = ref<StockRow[]>([])
const suppliers = ref<Awaited<ReturnType<typeof supplierService.active>>>([])
const locationId = ref('')
const search = ref('')
const category = ref('')
const page = ref(1)
const limit = ref(10)
const loading = ref(false)
const dialog = ref<Dialog>(null)
const dialogOpen = computed({
  get: () => dialog.value !== null,
  set: (open: boolean) => { if (!open) dialog.value = null },
})
const saving = ref(false)
const stockType = ref<'PURCHASE' | 'ADJUSTMENT'>('PURCHASE')
const supplierId = ref('')
const stockInReason = ref('')
const lines = ref<StockInLineRequest[]>([])
const outProductId = ref('')
const outQuantity = ref('1')
const outReason = ref<StockOutReason>('OTHER')
const outNote = ref('')
let loadVersion = 0

const locale = computed(() => settings.locale)
const locations = computed<StockLocationCard[]>(() => backendLocations.value
  .filter((location) => location.isActive && ['WH_A', 'WH_B', 'SHOP_C'].includes(location.code))
  .map((location) => ({
    ...location,
    image: location.code === 'WH_A' ? uncleCheaImage : location.code === 'WH_B' ? homeMarketImage : shopImage,
  })))
const currentLocation = computed(() => locations.value.find((location) => location.id === locationId.value))
const canEditStock = computed(() => currentLocation.value?.code === 'WH_A')
const categories = computed(() => [...new Set(items.value.map((item) => {
  const name = locale.value === 'km' ? item.category.nameKm : item.category.nameEn
  return name || item.category.nameKm
}))])
const filtered = computed(() => items.value.filter((item) => {
  const name = locale.value === 'km' ? item.nameKm : item.nameEn || item.nameKm
  const categoryName = locale.value === 'km' ? item.category.nameKm : item.category.nameEn || item.category.nameKm
  const term = search.value.trim().toLocaleLowerCase()
  return (!term || `${name} ${item.nameKm} ${item.nameEn ?? ''} ${item.code}`.toLocaleLowerCase().includes(term)) && (!category.value || category.value === categoryName)
}))
const totalPages = computed(() => Math.max(1, Math.ceil(filtered.value.length / limit.value)))
const pageRows = computed(() => filtered.value.slice((page.value - 1) * limit.value, page.value * limit.value))
const rows = computed<StockRow[]>(() => pageRows.value.map((item) => ({ ...item, actions: '' })))
const columnWidths = computed(() => canEditStock.value
  ? { product: '20%', code: '10%', category: '11%', buyPrice: '10%', sellPrice: '10%', quantity: '10%', updated: '10%', status: '10%', actions: '9%' }
  : { product: '22%', code: '11%', category: '12%', buyPrice: '11%', sellPrice: '11%', quantity: '11%', updated: '11%', status: '11%' })
const columns = computed<TableColumn<StockRow>[]>(() => [
  { key: 'nameEn', label: t('stock.product'), width: columnWidths.value.product, headerClass: '!pl-[72px]', class: '!px-6' },
  { key: 'code', label: t('stock.sku'), width: columnWidths.value.code, class: '!px-6' },
  { key: 'category', label: t('stock.category'), width: columnWidths.value.category, class: '!px-6' },
  { key: 'buyPrice', label: t('stock.buyPrice'), width: columnWidths.value.buyPrice, class: '!px-6' },
  { key: 'sellPrice', label: t('stock.sellPrice'), width: columnWidths.value.sellPrice, class: '!px-6' },
  { key: 'quantity', label: t('stock.quantity'), width: columnWidths.value.quantity, class: '!px-6' },
  { key: 'stockUpdatedAt', label: t('stock.updated'), width: columnWidths.value.updated, class: '!px-6' },
  { key: 'stockStatus', label: t('stock.status'), width: columnWidths.value.status, class: '!px-6' },
  ...(canEditStock.value ? [{ key: 'actions' as const, label: t('stock.actions'), width: columnWidths.value.actions, headerClass: '!pl-9', class: '!px-6' }] : []),
])

function locationName(location: Location) {
  const key = location.code === 'WH_A' ? 'stock.locationUncleChea' : location.code === 'WH_B' ? 'stock.locationHomeMarket' : 'stock.locationShop'
  return t(key)
}
function productName(item: ProductStock) { return locale.value === 'km' ? item.nameKm : item.nameEn || item.nameKm }
function productCategory(item: ProductStock) { return locale.value === 'km' ? item.category.nameKm : item.category.nameEn || item.category.nameKm }
function isLow(item: ProductStock) { return item.stockStatus === 'LOW' || item.stockStatus === 'OUT' }
function statusClass(item: ProductStock) {
  return item.stockStatus === 'OUT' ? 'bg-red-50 text-red-700' : item.stockStatus === 'LOW' ? 'bg-amber-50 text-amber-700' : 'bg-emerald-50 text-emerald-700'
}
function statusLabel(item: ProductStock) { return item.stockStatus === 'OUT' ? t('stock.outOfStock') : item.stockStatus === 'LOW' ? t('stock.lowStock') : t('stock.inStock') }
function locationLoadError(error: unknown) { toast.error(t(toApiError(error).isNetworkError ? 'errors.network' : 'stock.loadError')) }

async function load() {
  if (!locationId.value) return
  const version = ++loadVersion
  loading.value = true
  try {
    const [products, levels] = await Promise.all([
      stockService.allProducts(locationId.value),
      stockService.allLevels(locationId.value),
    ])
    if (version !== loadVersion) return
    const updatedAt = new Map(levels.map((level) => [level.productId, level.updatedAt]))
    items.value = products.map((product) => ({ ...product, stockUpdatedAt: updatedAt.get(product.id) ?? product.updatedAt, actions: '' }))
  } catch (error) {
    if (version === loadVersion) locationLoadError(error)
  } finally {
    if (version === loadVersion) loading.value = false
  }
}

onMounted(async () => {
  try {
    const [nextLocations, nextSuppliers] = await Promise.all([locationService.list(), supplierService.active()])
    backendLocations.value = nextLocations
    suppliers.value = nextSuppliers
    locationId.value = nextLocations.find((location) => location.code === 'WH_A' && location.isActive)?.id ?? ''
  } catch (error) {
    locationLoadError(error)
  }
})
watch(locationId, () => void load())
watch([search, category, limit], () => { page.value = 1 })
watch(totalPages, (count) => { if (page.value > count) page.value = count })

function beginStockIn() {
  if (!canEditStock.value) return
  stockType.value = 'PURCHASE'
  supplierId.value = suppliers.value[0]?.id ?? ''
  stockInReason.value = ''
  const first = items.value[0]
  lines.value = [{ productId: first?.id ?? '', quantity: '1', unitCost: first?.buyPrice ?? '' }]
  dialog.value = 'stockIn'
}
function addLine() { lines.value.push({ productId: '', quantity: '1', unitCost: '' }) }
function updateCost(line: StockInLineRequest) { line.unitCost = items.value.find((item) => item.id === line.productId)?.buyPrice ?? '' }
function validStockIn() {
  return canEditStock.value && locationId.value && lines.value.length > 0 &&
    (stockType.value !== 'PURCHASE' || supplierId.value) &&
    (stockType.value !== 'ADJUSTMENT' || stockInReason.value.trim()) &&
    lines.value.every((line) => line.productId && isQuantity(line.quantity) &&
      (stockType.value !== 'PURCHASE' || /^\d{1,10}(\.\d{1,2})?$/.test(line.unitCost ?? '')))
}
async function saveStockIn() {
  if (!validStockIn()) return
  saving.value = true
  try {
    await stockService.stockIn({
      locationId: locationId.value,
      type: stockType.value,
      ...(stockType.value === 'PURCHASE' ? { supplierId: supplierId.value, currency: 'USD' as const } : { reason: stockInReason.value.trim() }),
      lines: lines.value.map((line) => ({
        productId: line.productId,
        quantity: line.quantity,
        ...(stockType.value === 'PURCHASE' && line.unitCost ? { unitCost: line.unitCost } : {}),
      })),
    })
    dialog.value = null
    await load()
    toast.success(t('stock.stockInSuccess'))
  } catch (error) {
    const apiError = toApiError(error)
    toast.error(t(apiError.isNetworkError ? 'errors.network' : apiError.status === 400 ? 'stock.invalid' : 'errors.unexpected'))
  } finally { saving.value = false }
}
function beginStockOut(item?: ProductStock) {
  if (!canEditStock.value) return
  outProductId.value = item?.id ?? items.value[0]?.id ?? ''
  outQuantity.value = '1'
  outReason.value = 'OTHER'
  outNote.value = ''
  dialog.value = 'stockOut'
}
async function saveStockOut() {
  if (!canEditStock.value || !locationId.value || !outProductId.value || !isQuantity(outQuantity.value)) return
  saving.value = true
  try {
    await stockService.stockOut({
      locationId: locationId.value,
      reason: outReason.value,
      ...(outNote.value.trim() ? { note: outNote.value.trim() } : {}),
      lines: [{ productId: outProductId.value, quantity: outQuantity.value }],
    })
    dialog.value = null
    await load()
    toast.success(t('stock.stockOutSuccess'))
  } catch (error) {
    const apiError = toApiError(error)
    toast.error(t(apiError.status === 409 ? 'stock.insufficientStock' : apiError.isNetworkError ? 'errors.network' : 'errors.unexpected'))
  } finally { saving.value = false }
}
</script>

<template>
  <div class="flex h-full min-h-0 flex-col gap-5">
    <header class="flex flex-wrap items-start justify-between gap-4">
      <div><h1 class="text-2xl font-bold text-slate-900">{{ t('stock.title') }}</h1><p class="mt-1 text-sm text-slate-500">{{ t('stock.subtitle') }}</p></div>
      <div v-if="canEditStock"><BaseButton @click="beginStockIn"><BaseIcon name="add" class="size-4" />{{ t('stock.stockIn') }}</BaseButton></div>
    </header>

    <div class="grid gap-3 md:grid-cols-3">
      <button v-for="location in locations" :key="location.id" type="button" :aria-pressed="locationId === location.id" class="relative min-h-28 overflow-hidden rounded-xl border bg-white p-4 text-left shadow-xs transition hover:shadow-md" :class="locationId === location.id ? 'border-brand-500 ring-2 ring-brand-100' : 'border-slate-200'" @click="locationId = location.id">
        <div class="absolute inset-y-0 right-0 w-2/5 overflow-hidden"><img :src="location.image" alt="" class="size-full object-contain" /></div>
        <div class="relative flex items-center justify-between gap-4"><div><h2 class="text-2xl font-bold">{{ locationName(location) }}</h2><p class="mt-1 text-xs text-slate-500">{{ location.name }}</p></div></div>
      </button>
    </div>

    <section class="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
      <div class="flex flex-wrap items-end gap-3 border-b border-slate-200 p-4">
        <span class="mb-0.5 rounded-full bg-brand-50 px-4 py-2 text-sm font-semibold text-brand-700">{{ currentLocation ? locationName(currentLocation) : '' }}</span>
        <BaseSearchInput v-model="search" :label="t('stock.search')" :placeholder="t('stock.searchPlaceholder')" class="w-full sm:w-80 sm:flex-none" />
        <BaseSelect v-model="category" :label="t('stock.allCategories')" hide-label class="min-w-40"><option value="">{{ t('stock.allCategories') }}</option><option v-for="item in categories" :key="item" :value="item">{{ item }}</option></BaseSelect>
      </div>
      <div v-if="loading && !items.length" class="grid flex-1 place-items-center text-sm text-slate-500">{{ t('common.loading') }}</div>
      <BaseTable v-else :columns="columns" :rows="rows" row-key="id" min-width="1700px" fixed-layout flush fill>
        <template #cell-nameEn="{ row }"><div class="flex items-center gap-3"><span class="grid size-9 place-items-center overflow-hidden rounded-lg bg-slate-50 text-xl"><img v-if="row.thumbnailUrl || row.imageUrl" :src="row.thumbnailUrl || row.imageUrl || ''" alt="" class="size-full object-contain" /><span v-else>📦</span></span><div><p class="font-semibold text-slate-800">{{ productName(row) }}</p><p class="text-xs text-slate-500">{{ row.unit.nameKm }} / {{ row.unit.nameEn || row.unit.abbreviation || row.unit.nameKm }}</p></div></div></template>
        <template #cell-category="{ row }">{{ productCategory(row) }}</template>
        <template #cell-buyPrice="{ row }">{{ formatMoney(row.buyPrice, { locale: settings.intlLocale }) }}</template>
        <template #cell-sellPrice="{ row }">{{ formatMoney(row.sellPrice, { locale: settings.intlLocale }) }}</template>
        <template #cell-quantity="{ row }"><span class="font-bold tabular" :class="isLow(row) ? 'text-red-600' : 'text-slate-900'">{{ formatQuantity(row.quantity) }} <span class="text-xs font-normal text-slate-400">{{ row.unit.abbreviation || row.unit.nameEn || row.unit.nameKm }}</span></span></template>
        <template #cell-stockUpdatedAt="{ row }"><span class="text-xs text-slate-500">{{ formatDate(row.stockUpdatedAt, 'date', settings.intlLocale) }}</span></template>
        <template #cell-stockStatus="{ row }"><span class="rounded-full px-3 py-1 text-xs font-semibold" :class="statusClass(row)">{{ statusLabel(row) }}</span></template>
        <template #cell-actions="{ row }"><div v-if="canEditStock"><BaseButton size="sm" variant="ghost" @click="beginStockOut(row)">{{ t('stock.stockOut') }}</BaseButton></div></template>
      </BaseTable>
      <BasePagination :page="page" :total-pages="totalPages" :total="filtered.length" :limit="limit" @update:page="page = $event" @update:limit="limit = $event" />
    </section>

    <BaseModal v-model:open="dialogOpen" :title="t(dialog === 'stockIn' ? 'stock.stockInTitle' : 'stock.stockOutTitle')" size="lg">
      <form v-if="dialog === 'stockIn'" class="space-y-4" @submit.prevent="saveStockIn">
        <BaseSelect v-model="stockType" :label="t('stock.stockType')"><option value="PURCHASE">{{ t('stock.purchase') }}</option><option value="ADJUSTMENT">{{ t('stock.adjustment') }}</option></BaseSelect>
        <BaseSelect v-if="stockType === 'PURCHASE'" v-model="supplierId" :label="t('stock.supplier')" required><option disabled value="">{{ t('stock.selectSupplier') }}</option><option v-for="supplier in suppliers" :key="supplier.id" :value="supplier.id">{{ supplier.name }}</option></BaseSelect>
        <BaseInput v-if="stockType === 'ADJUSTMENT'" v-model="stockInReason" :label="t('stock.adjustmentReason')" required />
        <div class="space-y-3"><div class="flex items-center justify-between"><h3 class="font-semibold">{{ t('stock.productLines') }}</h3><BaseButton type="button" size="sm" variant="secondary" @click="addLine"><BaseIcon name="add" class="size-4" />{{ t('stock.addLine') }}</BaseButton></div>
          <div v-for="(line, index) in lines" :key="index" class="grid gap-3 rounded-lg border border-slate-200 p-3 sm:grid-cols-[minmax(0,2fr)_1fr_1fr_auto]">
            <BaseSelect v-model="line.productId" :label="t('stock.product')" required @update:model-value="updateCost(line)"><option disabled value="">{{ t('stock.selectProduct') }}</option><option v-for="product in items" :key="product.id" :value="product.id">{{ productName(product) }} · {{ product.code }}</option></BaseSelect>
            <BaseInput v-model="line.quantity" type="text" inputmode="decimal" :label="t('stock.quantity')" required />
            <BaseInput v-if="stockType === 'PURCHASE'" v-model="line.unitCost" type="text" inputmode="decimal" :label="t('stock.unitCost')" required />
            <div class="flex items-end"><BaseButton v-if="lines.length > 1" type="button" variant="ghost" @click="lines.splice(index, 1)">{{ t('stock.removeLine') }}</BaseButton></div>
          </div>
        </div>
      </form>
      <form v-else class="space-y-4" @submit.prevent="saveStockOut">
        <BaseSelect v-model="outProductId" :label="t('stock.product')" required><option v-for="product in items" :key="product.id" :value="product.id">{{ productName(product) }} · {{ product.code }} · {{ formatQuantity(product.quantity) }}</option></BaseSelect>
        <BaseInput v-model="outQuantity" type="text" inputmode="decimal" :label="t('stock.quantity')" required />
        <BaseSelect v-model="outReason" :label="t('stock.reason')"><option value="DAMAGED">{{ t('stock.reasonDamaged') }}</option><option value="LOST">{{ t('stock.reasonLost') }}</option><option value="OTHER">{{ t('stock.reasonOther') }}</option></BaseSelect>
        <BaseInput v-model="outNote" :label="t('stock.note')" :placeholder="t('stock.notePlaceholder')" />
      </form>
      <template #footer="{ close }"><BaseButton type="button" variant="secondary" @click="close">{{ t('common.cancel') }}</BaseButton><BaseButton type="button" :disabled="dialog === 'stockIn' ? !validStockIn() : !outProductId || !isQuantity(outQuantity)" :loading="saving" @click="dialog === 'stockIn' ? saveStockIn() : saveStockOut()">{{ t(dialog === 'stockIn' ? 'stock.confirmStockIn' : 'stock.confirmStockOut') }}</BaseButton></template>
    </BaseModal>
  </div>
</template>
