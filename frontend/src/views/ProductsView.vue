<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import BaseButton from '@/components/base/BaseButton.vue'
import BaseIcon from '@/components/base/BaseIcon.vue'
import BaseInput from '@/components/base/BaseInput.vue'
import BaseModal from '@/components/base/BaseModal.vue'
import BaseSelect from '@/components/base/BaseSelect.vue'
import BaseTable from '@/components/base/BaseTable.vue'
import ProductForm from '@/components/products/ProductForm.vue'
import { useMoney } from '@/composables/useMoney'
import { usePagination } from '@/composables/usePagination'
import { useToast } from '@/composables/useToast'
import { toApiError } from '@/services/api'
import { categoryService } from '@/services/categoryService'
import { productService } from '@/services/productService'
import { unitService } from '@/services/unitService'
import type {
  Category,
  CreateProductRequest,
  Paginated,
  PaginationQuery,
  Product,
  TableColumn,
  Unit,
  UpdateProductRequest,
} from '@/types'

type Row = Product & { actions?: never }
type Editor = { product: Product | null }

const { t, locale } = useI18n()
const { format } = useMoney()
const toast = useToast()
const pager = usePagination()

const rows = ref<Row[]>([])
const categories = ref<Category[]>([])
const units = ref<Unit[]>([])
const search = ref('')
const categoryId = ref('')
const loading = ref(false)
const catalogLoading = ref(true)
const listError = ref('')
const catalogError = ref('')
const saving = ref(false)
const editor = ref<Editor | null>(null)
const formError = ref('')
const deactivateTarget = ref<Product | null>(null)
let listRequest = 0

const columns = computed<TableColumn<Row>[]>(() => [
  { key: 'code', label: t('products.sku') },
  { key: 'nameKm', label: t('products.name') },
  { key: 'category', label: t('products.category') },
  { key: 'unit', label: t('products.unit') },
  { key: 'buyPrice', label: t('products.cost'), align: 'right', class: 'whitespace-nowrap' },
  { key: 'sellPrice', label: t('products.sellPrice'), align: 'right', class: 'whitespace-nowrap' },
  { key: 'isActive', label: t('catalog.status') },
  { key: 'actions', label: t('catalog.actions'), align: 'right' },
])

function displayName(item: Pick<Product, 'nameKm' | 'nameEn'>) {
  return locale.value === 'en' ? item.nameEn || item.nameKm : item.nameKm
}

type CatalogItem = Category | Unit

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

const query = computed(() => ({
  ...pager.query.value,
  ...(categoryId.value ? { categoryId: categoryId.value } : {}),
}))

function errorKey(error: unknown) {
  const { status, isNetworkError } = toApiError(error)
  if (status === 400) return 'products.invalid'
  if (status === 404) return 'products.notFound'
  if (status === 409) return 'products.duplicateSku'
  return isNetworkError ? 'errors.network' : 'errors.unexpected'
}

async function loadProducts() {
  const request = ++listRequest
  loading.value = true
  listError.value = ''
  try {
    const result = await productService.list(query.value)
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

watch(search, (value, _, onCleanup) => {
  const timer = setTimeout(() => {
    pager.resetToFirstPage()
    pager.search.value = value.trim()
  }, 250)
  onCleanup(() => clearTimeout(timer))
})
watch(categoryId, pager.resetToFirstPage, { flush: 'sync' })
watch(query, () => void loadProducts(), { immediate: true })
onMounted(loadCatalog)

function openEditor(product: Product | null = null) {
  formError.value = ''
  editor.value = { product }
}

function closeEditor(open = false) {
  if (!open && !saving.value) editor.value = null
}

function closeDeactivation(open = false) {
  if (!open && !saving.value) deactivateTarget.value = null
}

async function saveProduct(body: CreateProductRequest) {
  if (saving.value || !editor.value) return
  const current = editor.value.product
  const changes: UpdateProductRequest = {}
  if (current) {
    for (const key of Object.keys(body) as (keyof CreateProductRequest)[]) {
      if (body[key] !== current[key]) changes[key] = body[key]
    }
    if (!Object.keys(changes).length) {
      closeEditor()
      return
    }
  }

  saving.value = true
  formError.value = ''
  try {
    if (current) await productService.update(current.id, changes)
    else await productService.create(body)
    editor.value = null
    toast.success(t(current ? 'products.updated' : 'products.created'))
    await loadProducts()
  } catch (error: unknown) {
    formError.value = errorKey(error)
  } finally {
    saving.value = false
  }
}

async function deactivateProduct() {
  const current = deactivateTarget.value
  if (saving.value || !current) return
  saving.value = true
  try {
    await productService.setActive(current.id, { isActive: false })
    deactivateTarget.value = null
    toast.success(t('products.deactivated'))
    await loadProducts()
  } catch (error: unknown) {
    toast.error(t(errorKey(error)))
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <section class="space-y-4">
    <div class="flex flex-wrap items-end justify-between gap-3">
      <h1 class="text-2xl font-bold text-slate-900">{{ t('nav.products') }}</h1>
      <BaseButton :disabled="!canAdd || saving" @click="openEditor()">
        <BaseIcon name="add" class="size-4" />
        {{ t('products.add') }}
      </BaseButton>
    </div>

    <div class="grid max-w-2xl gap-3 sm:grid-cols-2">
      <BaseInput v-model="search" type="search" maxlength="100" :label="t('products.search')" />
      <BaseSelect
        v-model="categoryId"
        :label="t('products.categoryFilter')"
        :disabled="!catalogReady"
      >
        <option value="">{{ t('products.allCategories') }}</option>
        <option v-for="category in categories" :key="category.id" :value="category.id">
          {{ displayName(category) }}
        </option>
      </BaseSelect>
    </div>

    <div v-if="catalogError" role="alert" class="flex flex-wrap items-center gap-3 text-red-700">
      {{ t('products.catalogLoadError') }} {{ t(catalogError) }}
      <BaseButton variant="secondary" @click="loadCatalog">{{ t('common.retry') }}</BaseButton>
    </div>
    <p v-else-if="catalogReady && !canAdd" class="text-sm text-slate-600">
      {{ t('products.catalogRequired') }}
    </p>
    <div v-if="listError" role="alert" class="flex flex-wrap items-center gap-3 text-red-700">
      {{ t(listError) }}
      <BaseButton variant="secondary" @click="loadProducts">{{ t('common.retry') }}</BaseButton>
    </div>

    <BaseTable :columns="columns" :rows="rows" :loading="loading" row-key="id">
      <template #cell-nameKm="{ row }">{{ displayName(row) }}</template>
      <template #cell-category="{ row }">{{ displayName(row.category) }}</template>
      <template #cell-unit="{ row }">{{ displayName(row.unit) }}</template>
      <template #cell-buyPrice="{ row }">{{ format(row.buyPrice) }}</template>
      <template #cell-sellPrice="{ row }">{{ format(row.sellPrice) }}</template>
      <template #cell-isActive="{ row }">
        <span
          class="inline-flex rounded-full px-2.5 py-1 text-xs font-medium"
          :class="row.isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-700'"
        >
          {{ t(row.isActive ? 'catalog.active' : 'catalog.inactive') }}
        </span>
      </template>
      <template #cell-actions="{ row }">
        <div class="flex flex-wrap justify-end gap-1">
          <BaseButton variant="ghost" :disabled="!catalogReady || saving" @click="openEditor(row)">
            {{ t('catalog.edit') }}
          </BaseButton>
          <BaseButton
            v-if="row.isActive"
            variant="secondary"
            :disabled="saving"
            @click="deactivateTarget = row"
          >
            {{ t('catalog.deactivate') }}
          </BaseButton>
        </div>
      </template>
      <template #empty>{{ t('products.empty') }}</template>
    </BaseTable>

    <div v-if="pager.totalPages.value > 1" class="flex flex-wrap items-center justify-end gap-2">
      <span class="text-sm text-slate-600">
        {{ t('common.pageOf', { page: pager.page.value, total: pager.totalPages.value }) }}
      </span>
      <BaseButton
        variant="secondary"
        :disabled="loading || !pager.hasPrev.value"
        @click="pager.prev"
      >
        {{ t('common.previous') }}
      </BaseButton>
      <BaseButton
        variant="secondary"
        :disabled="loading || !pager.hasNext.value"
        @click="pager.next"
      >
        {{ t('common.next') }}
      </BaseButton>
    </div>

    <BaseModal
      :open="!!editor"
      :title="t(editor?.product ? 'products.edit' : 'products.add')"
      size="lg"
      :close-on-backdrop="false"
      @update:open="closeEditor"
    >
      <ProductForm
        v-if="editor"
        :product="editor.product"
        :categories="categoryOptions"
        :units="unitOptions"
        :saving="saving"
        :error="formError ? t(formError) : ''"
        @save="saveProduct"
        @cancel="closeEditor()"
      />
    </BaseModal>

    <BaseModal
      :open="!!deactivateTarget"
      :title="t('catalog.deactivate')"
      size="sm"
      :close-on-backdrop="false"
      @update:open="closeDeactivation"
    >
      <p v-if="deactivateTarget">
        {{ t('catalog.confirmDeactivate', { name: displayName(deactivateTarget) }) }}
      </p>
      <template #footer>
        <BaseButton variant="secondary" :disabled="saving" @click="closeDeactivation()">
          {{ t('common.cancel') }}
        </BaseButton>
        <BaseButton variant="danger" :loading="saving" @click="deactivateProduct">
          {{ t('catalog.deactivate') }}
        </BaseButton>
      </template>
    </BaseModal>
  </section>
</template>
