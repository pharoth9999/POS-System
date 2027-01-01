<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import ActiveStatusButton from '@/components/base/ActiveStatusButton.vue'
import BaseButton from '@/components/base/BaseButton.vue'
import BaseIcon from '@/components/base/BaseIcon.vue'
import BaseImageViewer from '@/components/base/BaseImageViewer.vue'
import BaseModal from '@/components/base/BaseModal.vue'
import BasePagination from '@/components/base/BasePagination.vue'
import BaseSearchInput from '@/components/base/BaseSearchInput.vue'
import BaseSelect from '@/components/base/BaseSelect.vue'
import BaseTable from '@/components/base/BaseTable.vue'
import RowEditDeleteActions from '@/components/base/RowEditDeleteActions.vue'
import ProductEditorModal from '@/components/products/ProductEditorModal.vue'
import { useMoney } from '@/composables/useMoney'
import { usePagination } from '@/composables/usePagination'
import { useToast } from '@/composables/useToast'
import { categoryService } from '@/services/categoryService'
import { locationService } from '@/services/locationService'
import { toApiError } from '@/services/api'
import { productService } from '@/services/productService'
import { stockService } from '@/services/stockService'
import { unitService } from '@/services/unitService'
import { fetchAllPages } from '@/utils/pagination'
import { productErrorKey as errorKey } from '@/utils/productErrors'
import {
  type Category,
  type Location,
  LocationType,
  type Product,
  type ProductExportFormat,
  type ProductStock,
  type ProductStockQuery,
  type ProductUsage,
  StockStatus,
  type TableColumn,
  type Unit,
} from '@/types'
import { saveFile } from '@/utils/download'
import { stockLabel, unitName } from '@/utils/quantity'
import { useSettingsStore } from '@/stores/settingsStore'

type Row = ProductStock & { actions?: never }
type Editor = { product: Product | null }

/** The status filter: a stock status, or `inactive` for deactivated products. */
const STATUS_FILTERS = [StockStatus.IN_STOCK, StockStatus.LOW, StockStatus.OUT] as const
type StatusFilter = '' | StockStatus | 'inactive'

const { t, locale } = useI18n()
const { format } = useMoney()
const toast = useToast()
const pager = usePagination({ limit: 10 })
const settings = useSettingsStore()

const rows = ref<Row[]>([])
const locations = ref<Location[]>([])
const categories = ref<Category[]>([])
const units = ref<Unit[]>([])
const locationId = ref('')
const search = ref('')
const categoryId = ref('')
const status = ref<StatusFilter>('')
const loading = ref(false)
const catalogLoading = ref(true)
const listError = ref('')
const catalogError = ref('')
const saving = ref(false)
const exporting = ref(false)
const editor = ref<Editor | null>(null)
const statusTarget = ref<Product | null>(null)
/** The product whose image is shown full screen. */
const viewing = ref<Row | null>(null)
const viewerOpen = computed({
  get: () => viewing.value !== null,
  set: (isOpen) => {
    if (!isOpen) viewing.value = null
  },
})
const deleteTarget = ref<Row | null>(null)
/** Set when the delete was refused (409): something started using the product meanwhile. */
const deleteBlocked = ref(false)
let listRequest = 0

const columns = computed<TableColumn<Row>[]>(() => [
  { key: 'nameKm', label: t('products.product'), class: 'min-w-56' },
  { key: 'category', label: t('products.category') },
  { key: 'unit', label: t('products.unit') },
  { key: 'buyPrice', label: t('products.cost'), align: 'right', class: 'whitespace-nowrap' },
  { key: 'sellPrice', label: t('products.sellPrice'), align: 'right', class: 'whitespace-nowrap' },
  { key: 'quantity', label: t('products.stock'), align: 'right' },
  { key: 'isActive', label: t('catalog.status'), align: 'center' },
  { key: 'actions', label: t('catalog.actions'), align: 'right' },
])

function displayName(item: Pick<Product, 'nameKm' | 'nameEn'>) {
  return locale.value === 'en' ? item.nameEn || item.nameKm : item.nameKm
}

const location = computed(() => locations.value.find((item) => item.id === locationId.value))

const catalogReady = computed(() => !catalogLoading.value && !catalogError.value)
const canAdd = computed(
  () =>
    catalogReady.value &&
    categories.value.some((category) => category.isActive) &&
    units.value.some((unit) => unit.isActive),
)

/** The filters shared by the list and the export. */
const filters = computed(() => ({
  ...(pager.search.value ? { search: pager.search.value } : {}),
  ...(categoryId.value ? { categoryId: categoryId.value } : {}),
  ...(status.value === 'inactive' ? { isActive: false } : {}),
}))

const query = computed<ProductStockQuery | null>(() =>
  locationId.value
    ? {
        ...pager.query.value,
        ...filters.value,
        locationId: locationId.value,
        ...(status.value && status.value !== 'inactive' ? { stockStatus: status.value } : {}),
      }
    : null,
)
const filtered = computed(() => !!(pager.search.value || categoryId.value || status.value))

async function loadProducts() {
  const current = query.value
  if (!current) return
  const request = ++listRequest
  loading.value = true
  listError.value = ''
  try {
    const result = await stockService.products(current)
    if (request !== listRequest) return
    pager.setMeta(result.meta)
    if (pager.page.value > pager.totalPages.value) {
      pager.goTo(pager.totalPages.value)
      return
    }
    rows.value = result.items
  } catch (error: unknown) {
    if (request !== listRequest) return
    rows.value = []
    listError.value = errorKey(error)
  } finally {
    if (request === listRequest) loading.value = false
  }
}

async function loadLocations() {
  try {
    locations.value = (await locationService.list()).filter(
      (item) => item.isActive && item.type !== LocationType.TRANSIT,
    )
    // The page shows stock at the first location (Warehouse A); the Stock page covers the rest.
    locationId.value = locations.value[0]?.id ?? ''
  } catch (error: unknown) {
    listError.value = errorKey(error)
  }
}

async function loadCatalog() {
  catalogLoading.value = true
  catalogError.value = ''
  try {
    const [loadedCategories, loadedUnits] = await Promise.all([
      fetchAllPages(categoryService.list),
      fetchAllPages(unitService.list),
    ])
    categories.value = loadedCategories
    units.value = loadedUnits
  } catch (error: unknown) {
    catalogError.value = errorKey(error)
  } finally {
    catalogLoading.value = false
  }
}

function retry() {
  if (locations.value.length) void loadProducts()
  else void loadLocations()
}

watch(search, (value, _, onCleanup) => {
  const timer = setTimeout(() => {
    pager.resetToFirstPage()
    pager.search.value = value.trim()
  }, 250)
  onCleanup(() => clearTimeout(timer))
})
watch([categoryId, status], pager.resetToFirstPage, { flush: 'sync' })
watch(query, () => void loadProducts(), { immediate: true })
onMounted(() => {
  void loadLocations()
  void loadCatalog()
})

/** "37 sales and stock history", translated; '' when nothing uses the product. */
function usageSummary(usage: ProductUsage): string {
  const parts = [
    usage.sales && t('products.usage.sales', usage.sales),
    usage.purchases && t('products.usage.purchases', usage.purchases),
    usage.transfers && t('products.usage.transfers', usage.transfers),
    (usage.stockMovements || usage.stockLevels) && t('products.usage.stock'),
  ].filter((part): part is string => Boolean(part))
  return new Intl.ListFormat(settings.intlLocale, { type: 'conjunction' }).format(parts)
}

/** Why this product can't be deleted (what uses it); undefined when nothing does. */
function deleteBlockedReason(row: Row): string | undefined {
  const summary = usageSummary(row.usage)
  return summary ? t('products.usage.blocked', { summary }) : undefined
}

function onAction(row: Row, key: string) {
  if (key === 'edit') openEditor(row)
  else if (key === 'delete') {
    deleteBlocked.value = false
    deleteTarget.value = row
  } else statusTarget.value = row
}

function closeDelete(open = false) {
  if (!open && !saving.value) deleteTarget.value = null
}

async function deleteProduct() {
  const current = deleteTarget.value
  if (saving.value || !current) return
  saving.value = true
  try {
    await productService.remove(current.id)
    deleteTarget.value = null
    toast.success(t('products.deleted'))
    await loadProducts()
  } catch (error: unknown) {
    // Used since the list loaded: explain, offer to deactivate, and refresh the counts.
    if (toApiError(error).status === 409) {
      deleteBlocked.value = true
      void loadProducts()
    } else toast.error(t(errorKey(error)))
  } finally {
    saving.value = false
  }
}

function deactivateInstead() {
  const current = deleteTarget.value
  deleteTarget.value = null
  if (current?.isActive) statusTarget.value = current
}

function openEditor(product: Product | null = null) {
  editor.value = { product }
}

const editorOpen = computed({
  get: () => editor.value !== null,
  set: (isOpen: boolean) => {
    if (!isOpen) editor.value = null
  },
})

function closeStatus(open = false) {
  if (!open && !saving.value) statusTarget.value = null
}

async function changeStatus() {
  const current = statusTarget.value
  if (saving.value || !current) return
  const isActive = !current.isActive
  saving.value = true
  try {
    await productService.setActive(current.id, { isActive })
    statusTarget.value = null
    toast.success(t(isActive ? 'products.activated' : 'products.deactivated'))
    await loadProducts()
  } catch (error: unknown) {
    toast.error(t(errorKey(error)))
  } finally {
    saving.value = false
  }
}

/** The Export dropdown only picks a format: choosing one downloads the file and the box resets. */
const exportFormat = computed({
  get: () => '',
  set: (format: string) => {
    if (format) void exportProducts(format)
  },
})

async function exportProducts(format: string) {
  if (exporting.value) return
  exporting.value = true
  try {
    const { blob, fileName } = await productService.exportFile(
      format as ProductExportFormat,
      filters.value,
    )
    saveFile(blob, fileName)
  } catch (error: unknown) {
    toast.error(t(errorKey(error)))
  } finally {
    exporting.value = false
  }
}
</script>

<template>
  <!-- Fills the screen like TransfersView: the card reaches the bottom and only the rows scroll. -->
  <section class="flex min-h-[36rem] min-w-0 flex-col gap-4 h-page">
    <div
      v-if="catalogError"
      role="alert"
      class="flex flex-wrap items-center gap-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700"
    >
      {{ t('products.catalogLoadError') }} {{ t(catalogError) }}
      <button type="button" class="font-semibold underline" @click="loadCatalog">
        {{ t('common.retry') }}
      </button>
    </div>
    <p v-else-if="catalogReady && !canAdd" class="text-sm text-slate-600">
      {{ t('products.catalogRequired') }}
    </p>
    <p v-if="listError" role="alert" class="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
      {{ t(listError) }}
      <button type="button" class="ml-2 font-semibold underline" @click="retry">
        {{ t('common.retry') }}
      </button>
    </p>

    <div class="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-xl bg-white shadow-xs">
      <div
        class="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-300 p-4"
      >
        <p class="text-sm text-slate-500">
          {{ location ? `${location.name} • ` : '' }}{{ t('products.count', pager.total.value) }}
        </p>
        <div class="ml-auto flex flex-wrap justify-end gap-2">
          <BaseSelect
            v-model="exportFormat"
            :label="t('products.export')"
            plain-placeholder
            :disabled="exporting"
            class="w-full sm:!w-40"
          >
            <option value="" disabled>{{ t('products.export') }}</option>
            <option value="xlsx">{{ t('products.exportXlsx') }}</option>
            <option value="csv">{{ t('products.exportCsv') }}</option>
          </BaseSelect>
          <!-- A phone shows only the +; the words still name the button for screen readers. -->
          <BaseButton :disabled="!canAdd || saving" @click="openEditor()">
            <BaseIcon name="add" class="size-5 sm:size-4" />
            <span class="sr-only sm:not-sr-only">{{ t('products.add') }}</span>
          </BaseButton>
        </div>
      </div>
      <div class="flex shrink-0 flex-wrap items-center justify-end gap-3 p-4">
        <BaseSearchInput
          v-model="search"
          :label="t('products.search')"
          :placeholder="t('products.searchPlaceholder')"
          class="w-full min-w-0 sm:w-72"
        />
        <div class="hidden flex-1 sm:block" />
        <BaseSelect
          v-model="categoryId"
          :label="t('products.categoryFilter')"
          :disabled="!catalogReady"
          class="w-full sm:!w-44"
        >
          <option value="">{{ t('products.allCategories') }}</option>
          <option v-for="category in categories" :key="category.id" :value="category.id">
            {{ displayName(category) }}
          </option>
        </BaseSelect>
        <BaseSelect
          v-model="status"
          :label="t('catalog.status')"
          class="w-full sm:!w-40"
        >
          <option value="">{{ t('catalog.statusAll') }}</option>
          <option v-for="value in STATUS_FILTERS" :key="value" :value="value">
            {{ t(`products.stockStatus.${value}`) }}
          </option>
          <option value="inactive">{{ t('catalog.inactive') }}</option>
        </BaseSelect>
      </div>

      <div
        class="mx-4 mb-4 flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-slate-300"
      >
        <BaseTable
          :columns="columns"
          :rows="rows"
          :loading="loading"
          row-key="id"
          flush
          fill
          min-width="64rem"
          :empty-text="filtered ? t('catalog.emptyFiltered') : t('products.empty')"
        >
          <template #cell-nameKm="{ row }">
            <div class="flex items-center gap-3">
              <div
                class="relative grid size-10 shrink-0 place-items-center overflow-hidden rounded-lg border border-slate-200 bg-slate-50"
              >
                <button
                  v-if="row.thumbnailUrl"
                  type="button"
                  class="absolute inset-0"
                  :aria-label="t('products.image.view', { name: displayName(row) })"
                  @click="viewing = row"
                >
                  <img
                    :src="row.thumbnailUrl"
                    alt=""
                    loading="lazy"
                    class="size-full object-cover"
                  />
                </button>
                <BaseIcon v-else name="photo" class="size-5 text-slate-300" />
              </div>
              <div class="min-w-0">
                <p class="font-medium text-slate-900">{{ displayName(row) }}</p>
                <p class="text-xs text-slate-500">{{ row.code }}</p>
              </div>
            </div>
          </template>
          <template #cell-category="{ row }">{{ displayName(row.category) }}</template>
          <template #cell-unit="{ row }">
            {{ displayName(row.unit) }}
            <span v-if="row.miniPerUnit" class="block text-xs text-slate-500">{{
              t('products.mini.contains', { count: row.miniPerUnit, unit: unitName(row.miniUnit, locale) })
            }}</span>
          </template>
          <template #cell-buyPrice="{ row }">{{ format(row.buyPrice) }}</template>
          <template #cell-sellPrice="{ row }">
            {{ format(row.sellPrice) }}
            <span
              v-if="row.miniSellPrice"
              class="block text-xs font-normal text-slate-500"
              data-testid="mini-price"
              >{{ format(row.miniSellPrice) }} / {{ unitName(row.miniUnit, locale) }}</span
            >
          </template>
          <template #cell-quantity="{ row }">
            <span
              :class="row.stockStatus === StockStatus.IN_STOCK ? 'text-slate-900' : 'text-red-600'"
            >
              {{ stockLabel(row.quantity, row, locale) }}
            </span>
            <span v-if="row.held !== '0.000'" class="block text-xs font-normal text-slate-500">
              {{ t('products.availableQty', { qty: stockLabel(row.available, row, locale) }) }}
            </span>
          </template>
          <template #cell-isActive="{ row }">
            <ActiveStatusButton
              :active="row.isActive"
              :name="displayName(row)"
              :disabled="saving"
              @toggle="onAction(row, row.isActive ? 'deactivate' : 'activate')"
            />
          </template>
          <template #cell-actions="{ row }">
            <RowEditDeleteActions
              :name="displayName(row)"
              :disabled="saving"
              :edit-disabled="!catalogReady"
              deletable
              :delete-disabled="!!deleteBlockedReason(row)"
              :delete-title="deleteBlockedReason(row)"
              @edit="onAction(row, 'edit')"
              @delete="onAction(row, 'delete')"
            />
          </template>
        </BaseTable>
      </div>

      <BasePagination
        class="shrink-0"
        :page="pager.page.value"
        :total-pages="pager.totalPages.value"
        :total="pager.total.value"
        :limit="pager.limit.value"
        :disabled="loading"
        @update:page="pager.goTo"
        @update:limit="pager.setLimit"
      />
    </div>

    <ProductEditorModal
      v-model:open="editorOpen"
      v-model:categories="categories"
      v-model:units="units"
      :product="editor?.product ?? null"
      @saved="loadProducts"
    />

    <BaseModal
      :open="!!statusTarget"
      :title="t(statusTarget?.isActive ? 'catalog.deactivate' : 'catalog.activate')"
      size="sm"
      :close-on-backdrop="false"
      @update:open="closeStatus"
    >
      <p v-if="statusTarget">
        {{
          t(statusTarget.isActive ? 'catalog.confirmDeactivate' : 'catalog.confirmActivate', {
            name: displayName(statusTarget),
          })
        }}
      </p>
      <p v-if="statusTarget?.isActive" class="mt-2 text-sm text-slate-500">
        {{ t('products.deactivateHint') }}
      </p>
      <template #footer>
        <BaseButton variant="secondary" :disabled="saving" @click="closeStatus()">
          {{ t('common.cancel') }}
        </BaseButton>
        <BaseButton
          :variant="statusTarget?.isActive ? 'danger' : 'primary'"
          :loading="saving"
          @click="changeStatus"
        >
          {{ t(statusTarget?.isActive ? 'catalog.deactivate' : 'catalog.activate') }}
        </BaseButton>
      </template>
    </BaseModal>

    <BaseModal
      :open="!!deleteTarget"
      :title="t('products.deleteTitle')"
      size="sm"
      :close-on-backdrop="false"
      @update:open="closeDelete"
    >
      <template v-if="deleteTarget">
        <p v-if="deleteBlocked" role="alert" class="text-red-700">
          {{ t('products.deleteRefused', { name: displayName(deleteTarget) }) }}
        </p>
        <template v-else>
          <p>{{ t('catalog.confirmDelete', { name: displayName(deleteTarget) }) }}</p>
          <p class="mt-2 text-sm text-slate-500">{{ t('products.deleteHint') }}</p>
        </template>
      </template>
      <template #footer>
        <BaseButton variant="secondary" :disabled="saving" @click="closeDelete()">
          {{ t('common.cancel') }}
        </BaseButton>
        <BaseButton
          v-if="deleteBlocked"
          variant="danger"
          :disabled="!deleteTarget?.isActive"
          @click="deactivateInstead"
        >
          {{ t('catalog.deactivateInstead') }}
        </BaseButton>
        <BaseButton v-else variant="danger" :loading="saving" @click="deleteProduct">
          {{ t('catalog.delete') }}
        </BaseButton>
      </template>
    </BaseModal>
    <BaseImageViewer
      v-model:open="viewerOpen"
      :src="viewing?.imageUrl ?? viewing?.thumbnailUrl ?? null"
      :alt="viewing ? displayName(viewing) : undefined"
    />
  </section>
</template>
