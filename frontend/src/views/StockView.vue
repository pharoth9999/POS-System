<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import BaseActionMenu from '@/components/base/BaseActionMenu.vue'
import BaseButton from '@/components/base/BaseButton.vue'
import BaseIcon from '@/components/base/BaseIcon.vue'
import BaseImageViewer from '@/components/base/BaseImageViewer.vue'
import BaseInput from '@/components/base/BaseInput.vue'
import BaseModal from '@/components/base/BaseModal.vue'
import BasePagination from '@/components/base/BasePagination.vue'
import BaseSearchInput from '@/components/base/BaseSearchInput.vue'
import BaseSelect from '@/components/base/BaseSelect.vue'
import BaseTable from '@/components/base/BaseTable.vue'
import StockStatusBadge from '@/components/products/StockStatusBadge.vue'
import { useToast } from '@/composables/useToast'
import { useSettingsStore } from '@/stores/settingsStore'
import type { Location, LocationStockSummary, ProductStock, StockInLineRequest, StockOutReason, TableColumn } from '@/types'
import { StockStatus } from '@/types'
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
/** Stock in can add any active product, not only those the location already holds (the table's `items`). */
const stockInProducts = ref<ProductStock[]>([])
const suppliers = ref<Awaited<ReturnType<typeof supplierService.active>>>([])
const locationId = ref('')
const search = ref('')
const category = ref('')
const stockStatus = ref<StockStatus | ''>('')
const STATUS_FILTERS = [StockStatus.IN_STOCK, StockStatus.LOW, StockStatus.OUT] as const
/** The product whose image is shown full screen. */
const viewing = ref<ProductStock | null>(null)
const viewerOpen = computed({
  get: () => viewing.value !== null,
  set: (open: boolean) => { if (!open) viewing.value = null },
})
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
  return (!term || `${name} ${item.nameKm} ${item.nameEn ?? ''} ${item.code}`.toLocaleLowerCase().includes(term)) && (!category.value || category.value === categoryName) && (!stockStatus.value || item.stockStatus === stockStatus.value)
}))
const totalPages = computed(() => Math.max(1, Math.ceil(filtered.value.length / limit.value)))
const pageRows = computed(() => filtered.value.slice((page.value - 1) * limit.value, page.value * limit.value))
const rows = computed<StockRow[]>(() => pageRows.value.map((item) => ({ ...item, actions: '' })))
/** The same columns and look as the products page table, plus when the stock last changed. */
const columns = computed<TableColumn<StockRow>[]>(() => [
  { key: 'nameKm', label: t('products.product'), class: 'min-w-56' },
  { key: 'code', label: t('products.sku') },
  { key: 'unit', label: t('products.unit') },
  { key: 'buyPrice', label: t('products.cost'), align: 'right', class: 'whitespace-nowrap' },
  { key: 'sellPrice', label: t('products.sellPrice'), align: 'right', class: 'whitespace-nowrap' },
  { key: 'quantity', label: t('products.stock'), align: 'right' },
  { key: 'stockUpdatedAt', label: t('stock.updated'), class: 'whitespace-nowrap' },
  { key: 'stockStatus', label: t('catalog.status'), align: 'center' },
  ...(canEditStock.value ? [{ key: 'actions' as const, label: t('catalog.actions'), align: 'right' as const }] : []),
])

/** Per location, for the cards: units on hand (the blue number) and products held, counted by the backend. */
const summaries = ref(new Map<string, LocationStockSummary>())
async function loadSummaries() {
  try {
    const rows = await stockService.summary()
    summaries.value = new Map(rows.map((row) => [row.locationId, row]))
  } catch (error) {
    locationLoadError(error)
  }
}
/** "6,240": grouped digits, up to 3 decimals; the decimal string is formatted as is, not via a float. */
function formatUnits(units: string) {
  return new Intl.NumberFormat(settings.intlLocale, { maximumFractionDigits: 3 }).format(units as `${number}`)
}
function summaryText(summary: LocationStockSummary) {
  return t('stock.locationProducts', { count: summary.products })
}
function productName(item: ProductStock) { return locale.value === 'km' ? item.nameKm : item.nameEn || item.nameKm }
function productCategory(item: ProductStock) { return locale.value === 'km' ? item.category.nameKm : item.category.nameEn || item.category.nameKm }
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
    void loadSummaries()
  } catch (error) {
    locationLoadError(error)
  }
})
watch(locationId, () => void load())
watch([search, category, stockStatus, limit], () => { page.value = 1 })
watch(totalPages, (count) => { if (page.value > count) page.value = count })

async function beginStockIn() {
  if (!canEditStock.value) return
  try {
    stockInProducts.value = await stockService.allProducts(locationId.value, { isActive: true })
  } catch (error) {
    locationLoadError(error)
    return
  }
  stockType.value = 'PURCHASE'
  supplierId.value = suppliers.value[0]?.id ?? ''
  stockInReason.value = ''
  const first = stockInProducts.value[0]
  lines.value = [{ productId: first?.id ?? '', quantity: '1', unitCost: first?.buyPrice ?? '' }]
  dialog.value = 'stockIn'
}
function addLine() { lines.value.push({ productId: '', quantity: '1', unitCost: '' }) }
function updateCost(line: StockInLineRequest) { line.unitCost = stockInProducts.value.find((item) => item.id === line.productId)?.buyPrice ?? '' }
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
    await Promise.all([load(), loadSummaries()])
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
    await Promise.all([load(), loadSummaries()])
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
        <div class="relative max-w-[60%]">
          <h2 class="text-xl font-semibold leading-normal">{{ location.name }}</h2>
          <template v-if="summaries.get(location.id)">
            <p class="mt-1 text-4xl font-bold leading-tight text-brand-600 tabular-nums" data-testid="location-units">{{ formatUnits(summaries.get(location.id)!.quantity) }} <span class="sr-only">{{ t('stock.locationUnits') }}</span></p>
            <p class="mt-1 text-sm text-slate-500" data-testid="location-summary">{{ summaryText(summaries.get(location.id)!) }}</p>
          </template>
        </div>
      </button>
    </div>

    <section class="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <div class="flex shrink-0 flex-wrap items-center gap-3 border-b border-slate-100 p-3">
        <p class="text-sm text-slate-500" data-testid="stock-count">{{ currentLocation ? `${currentLocation.name} • ` : '' }}{{ t('products.count', filtered.length) }}</p>
        <div class="hidden flex-1 sm:block" />
        <BaseSearchInput v-model="search" :label="t('stock.search')" :placeholder="t('stock.searchPlaceholder')" class="w-full sm:w-72" />
        <BaseSelect v-model="category" :label="t('stock.allCategories')" hide-label class="sm:!w-44"><option value="">{{ t('stock.allCategories') }}</option><option v-for="item in categories" :key="item" :value="item">{{ item }}</option></BaseSelect>
        <BaseSelect v-model="stockStatus" :label="t('catalog.status')" hide-label class="sm:!w-40"><option value="">{{ t('catalog.statusAll') }}</option><option v-for="value in STATUS_FILTERS" :key="value" :value="value">{{ t(`products.stockStatus.${value}`) }}</option></BaseSelect>
      </div>

      <BaseTable :columns="columns" :rows="rows" :loading="loading" row-key="id" flush fill :empty-text="search || category || stockStatus ? t('catalog.emptyFiltered') : t('products.empty')">
        <template #cell-nameKm="{ row }">
          <div class="flex items-center gap-3">
            <div class="relative grid size-10 shrink-0 place-items-center overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
              <button v-if="row.thumbnailUrl" type="button" class="absolute inset-0" :aria-label="t('products.image.view', { name: productName(row) })" @click="viewing = row">
                <img :src="row.thumbnailUrl" alt="" loading="lazy" class="size-full object-contain" />
              </button>
              <BaseIcon v-else name="photo" class="size-5 text-slate-300" />
            </div>
            <div class="min-w-0">
              <p class="font-semibold text-slate-900">{{ productName(row) }}</p>
              <p class="text-xs text-slate-500">{{ productCategory(row) }}</p>
            </div>
            <span v-if="!row.isActive" class="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">{{ t('catalog.inactive') }}</span>
          </div>
        </template>
        <template #cell-code="{ row }"><span class="text-slate-500">{{ row.code }}</span></template>
        <template #cell-unit="{ row }">{{ locale === 'en' ? row.unit.nameEn || row.unit.nameKm : row.unit.nameKm }}</template>
        <template #cell-buyPrice="{ row }">{{ formatMoney(row.buyPrice, { locale: settings.intlLocale }) }}</template>
        <template #cell-sellPrice="{ row }">{{ formatMoney(row.sellPrice, { locale: settings.intlLocale }) }}</template>
        <template #cell-quantity="{ row }">
          <span class="font-bold" :class="row.stockStatus === StockStatus.OUT ? 'text-red-600' : 'text-slate-900'">{{ formatQuantity(row.quantity) }}</span>
          <span v-if="row.held !== '0.000'" class="block text-xs font-normal text-slate-500">{{ t('products.availableQty', { qty: formatQuantity(row.available) }) }}</span>
        </template>
        <template #cell-stockUpdatedAt="{ row }"><span class="text-slate-500">{{ formatDate(row.stockUpdatedAt, 'date', settings.intlLocale) }}</span></template>
        <template #cell-stockStatus="{ row }"><StockStatusBadge :status="row.stockStatus" /></template>
        <template #cell-actions="{ row }">
          <BaseActionMenu :label="t('catalog.actionsFor', { name: productName(row) })" :items="[{ key: 'stockOut', label: t('stock.stockOut') }]" :disabled="saving" @select="beginStockOut(row)" />
        </template>
      </BaseTable>

      <BasePagination class="shrink-0 border-t border-slate-100" :page="page" :total-pages="totalPages" :total="filtered.length" :limit="limit" :disabled="loading" @update:page="page = $event" @update:limit="limit = $event" />
    </section>

    <BaseImageViewer v-model:open="viewerOpen" :src="viewing?.imageUrl ?? viewing?.thumbnailUrl ?? null" :alt="viewing ? productName(viewing) : undefined" />

    <BaseModal v-model:open="dialogOpen" :title="t(dialog === 'stockIn' ? 'stock.stockInTitle' : 'stock.stockOutTitle')" size="lg" :placement="dialog === 'stockIn' ? 'right' : 'center'">
      <!-- Stock in is a drawer from the right, like Add user, with Cancel / Save stuck to the bottom. -->
      <form v-if="dialog === 'stockIn'" class="flex min-h-full flex-col" @submit.prevent="saveStockIn">
        <div class="space-y-4 pb-6">
        <BaseSelect v-model="stockType" :label="t('stock.stockType')"><option value="PURCHASE">{{ t('stock.purchase') }}</option><option value="ADJUSTMENT">{{ t('stock.adjustment') }}</option></BaseSelect>
        <BaseSelect v-if="stockType === 'PURCHASE'" v-model="supplierId" :label="t('stock.supplier')" required><option disabled value="">{{ t('stock.selectSupplier') }}</option><option v-for="supplier in suppliers" :key="supplier.id" :value="supplier.id">{{ supplier.name }}</option></BaseSelect>
        <BaseInput v-if="stockType === 'ADJUSTMENT'" v-model="stockInReason" :label="t('stock.adjustmentReason')" required />
        <div class="space-y-3"><div class="flex items-center justify-between"><h3 class="font-semibold">{{ t('stock.productLines') }}</h3><BaseButton type="button" size="sm" variant="secondary" @click="addLine"><BaseIcon name="add" class="size-4" />{{ t('stock.addLine') }}</BaseButton></div>
          <div v-for="(line, index) in lines" :key="index" class="grid gap-3 rounded-lg border border-slate-200 p-3 sm:grid-cols-2">
            <BaseSelect v-model="line.productId" class="sm:col-span-2" :label="t('stock.product')" required @update:model-value="updateCost(line)"><option disabled value="">{{ t('stock.selectProduct') }}</option><option v-for="product in stockInProducts" :key="product.id" :value="product.id">{{ productName(product) }} · {{ product.code }}</option></BaseSelect>
            <BaseInput v-model="line.quantity" type="text" inputmode="decimal" :label="t('stock.quantity')" required />
            <BaseInput v-if="stockType === 'PURCHASE'" v-model="line.unitCost" type="text" inputmode="decimal" :label="t('stock.unitCost')" required />
            <div v-if="lines.length > 1" class="flex justify-end sm:col-span-2"><BaseButton type="button" variant="ghost" @click="lines.splice(index, 1)">{{ t('stock.removeLine') }}</BaseButton></div>
          </div>
        </div>
        </div>
        <div class="sticky -bottom-4 -mx-5 -mb-4 mt-auto flex justify-end gap-2 border-t border-slate-200 bg-white px-5 py-4">
          <BaseButton type="button" variant="secondary" @click="dialogOpen = false">{{ t('common.cancel') }}</BaseButton>
          <BaseButton type="submit" :disabled="!validStockIn()" :loading="saving">{{ t('stock.confirmStockIn') }}</BaseButton>
        </div>
      </form>
      <form v-else class="space-y-4" @submit.prevent="saveStockOut">
        <BaseSelect v-model="outProductId" :label="t('stock.product')" required><option v-for="product in items" :key="product.id" :value="product.id">{{ productName(product) }} · {{ product.code }} · {{ formatQuantity(product.quantity) }}</option></BaseSelect>
        <BaseInput v-model="outQuantity" type="text" inputmode="decimal" :label="t('stock.quantity')" required />
        <BaseSelect v-model="outReason" :label="t('stock.reason')"><option value="DAMAGED">{{ t('stock.reasonDamaged') }}</option><option value="LOST">{{ t('stock.reasonLost') }}</option><option value="OTHER">{{ t('stock.reasonOther') }}</option></BaseSelect>
        <BaseInput v-model="outNote" :label="t('stock.note')" :placeholder="t('stock.notePlaceholder')" />
      </form>
      <template v-if="dialog === 'stockOut'" #footer="{ close }"><BaseButton type="button" variant="secondary" @click="close">{{ t('common.cancel') }}</BaseButton><BaseButton type="button" :disabled="!outProductId || !isQuantity(outQuantity)" :loading="saving" @click="saveStockOut">{{ t('stock.confirmStockOut') }}</BaseButton></template>
    </BaseModal>
  </div>
</template>
