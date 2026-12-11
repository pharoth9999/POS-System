<script setup lang="ts">
import { computed, onMounted, ref, useTemplateRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import BaseActionMenu, { type ActionMenuItem } from '@/components/base/BaseActionMenu.vue'
import BaseButton from '@/components/base/BaseButton.vue'
import BaseIcon from '@/components/base/BaseIcon.vue'
import BaseImageViewer from '@/components/base/BaseImageViewer.vue'
import BaseModal from '@/components/base/BaseModal.vue'
import BasePagination from '@/components/base/BasePagination.vue'
import BaseSearchInput from '@/components/base/BaseSearchInput.vue'
import BaseSelect from '@/components/base/BaseSelect.vue'
import BaseTable from '@/components/base/BaseTable.vue'
import CatalogEntryForm, {
  type CatalogEntryValues,
} from '@/components/catalog/CatalogEntryForm.vue'
import ProductForm, { type ImageChange } from '@/components/products/ProductForm.vue'
import StockStatusBadge from '@/components/products/StockStatusBadge.vue'
import { useMoney } from '@/composables/useMoney'
import { usePagination } from '@/composables/usePagination'
import { useToast } from '@/composables/useToast'
import { toApiError } from '@/services/api'
import { categoryService } from '@/services/categoryService'
import { locationService } from '@/services/locationService'
import { productService } from '@/services/productService'
import { stockService } from '@/services/stockService'
import { unitService } from '@/services/unitService'
import {
  type Category,
  type CreateProductRequest,
  type Location,
  LocationType,
  type Paginated,
  type PaginationQuery,
  type Product,
  type ProductExportFormat,
  type ProductStock,
  type ProductStockQuery,
  type ProductUsage,
  StockStatus,
  type TableColumn,
  type Unit,
  type UpdateProductRequest,
} from '@/types'
import { saveFile } from '@/utils/download'
import { formatQuantity } from '@/utils/quantity'
import { useSettingsStore } from '@/stores/settingsStore'

type Row = ProductStock & { actions?: never }
type Editor = { product: Product | null }
type CatalogItem = Category | Unit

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
const formError = ref('')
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
const productForm = useTemplateRef<InstanceType<typeof ProductForm>>('productForm')
/** The "+ Add category / unit" modal over the product form. */
const quickAdd = ref<'categories' | 'units' | null>(null)
/** Kept after closing, so the title doesn't change during the closing animation. */
const quickAddKind = ref<'categories' | 'units'>('categories')
const quickAddSaving = ref(false)
const quickAddError = ref('')
let listRequest = 0

const columns = computed<TableColumn<Row>[]>(() => [
  { key: 'nameKm', label: t('products.product'), class: 'min-w-56' },
  { key: 'code', label: t('products.sku') },
  { key: 'unit', label: t('products.unit') },
  { key: 'buyPrice', label: t('products.cost'), align: 'right', class: 'whitespace-nowrap' },
  { key: 'sellPrice', label: t('products.sellPrice'), align: 'right', class: 'whitespace-nowrap' },
  { key: 'quantity', label: t('products.stock'), align: 'right' },
  { key: 'stockStatus', label: t('catalog.status'), align: 'center' },
  { key: 'actions', label: t('catalog.actions'), align: 'right' },
])

function displayName(item: Pick<Product, 'nameKm' | 'nameEn'>) {
  return locale.value === 'en' ? item.nameEn || item.nameKm : item.nameKm
}

const location = computed(() => locations.value.find((item) => item.id === locationId.value))

function formOptions(items: CatalogItem[], current?: CatalogItem) {
  const available = items.filter((item) => item.isActive || item.id === current?.id)
  if (current && !available.some((item) => item.id === current.id)) available.push(current)
  return available.map((item) => ({
    id: item.id,
    label: item.isActive
      ? displayName(item)
      : t('products.inactiveOption', { name: displayName(item) }),
  }))
}

const categoryOptions = computed(() =>
  formOptions(categories.value, editor.value?.product?.category),
)
const unitOptions = computed(() => formOptions(units.value, editor.value?.product?.unit))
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

function errorKey(error: unknown) {
  const { status, isNetworkError } = toApiError(error)
  if (status === 400) return 'products.invalid'
  if (status === 404) return 'products.notFound'
  if (status === 409) return 'products.duplicateSku'
  return isNetworkError ? 'errors.network' : 'errors.unexpected'
}

function imageErrorKey(error: unknown) {
  const { status } = toApiError(error)
  if (status === 413) return 'products.image.tooLarge'
  if (status === 415) return 'products.image.wrongType'
  if (status === 503) return 'products.image.unavailable'
  return errorKey(error)
}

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

async function allCatalogItems<T>(list: (query: PaginationQuery) => Promise<Paginated<T>>) {
  const first = await list({ page: 1, limit: 100 })
  const rest = await Promise.all(
    Array.from({ length: Math.max(0, first.meta.totalPages - 1) }, (_, index) =>
      list({ page: index + 2, limit: 100 }),
    ),
  )
  return [first, ...rest].flatMap((page) => page.items)
}

async function loadCatalog() {
  catalogLoading.value = true
  catalogError.value = ''
  try {
    const [loadedCategories, loadedUnits] = await Promise.all([
      allCatalogItems(categoryService.list),
      allCatalogItems(unitService.list),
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

function actionItems(row: Row): ActionMenuItem[] {
  return [
    { key: 'edit', label: t('catalog.edit'), disabled: !catalogReady.value },
    row.isActive
      ? { key: 'deactivate', label: t('catalog.deactivate'), tone: 'danger' }
      : { key: 'activate', label: t('catalog.activate'), tone: 'success' },
    deleteItem(row),
  ]
}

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

/** Delete only for a product nothing uses; otherwise disabled, saying what uses it. */
function deleteItem(row: Row): ActionMenuItem {
  const summary = usageSummary(row.usage)
  if (!summary) return { key: 'delete', label: t('catalog.delete'), tone: 'danger' }
  return {
    key: 'delete',
    label: t('catalog.delete'),
    disabled: true,
    hint: t('products.usage.hint', { summary }),
    title: t('products.usage.blocked', { summary }),
  }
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
  formError.value = ''
  editor.value = { product }
}

function closeEditor(open = false) {
  if (!open && !saving.value) editor.value = null
}

function closeStatus(open = false) {
  if (!open && !saving.value) statusTarget.value = null
}

/**
 * Saves the details first, then the image. If only the image fails, the product is saved:
 * the editor closes and a toast says the image wasn't.
 */
async function saveProduct(body: CreateProductRequest, image: ImageChange) {
  if (saving.value || !editor.value) return
  const current = editor.value.product
  const changes: UpdateProductRequest = {}
  if (current) {
    for (const key of Object.keys(body) as (keyof CreateProductRequest)[]) {
      if (body[key] !== current[key]) changes[key] = body[key]
    }
    if (!Object.keys(changes).length && image === undefined) {
      closeEditor()
      return
    }
  }

  saving.value = true
  formError.value = ''
  let saved: Product | null = null
  try {
    if (!current) saved = await productService.create(body)
    else if (Object.keys(changes).length) saved = await productService.update(current.id, changes)
    else saved = current
  } catch (error: unknown) {
    formError.value = errorKey(error)
    saving.value = false
    return
  }

  try {
    if (image) await productService.uploadImage(saved.id, image)
    else if (image === null) await productService.removeImage(saved.id)
    toast.success(t(current ? 'products.updated' : 'products.created'))
  } catch (error: unknown) {
    toast.error(t('products.image.failed', { reason: t(imageErrorKey(error)) }))
  } finally {
    editor.value = null
    saving.value = false
  }
  await loadProducts()
}

function openQuickAdd(kind: 'categories' | 'units') {
  quickAddError.value = ''
  quickAddKind.value = kind
  quickAdd.value = kind
}

function closeQuickAdd(open = false) {
  if (!open && !quickAddSaving.value) quickAdd.value = null
}

/** Creates the category or unit, adds it to the lists and selects it in the product form. */
async function saveQuickAdd(values: CatalogEntryValues) {
  const kind = quickAdd.value
  if (!kind || quickAddSaving.value) return
  quickAddSaving.value = true
  quickAddError.value = ''
  try {
    if (kind === 'categories') {
      const created = await categoryService.create(values)
      categories.value = [...categories.value, created]
      productForm.value?.choose('categoryId', created.id)
    } else {
      const created = await unitService.create({
        ...values,
        abbreviation: values.abbreviation ?? '',
      })
      units.value = [...units.value, created]
      productForm.value?.choose('unitId', created.id)
    }
    quickAdd.value = null
    toast.success(t('catalog.created'))
  } catch (error: unknown) {
    const { status, isNetworkError } = toApiError(error)
    quickAddError.value =
      status === 409
        ? 'catalog.duplicate'
        : status === 400
          ? 'catalog.invalid'
          : isNetworkError
            ? 'errors.network'
            : 'errors.unexpected'
  } finally {
    quickAddSaving.value = false
  }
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
  <section
    class="flex min-h-[36rem] flex-col gap-4 h-[calc(100dvh-6.25rem-1px)] sm:h-[calc(100dvh-7.25rem-1px)] lg:h-[calc(100dvh-8.25rem-1px)]"
  >
    <div class="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 class="text-2xl font-bold tracking-tight text-slate-900">{{ t('nav.products') }}</h1>
        <p class="mt-1 text-sm text-slate-500">{{ t('products.description') }}</p>
      </div>
      <div class="flex flex-wrap gap-2">
        <BaseActionMenu
          :label="t('products.export')"
          :text="t('products.export')"
          icon="arrow-down-tray"
          :disabled="exporting"
          :items="[
            { key: 'xlsx', label: t('products.exportXlsx') },
            { key: 'csv', label: t('products.exportCsv') },
          ]"
          @select="exportProducts"
        />
        <BaseButton :disabled="!canAdd || saving" @click="openEditor()">
          <BaseIcon name="add" class="size-4" />
          {{ t('products.add') }}
        </BaseButton>
      </div>
    </div>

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

    <div
      class="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm"
    >
      <div class="flex shrink-0 flex-wrap items-center gap-3 border-b border-slate-100 p-3">
        <p class="text-sm text-slate-500">
          {{ location ? `${location.name} • ` : '' }}{{ t('products.count', pager.total.value) }}
        </p>
        <div class="hidden flex-1 sm:block" />
        <BaseSearchInput
          v-model="search"
          :label="t('products.search')"
          :placeholder="t('products.searchPlaceholder')"
          class="w-full sm:w-72"
        />
        <BaseSelect
          v-model="categoryId"
          :label="t('products.categoryFilter')"
          hide-label
          :disabled="!catalogReady"
          class="sm:!w-44"
        >
          <option value="">{{ t('products.allCategories') }}</option>
          <option v-for="category in categories" :key="category.id" :value="category.id">
            {{ displayName(category) }}
          </option>
        </BaseSelect>
        <BaseSelect v-model="status" :label="t('catalog.status')" hide-label class="sm:!w-40">
          <option value="">{{ t('catalog.statusAll') }}</option>
          <option v-for="value in STATUS_FILTERS" :key="value" :value="value">
            {{ t(`products.stockStatus.${value}`) }}
          </option>
          <option value="inactive">{{ t('catalog.inactive') }}</option>
        </BaseSelect>
      </div>

      <BaseTable
        :columns="columns"
        :rows="rows"
        :loading="loading"
        row-key="id"
        flush
        fill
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
                  class="size-full object-contain"
                />
              </button>
              <BaseIcon v-else name="photo" class="size-5 text-slate-300" />
            </div>
            <div class="min-w-0">
              <p class="font-semibold text-slate-900">{{ displayName(row) }}</p>
              <p class="text-xs text-slate-500">{{ displayName(row.category) }}</p>
            </div>
            <span
              v-if="!row.isActive"
              class="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600"
            >
              {{ t('catalog.inactive') }}
            </span>
          </div>
        </template>
        <template #cell-code="{ row }">
          <span class="text-slate-500">{{ row.code }}</span>
        </template>
        <template #cell-unit="{ row }">{{ displayName(row.unit) }}</template>
        <template #cell-buyPrice="{ row }">{{ format(row.buyPrice) }}</template>
        <template #cell-sellPrice="{ row }">{{ format(row.sellPrice) }}</template>
        <template #cell-quantity="{ row }">
          <span
            class="font-bold"
            :class="row.stockStatus === StockStatus.OUT ? 'text-red-600' : 'text-slate-900'"
          >
            {{ formatQuantity(row.quantity) }}
          </span>
          <span v-if="row.held !== '0.000'" class="block text-xs font-normal text-slate-500">
            {{ t('products.availableQty', { qty: formatQuantity(row.available) }) }}
          </span>
        </template>
        <template #cell-stockStatus="{ row }">
          <StockStatusBadge :status="row.stockStatus" />
        </template>
        <template #cell-actions="{ row }">
          <BaseActionMenu
            :label="t('catalog.actionsFor', { name: displayName(row) })"
            :items="actionItems(row)"
            :disabled="saving"
            @select="(key) => onAction(row, key)"
          />
        </template>
      </BaseTable>

      <BasePagination
        class="shrink-0 border-t border-slate-100"
        :page="pager.page.value"
        :total-pages="pager.totalPages.value"
        :total="pager.total.value"
        :limit="pager.limit.value"
        :disabled="loading"
        @update:page="pager.goTo"
        @update:limit="pager.setLimit"
      />
    </div>

    <BaseModal
      :open="!!editor"
      :title="t(editor?.product ? 'products.edit' : 'products.add')"
      placement="right"
      :close-on-backdrop="false"
      @update:open="closeEditor"
    >
      <ProductForm
        v-if="editor"
        ref="productForm"
        :product="editor.product"
        :categories="categoryOptions"
        :units="unitOptions"
        :saving="saving"
        :error="formError ? t(formError) : ''"
        @save="saveProduct"
        @cancel="closeEditor()"
        @add="openQuickAdd"
      />
    </BaseModal>

    <BaseModal
      :open="!!quickAdd"
      :title="t(`catalog.${quickAddKind}.add`)"
      :close-on-backdrop="false"
      @update:open="closeQuickAdd"
    >
      <CatalogEntryForm
        v-if="quickAdd"
        :kind="quickAdd"
        :saving="quickAddSaving"
        :error="quickAddError"
        @save="saveQuickAdd"
        @cancel="closeQuickAdd()"
      />
    </BaseModal>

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
