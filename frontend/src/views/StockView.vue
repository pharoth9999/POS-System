<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'

import BaseIconButton from '@/components/base/BaseIconButton.vue'
import AlertBanner from '@/components/base/AlertBanner.vue'
import AddButton from '@/components/base/AddButton.vue'
import BaseButton from '@/components/base/BaseButton.vue'
import BaseIcon from '@/components/base/BaseIcon.vue'
import BaseImageViewer from '@/components/base/BaseImageViewer.vue'
import BaseInput from '@/components/base/BaseInput.vue'
import BaseModal from '@/components/base/BaseModal.vue'
import BasePagination from '@/components/base/BasePagination.vue'
import BaseSearchInput from '@/components/base/BaseSearchInput.vue'
import BaseSelect from '@/components/base/BaseSelect.vue'
import BaseTable from '@/components/base/BaseTable.vue'
import UnitQuantityInput from '@/components/base/UnitQuantityInput.vue'
import ProductEditorModal from '@/components/products/ProductEditorModal.vue'
import RequiredMark from '@/components/base/RequiredMark.vue'
import StockStatusBadge from '@/components/products/StockStatusBadge.vue'
import { useToast } from '@/composables/useToast'
import { useSettingsStore } from '@/stores/settingsStore'
import type { Category, Location, LocationStockSummary, Product, ProductStock, StockInLineRequest, StockOutReason, TableColumn, Unit } from '@/types'
import { StockStatus } from '@/types'
import { categoryService } from '@/services/categoryService'
import { locationService } from '@/services/locationService'
import { stockService } from '@/services/stockService'
import { supplierService } from '@/services/supplierService'
import { unitService } from '@/services/unitService'
import { toApiError } from '@/services/api'
import { formatDate } from '@/utils/formatDate'
import { formatMoney } from '@/utils/formatMoney'
import { moneyAtLeast } from '@/utils/money'
import { fetchAllPages } from '@/utils/pagination'
import { formatQuantityGrouped, isQuantity, stockLabel, unitName } from '@/utils/quantity'

type StockRow = ProductStock & { stockUpdatedAt: string; actions: string }
type Dialog = 'stockIn' | 'stockOut' | null

const { t } = useI18n()
const router = useRouter()
const route = useRoute()
/** POS → Stock (posStock): view only. No stock in/out or history, no cost or supplier, opens on Shop C. */
const readonly = computed(() => route.name === 'posStock')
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
/** Supplier id of the product's newest purchase at this location; '' = all. */
const supplierFilter = ref('')
const STATUS_FILTERS = [StockStatus.IN_STOCK, StockStatus.LOW, StockStatus.OUT] as const
/** The product whose image is shown full screen. */
const viewing = ref<ProductStock | null>(null)
const viewerOpen = computed({
  get: () => viewing.value !== null,
  set: (open: boolean) => { if (!open) viewing.value = null },
})
const page = ref(1)
const limit = ref(10)
/** True from the start: the table must not say "no products" while the locations load. */
const loading = ref(true)
const dialog = ref<Dialog>(null)
const dialogOpen = computed({
  get: () => dialog.value !== null,
  set: (open: boolean) => { if (!open) dialog.value = null },
})
const saving = ref(false)
const stockType = ref<'PURCHASE' | 'ADJUSTMENT'>('PURCHASE')
const supplierId = ref('')
/** Purchase only: also set each product's buy price to the line's unit cost (recorded in the price history). */
const updateProductCost = ref(true)
const stockInReason = ref('')
const lines = ref<StockInLineRequest[]>([])
const outProductId = ref('')
const outQuantity = ref('')
const outProduct = computed(() => items.value.find((item) => item.id === outProductId.value))
// The units differ between products, so an amount typed for one means nothing for another.
watch(outProductId, () => { outQuantity.value = '' })
const outReason = ref<StockOutReason | ''>('')
const outNote = ref('')
let loadVersion = 0

const locale = computed(() => settings.locale)
/** Card order. The POS starts from its own shop: Shop C, then the warehouses that supply it. */
const CARD_ORDER = computed(() => (readonly.value ? ['SHOP_C', 'WH_B', 'WH_A'] : ['WH_A', 'WH_B', 'SHOP_C']))
const locations = computed<Location[]>(() => backendLocations.value
  .filter((location) => location.isActive && CARD_ORDER.value.includes(location.code))
  .sort((a, b) => CARD_ORDER.value.indexOf(a.code) - CARD_ORDER.value.indexOf(b.code)))
const currentLocation = computed(() => locations.value.find((location) => location.id === locationId.value))
const canEditStock = computed(() => !readonly.value && currentLocation.value?.code === 'WH_A')
/** Only Warehouse A buys from suppliers, so elsewhere the column would only show "—". Never in the POS. */
const showSupplier = computed(() => !readonly.value && currentLocation.value?.code === 'WH_A')
const categories = computed(() => [...new Set(items.value.map((item) => {
  const name = locale.value === 'km' ? item.category.nameKm : item.category.nameEn
  return name || item.category.nameKm
}))])
/** The suppliers that appear in the table (inactive ones included), for the supplier filter. */
const tableSuppliers = computed(() => [...new Map(items.value
  .flatMap((item) => (item.lastSupplier ? [item.lastSupplier] : []))
  .map((supplier) => [supplier.id, supplier])).values()]
  .sort((a, b) => a.name.localeCompare(b.name)))
const filtered = computed(() => items.value.filter((item) => {
  const name = locale.value === 'km' ? item.nameKm : item.nameEn || item.nameKm
  const categoryName = locale.value === 'km' ? item.category.nameKm : item.category.nameEn || item.category.nameKm
  const term = search.value.trim().toLocaleLowerCase()
  return (!term || `${name} ${item.nameKm} ${item.nameEn ?? ''} ${item.code}`.toLocaleLowerCase().includes(term)) && (!category.value || category.value === categoryName) && (!stockStatus.value || item.stockStatus === stockStatus.value) && (!lowOnly.value || item.stockStatus !== StockStatus.IN_STOCK) && (!supplierFilter.value || item.lastSupplier?.id === supplierFilter.value)
}))
const totalPages = computed(() => Math.max(1, Math.ceil(filtered.value.length / limit.value)))
const pageRows = computed(() => filtered.value.slice((page.value - 1) * limit.value, page.value * limit.value))
const rows = computed<StockRow[]>(() => pageRows.value.map((item) => ({ ...item, actions: '' })))
/** The same columns and look as the products page table, plus when the stock last changed. */
const columns = computed<TableColumn<StockRow>[]>(() => [
  { key: 'nameKm', label: t('products.product'), class: 'min-w-56' },
  { key: 'category', label: t('products.category') },
  { key: 'unit', label: t('products.unit') },
  ...(showSupplier.value ? [{ key: 'lastSupplier' as const, label: t('stock.supplier') }] : []),
  ...(readonly.value ? [] : [{ key: 'buyPrice' as const, label: t('products.cost'), align: 'right' as const, class: 'whitespace-nowrap' }]),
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
/** "6,240": grouped digits, up to 3 decimals. */
function formatUnits(units: string) {
  return formatQuantityGrouped(units, settings.intlLocale)
}
/** "3 Case + 21 Can" for a product with a mini unit, else the grouped number. */
function stockText(item: ProductStock, quantity: string) {
  return stockLabel(quantity, item, locale.value, settings.intlLocale)
}
function productName(item: ProductStock) { return locale.value === 'km' ? item.nameKm : item.nameEn || item.nameKm }
function productCategory(item: ProductStock) { return locale.value === 'km' ? item.category.nameKm : item.category.nameEn || item.category.nameKm }
function locationLoadError(error: unknown) { toast.error(t(toApiError(error).isNetworkError ? 'errors.network' : 'stock.loadError')) }

/** Products at this location that the backend marks low or out, whatever the table filters show. */
const lowCount = computed(
  () => items.value.filter((item) => item.stockStatus !== StockStatus.IN_STOCK).length,
)
/** The banner's filter: low and out together, which the status dropdown can't pick. */
const lowOnly = ref(false)
function toggleLowOnly() {
  lowOnly.value = !lowOnly.value
  if (!lowOnly.value) return
  // Clear the other filters, so the table lists everything the banner counted.
  search.value = ''
  category.value = ''
  stockStatus.value = ''
  supplierFilter.value = ''
}
watch(stockStatus, (value) => { if (value) lowOnly.value = false })
watch(lowCount, (count) => { if (!count) lowOnly.value = false })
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
    // Suppliers are only for the stock-in form, and the cashier may not read them (ADMIN only).
    const [nextLocations, nextSuppliers] = await Promise.all([locationService.list(), readonly.value ? [] : supplierService.active()])
    backendLocations.value = nextLocations
    suppliers.value = nextSuppliers
    const home = readonly.value ? 'SHOP_C' : 'WH_A'
    locationId.value = nextLocations.find((location) => location.code === home && location.isActive)?.id ?? nextLocations.find((location) => location.isActive && location.code !== 'IN_TRANSIT')?.id ?? ''
    if (!locationId.value) loading.value = false
    void loadSummaries()
  } catch (error) {
    loading.value = false
    locationLoadError(error)
  }
})
watch(locationId, () => { lowOnly.value = false; void load() })
// A hidden supplier filter must not keep filtering the table.
watch(showSupplier, (shown) => { if (!shown) supplierFilter.value = '' })
watch([search, category, stockStatus, supplierFilter, lowOnly, limit], () => { page.value = 1 })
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
  updateProductCost.value = true
  stockInReason.value = ''
  // Start with an empty line: the admin picks the product (its cost then fills in).
  lines.value = [{ productId: '', quantity: '1', unitCost: '' }]
  dialog.value = 'stockIn'
}
function addLine() { lines.value.push({ productId: '', quantity: '1', unitCost: '' }) }
/** The line's product, for its sell price. */
function lineProduct(line: StockInLineRequest) { return stockInProducts.value.find((item) => item.id === line.productId) }
/** Warn (but allow) when a purchase would set the cost at or above the sell price. */
function costWarning(line: StockInLineRequest) {
  const product = lineProduct(line)
  if (stockType.value !== 'PURCHASE' || !updateProductCost.value || !product || !line.unitCost) return ''
  return moneyAtLeast(line.unitCost, product.sellPrice)
    ? t('stock.costAboveSell', { cost: formatMoney(line.unitCost, { locale: settings.intlLocale }), sell: formatMoney(product.sellPrice, { locale: settings.intlLocale }) })
    : ''
}
/** Stock in's "+ Create product": the line that gets the new product, and the form's catalogs (loaded once). */
const creatingFor = ref<StockInLineRequest | null>(null)
const productCategories = ref<Category[]>([])
const productUnits = ref<Unit[]>([])
let productCatalogLoaded = false
/** Separate from creatingFor: the drawer closes before it reports the new product. */
const productEditorOpen = ref(false)
async function createProductFor(line: StockInLineRequest) {
  if (!productCatalogLoaded) {
    try {
      ;[productCategories.value, productUnits.value] = await Promise.all([fetchAllPages(categoryService.list), fetchAllPages(unitService.list)])
      productCatalogLoaded = true
    } catch (error) {
      toast.error(t(toApiError(error).isNetworkError ? 'errors.network' : 'errors.unexpected'))
      return
    }
  }
  creatingFor.value = line
  productEditorOpen.value = true
}
/** The new product joins the list and is chosen on the line, with its cost. */
async function chooseCreatedProduct(product: Product) {
  const line = creatingFor.value
  creatingFor.value = null
  try {
    stockInProducts.value = await stockService.allProducts(locationId.value, { isActive: true })
  } catch (error) {
    locationLoadError(error)
  }
  if (!line) return
  line.productId = product.id
  chooseProduct(line)
}
function updateCost(line: StockInLineRequest) { line.unitCost = stockInProducts.value.find((item) => item.id === line.productId)?.buyPrice ?? '' }
/** A new product on the line: its cost, and one main unit (a case is 24 cans). */
function chooseProduct(line: StockInLineRequest) {
  updateCost(line)
  line.quantity = String(lineProduct(line)?.miniPerUnit ?? 1)
}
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
    const result = await stockService.stockIn({
      locationId: locationId.value,
      type: stockType.value,
      ...(stockType.value === 'PURCHASE' ? { supplierId: supplierId.value, currency: 'USD' as const, updateCost: updateProductCost.value } : { reason: stockInReason.value.trim() }),
      lines: lines.value.map((line) => ({
        productId: line.productId,
        quantity: line.quantity,
        ...(stockType.value === 'PURCHASE' && line.unitCost ? { unitCost: line.unitCost } : {}),
      })),
    })
    dialog.value = null
    await Promise.all([load(), loadSummaries()])
    toast.success(t('stock.stockInSuccess'))
    const changed = result.costUpdates?.length ?? 0
    if (changed) toast.info(t('stock.costUpdated', { count: changed }, changed))
  } catch (error) {
    const apiError = toApiError(error)
    toast.error(t(apiError.isNetworkError ? 'errors.network' : apiError.status === 400 ? 'stock.invalid' : 'errors.unexpected'))
  } finally { saving.value = false }
}
function beginStockOut(item?: ProductStock) {
  if (!canEditStock.value) return
  outProductId.value = item?.id ?? items.value[0]?.id ?? ''
  outQuantity.value = ''
  outReason.value = ''
  outNote.value = ''
  dialog.value = 'stockOut'
}
/** "Other" says nothing by itself, so it needs a note (the backend requires it too). */
const missingNote = computed(() => outReason.value === 'OTHER' && !outNote.value.trim())
async function saveStockOut() {
  if (!canEditStock.value || !locationId.value || !outProductId.value || !isQuantity(outQuantity.value) || !outReason.value || missingNote.value) return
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
  <div class="relative flex h-full min-h-0 min-w-0 flex-col rounded-xl bg-white">
    <!-- One row: a button per location with its units on hand, then the actions on the right. -->
    <header class="flex shrink-0 flex-wrap items-center gap-2 px-4 pt-4">
      <!-- The location tabs: centred on their own line on a phone. -->
      <div class="flex w-full flex-wrap justify-center gap-2 sm:w-auto">
        <button
          v-for="location in locations"
          :key="location.id"
          type="button"
          :aria-pressed="locationId === location.id"
          class="flex min-h-11 items-center gap-3 rounded-lg border px-4 text-sm font-semibold transition-colors"
          :class="
            locationId === location.id
              ? 'border-brand-600 bg-brand-600 text-white'
              : 'border-slate-200 bg-white text-slate-900 hover:border-brand-600 hover:bg-brand-50'
          "
          @click="locationId = location.id"
        >
          <span data-testid="location-name">{{ location.name }}</span>
          <span
            v-if="summaries.get(location.id)"
            class="text-base font-bold tabular-nums"
            data-testid="location-units"
          >
            {{ formatUnits(summaries.get(location.id)!.quantity) }}
            <span class="sr-only">{{ t('stock.locationUnits') }}</span>
          </span>
        </button>
      </div>
      <div v-if="!readonly" class="ml-auto flex flex-wrap justify-end gap-2">
        <BaseButton variant="outline" data-testid="stock-history" @click="router.push({ name: 'stockHistory' })"><BaseIcon name="history" class="size-4" />{{ t('stockHistory.open') }}</BaseButton>
        <AddButton :label="t('stock.stockIn')" v-if="canEditStock" @click="beginStockIn" />
      </div>
    </header>

    <!-- Click to list only those products; click again for all of them. -->
    <AlertBanner
      v-if="!loading && lowCount > 0"
      class="mt-4"
      icon="cube"
      :message="t('stock.lowStockBanner', { count: lowCount }, lowCount)"
      :action="t(lowOnly ? 'common.showAll' : 'common.showThem')"
      :pressed="lowOnly"
      data-testid="low-stock-banner"
      @click="toggleLowOnly"
    />

    <section class="flex min-h-0 min-w-0 flex-1 flex-col">
      <!-- Search on the left, filters on the right (centred on a phone). -->
      <div class="flex shrink-0 flex-wrap items-center justify-center gap-3 p-4 sm:justify-end">
        <BaseSearchInput v-model="search" :label="t('stock.search')" :placeholder="t('stock.searchPlaceholder')" class="w-full min-w-0 sm:w-72" />
        <div class="hidden flex-1 sm:block" />
        <BaseSelect v-model="category" :label="t('stock.allCategories')" class="w-full sm:!w-44"><option value="">{{ t('stock.allCategories') }}</option><option v-for="item in categories" :key="item" :value="item">{{ item }}</option></BaseSelect>
        <BaseSelect v-if="showSupplier" v-model="supplierFilter" :label="t('stock.allSuppliers')" class="w-full sm:!w-44"><option value="">{{ t('stock.allSuppliers') }}</option><option v-for="supplier in tableSuppliers" :key="supplier.id" :value="supplier.id">{{ supplier.code }} · {{ supplier.name }}</option></BaseSelect>
        <BaseSelect v-model="stockStatus" :label="t('catalog.status')" class="w-full sm:!w-40"><option value="">{{ t('catalog.statusAll') }}</option><option v-for="value in STATUS_FILTERS" :key="value" :value="value">{{ t(`products.stockStatus.${value}`) }}</option></BaseSelect>
      </div>

      <div class="mx-4 mb-4 flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-slate-300">
      <BaseTable :columns="columns" :rows="rows" :loading="loading" row-key="id" flush fill nowrap min-width="68rem" :empty-text="search || category || stockStatus || supplierFilter ? t('catalog.emptyFiltered') : t('products.empty')">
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
              <p class="text-xs text-slate-500">{{ row.code }}</p>
            </div>
            <span v-if="!row.isActive" class="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">{{ t('catalog.inactive') }}</span>
          </div>
        </template>
        <template #cell-category="{ row }">{{ productCategory(row) }}</template>
        <template #cell-unit="{ row }">
          {{ unitName(row.unit, locale) }}
          <span v-if="row.miniPerUnit" class="block text-xs text-slate-500">{{ t('products.mini.contains', { count: row.miniPerUnit, unit: unitName(row.miniUnit, locale) }) }}</span>
        </template>
        <template #cell-lastSupplier="{ row }">
          <template v-if="row.lastSupplier">
            <p class="text-slate-900">{{ row.lastSupplier.name }}</p>
          </template>
          <span v-else class="text-slate-400" :title="t('stock.noSupplier')">—</span>
        </template>
        <template #cell-buyPrice="{ row }">{{ formatMoney(row.buyPrice, { locale: settings.intlLocale }) }}</template>
        <template #cell-sellPrice="{ row }">
          {{ formatMoney(row.sellPrice, { locale: settings.intlLocale }) }}
          <span
            v-if="row.miniSellPrice"
            class="block text-xs font-normal text-slate-500"
            data-testid="mini-price"
            >{{ formatMoney(row.miniSellPrice, { locale: settings.intlLocale }) }} / {{ unitName(row.miniUnit, locale) }}</span
          >
        </template>
        <template #cell-quantity="{ row }">
          <span :class="row.stockStatus === StockStatus.OUT ? 'text-red-600' : 'text-slate-900'">{{ stockText(row, row.quantity) }}</span>
          <span v-if="row.held !== '0.000'" class="block text-xs font-normal text-slate-500">{{ t('products.availableQty', { qty: stockText(row, row.available) }) }}</span>
        </template>
        <template #cell-stockUpdatedAt="{ row }"><span class="text-slate-500">{{ formatDate(row.stockUpdatedAt, 'date', settings.intlLocale) }}</span></template>
        <template #cell-stockStatus="{ row }"><StockStatusBadge :status="row.stockStatus" /></template>
        <template #cell-actions="{ row }">
          <BaseIconButton
            icon="stockOut"
            icon-class="size-6"
            :label="t('stock.stockOut')"
            :name="productName(row)"
            :disabled="saving"
            data-testid="stock-out"
            @click="beginStockOut(row)"
          />
        </template>
      </BaseTable>
      </div>

      <BasePagination class="shrink-0" :page="page" :total-pages="totalPages" :total="filtered.length" :limit="limit" :disabled="loading" @update:page="page = $event" @update:limit="limit = $event" />
    </section>

    <BaseImageViewer v-model:open="viewerOpen" :src="viewing?.imageUrl ?? viewing?.thumbnailUrl ?? null" :alt="viewing ? productName(viewing) : undefined" />

    <BaseModal v-model:open="dialogOpen" :title="t(dialog === 'stockIn' ? 'stock.stockInTitle' : 'stock.stockOutTitle')" size="md" :placement="dialog === 'stockIn' ? 'right' : 'center'">
      <!-- Stock in is a drawer from the right, like Add user, with Cancel / Save stuck to the bottom. -->
      <form v-if="dialog === 'stockIn'" class="flex min-h-full flex-col" @submit.prevent="saveStockIn">
        <div class="space-y-4 pb-6">
        <BaseSelect v-model="stockType" :label="t('stock.stockType')"><option value="PURCHASE">{{ t('stock.purchase') }}</option><option value="ADJUSTMENT">{{ t('stock.adjustment') }}</option></BaseSelect>
        <BaseSelect v-if="stockType === 'PURCHASE'" v-model="supplierId" :label="t('stock.supplier')" required><option disabled value="">{{ t('stock.selectSupplier') }}</option><option v-for="supplier in suppliers" :key="supplier.id" :value="supplier.id">{{ supplier.code }} · {{ supplier.name }}</option></BaseSelect>
        <BaseInput v-if="stockType === 'ADJUSTMENT'" v-model="stockInReason" :label="t('stock.adjustmentReason')" required />
        <div class="space-y-3"><div class="flex items-center justify-between"><h3 class="font-semibold">{{ t('stock.productLines') }}</h3><BaseButton type="button" size="sm" variant="secondary" @click="addLine"><BaseIcon name="add" class="size-4" />{{ t('stock.addLine') }}</BaseButton></div>
          <div v-for="(line, index) in lines" :key="index" class="grid items-end gap-3 rounded-lg border border-slate-200 p-3" :class="stockType === 'PURCHASE' ? 'sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]' : 'sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]'">
            <BaseSelect v-model="line.productId" :label="t('stock.product')" required :add-label="t('stock.createProduct')" @add="createProductFor(line)" @update:model-value="chooseProduct(line)"><option disabled value="">{{ t('stock.selectProduct') }}</option><option v-for="product in stockInProducts" :key="product.id" :value="product.id">{{ productName(product) }} · {{ product.code }}</option></BaseSelect>
            <BaseInput v-model="line.unitCost" type="text" inputmode="decimal" grouped v-if="stockType === 'PURCHASE'" :label="t('stock.unitCost')" :placeholder="t('stock.unitCostPlaceholder')" required />
            <div v-if="lineProduct(line)?.miniPerUnit" class="flex flex-col gap-1.5 sm:col-span-full">
              <p class="text-sm font-medium text-slate-700">{{ t('stock.quantity') }} <RequiredMark /></p>
              <UnitQuantityInput v-model="line.quantity" :product="lineProduct(line)!" :label="t('stock.quantity')" />
              <p v-if="stockType === 'PURCHASE'" class="text-sm text-slate-500">{{ t('products.mini.costPer', { unit: unitName(lineProduct(line)!.unit, locale) }) }}</p>
            </div>
            <BaseInput v-else v-model="line.quantity" type="text" inputmode="decimal" grouped :label="t('stock.quantity')" required />
            <p v-if="costWarning(line)" class="text-sm text-amber-700 sm:col-span-full" data-testid="cost-warning">{{ costWarning(line) }}</p>
            <div v-if="lines.length > 1" class="flex justify-end sm:col-span-full"><BaseButton type="button" variant="ghost-danger" @click="lines.splice(index, 1)">{{ t('stock.removeLine') }}</BaseButton></div>
          </div>
        </div>
        <label v-if="stockType === 'PURCHASE'" class="flex min-h-11 items-start gap-3 rounded-lg bg-slate-50 p-3">
          <input v-model="updateProductCost" type="checkbox" class="mt-1 size-4 shrink-0" data-testid="update-cost" />
          <span>
            <span class="block font-medium text-slate-900">{{ t('stock.updateCost') }}</span>
            <span class="block text-sm text-slate-500">{{ t('stock.updateCostHint') }}</span>
          </span>
        </label>
        </div>
        <div class="sticky -bottom-4 -mx-5 -mb-4 mt-auto flex justify-end gap-2 border-t border-slate-200 bg-white px-5 py-4">
          <BaseButton type="button" variant="secondary" @click="dialogOpen = false">{{ t('common.cancel') }}</BaseButton>
          <BaseButton type="submit" :disabled="!validStockIn()" :loading="saving">{{ t('stock.confirmStockIn') }}</BaseButton>
        </div>
      </form>
      <form v-else class="space-y-4" @submit.prevent="saveStockOut">
        <BaseSelect v-model="outProductId" :label="t('stock.product')" required><option v-for="product in items" :key="product.id" :value="product.id">{{ productName(product) }} · {{ product.code }} · {{ stockText(product, product.quantity) }}</option></BaseSelect>
        <div v-if="outProduct?.miniPerUnit" class="flex flex-col gap-1.5">
          <p class="text-sm font-medium text-slate-700">{{ t('stock.quantity') }} <RequiredMark /></p>
          <UnitQuantityInput :key="outProduct.id" v-model="outQuantity" :product="outProduct" :label="t('stock.quantity')" />
        </div>
        <BaseInput v-else v-model="outQuantity" type="text" inputmode="decimal" grouped :label="t('stock.quantity')" :placeholder="t('stock.quantityPlaceholder')" required />
        <BaseSelect v-model="outReason" :label="t('stock.reason')" required><option value="" disabled>{{ t('stock.selectReason') }}</option><option value="DAMAGED">{{ t('stock.reasonDamaged') }}</option><option value="LOST">{{ t('stock.reasonLost') }}</option><option value="OTHER">{{ t('stock.reasonOther') }}</option></BaseSelect>
        <BaseInput v-model="outNote" :label="t('stock.note')" :required="outReason === 'OTHER'" :optional="outReason !== 'OTHER'" :placeholder="t('stock.notePlaceholder')" />
      </form>
      <template v-if="dialog === 'stockOut'" #footer="{ close }"><BaseButton type="button" variant="secondary" @click="close">{{ t('common.cancel') }}</BaseButton><BaseButton type="button" :disabled="!outReason || missingNote || !outProductId || !isQuantity(outQuantity)" :loading="saving" @click="saveStockOut">{{ t('stock.confirmStockOut') }}</BaseButton></template>
    </BaseModal>

    <ProductEditorModal
      v-model:open="productEditorOpen"
      v-model:categories="productCategories"
      v-model:units="productUnits"
      :product="null"
      @saved="chooseCreatedProduct"
    />
  </div>
</template>
