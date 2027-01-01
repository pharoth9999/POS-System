<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import BaseButton from '@/components/base/BaseButton.vue'
import BaseIconButton from '@/components/base/BaseIconButton.vue'
import BaseIcon from '@/components/base/BaseIcon.vue'
import BaseModal from '@/components/base/BaseModal.vue'
import BasePagination from '@/components/base/BasePagination.vue'
import BaseSearchInput from '@/components/base/BaseSearchInput.vue'
import BaseSelect from '@/components/base/BaseSelect.vue'
import BaseTable from '@/components/base/BaseTable.vue'
import { usePagination } from '@/composables/usePagination'
import { useToast } from '@/composables/useToast'
import { toApiError } from '@/services/api'
import { stockService } from '@/services/stockService'
import { supplierService } from '@/services/supplierService'
import { useSettingsStore } from '@/stores/settingsStore'
import type {
  StockInHistoryDetail,
  StockInHistoryEntry,
  StockInHistoryLine,
  StockInHistoryProduct,
  StockInHistoryQuery,
  Supplier,
  TableColumn,
} from '@/types'
import { formatDate } from '@/utils/formatDate'
import { formatMoney } from '@/utils/formatMoney'
import { stockLabel, unitLabel } from '@/utils/quantity'

/**
 * Stock-in history (Stock → History): one row per purchase or adjustment, newest first.
 * The date (or the product count) opens a window with every product line of that stock in.
 * Paged and filtered by the backend (GET /stock/in-history, GET /stock/in-history/:id). The trash
 * deletes a stock in (DELETE, after a confirmation): the backend takes its quantities back out.
 */
type Row = StockInHistoryEntry & { source?: never; actions?: never }

const { t } = useI18n()
const toast = useToast()
const settings = useSettingsStore()
const pager = usePagination({ limit: 20 })
const rows = ref<Row[]>([])
const suppliers = ref<Supplier[]>([])
const search = ref('')
const type = ref<'' | StockInHistoryEntry['type']>('')
const supplierId = ref('')
const loading = ref(false)
let request = 0

/** The stock in shown in the window; `detail` arrives after its lines load. */
const selected = ref<Row | null>(null)
const detail = ref<StockInHistoryDetail | null>(null)
const detailLoading = ref(false)
const detailOpen = computed({
  get: () => selected.value !== null,
  set: (open: boolean) => {
    if (!open) selected.value = null
  },
})

/** The stock in waiting for the delete confirmation, and why the API refused it. */
const deleting = ref<Row | null>(null)
const deleteError = ref('')
const deleteBusy = ref(false)
const deleteOpen = computed({
  get: () => deleting.value !== null,
  set: (open: boolean) => {
    if (!open) deleting.value = null
  },
})

const query = computed<StockInHistoryQuery>(() => ({
  ...pager.query.value,
  ...(type.value ? { type: type.value } : {}),
  ...(supplierId.value ? { supplierId: supplierId.value } : {}),
}))
const filtered = computed(() => Boolean(search.value || type.value || supplierId.value))

const columns = computed<TableColumn<Row>[]>(() => [
  { key: 'createdAt', label: t('stockHistory.date') },
  { key: 'type', label: t('stockHistory.type') },
  { key: 'source', label: t('stockHistory.source') },
  { key: 'products', label: t('stockHistory.products') },
  { key: 'totalCost', label: t('stockHistory.totalCost'), align: 'right' },
  { key: 'user', label: t('stockHistory.by') },
  { key: 'actions', label: t('stockHistory.actions'), align: 'right' },
])
const lineColumns = computed<TableColumn<StockInHistoryLine>[]>(() => [
  { key: 'product', label: t('stock.product') },
  { key: 'quantity', label: t('stock.quantity'), align: 'right' },
  { key: 'unitCost', label: t('stock.unitCost'), align: 'right' },
  { key: 'lineTotal', label: t('stockHistory.lineTotal'), align: 'right' },
])

function productName(product: StockInHistoryProduct) {
  return settings.locale === 'en' ? product.nameEn || product.nameKm : product.nameKm
}
/** With a mini unit the amount already names its units ("5 Case + 6 Can"). */
const unitName = (line: StockInHistoryLine) =>
  line.miniPerUnit ? '' : unitLabel(line.product.unit, settings.locale)
const lineQuantity = (line: StockInHistoryLine) =>
  stockLabel(line.quantity, { ...line.product, miniPerUnit: line.miniPerUnit }, settings.locale, settings.intlLocale)
function preview(row: Row) {
  const names = row.products.map(productName).join(', ')
  const rest = row.lineCount - row.products.length
  return rest > 0 ? `${names} ${t('stockHistory.more', { count: rest })}` : names
}
const money = (value: string) => formatMoney(value, { locale: settings.intlLocale })
const dateTime = (value: string) => formatDate(value, 'datetime', settings.intlLocale)

async function load() {
  const current = ++request
  loading.value = true
  try {
    const result = await stockService.inHistory(query.value)
    if (current !== request) return
    pager.setMeta(result.meta)
    if (pager.page.value > pager.totalPages.value) {
      pager.goTo(pager.totalPages.value)
      return
    }
    rows.value = result.items
  } catch (error: unknown) {
    if (current !== request) return
    rows.value = []
    toast.error(t(toApiError(error).isNetworkError ? 'errors.network' : 'stockHistory.loadError'))
  } finally {
    if (current === request) loading.value = false
  }
}

async function openEntry(row: Row) {
  selected.value = row
  detail.value = null
  detailLoading.value = true
  try {
    const result = await stockService.inHistoryEntry(row.id)
    if (selected.value?.id === row.id) detail.value = result
  } catch (error: unknown) {
    if (selected.value?.id !== row.id) return
    selected.value = null
    toast.error(t(toApiError(error).isNetworkError ? 'errors.network' : 'stockHistory.entryLoadError'))
  } finally {
    if (selected.value === null || selected.value.id === row.id) detailLoading.value = false
  }
}

function askDelete(row: Row) {
  deleteError.value = ''
  deleting.value = row
}

async function confirmDelete() {
  const target = deleting.value
  if (!target || deleteBusy.value) return
  deleteBusy.value = true
  try {
    await stockService.deleteStockIn(target.id)
    deleting.value = null
    toast.success(t('stockHistory.deleted'))
    await load()
  } catch (error: unknown) {
    const { status, isNetworkError } = toApiError(error)
    if (status === 409) deleteError.value = t('stockHistory.deleteUsed')
    else deleteError.value = t(isNetworkError ? 'errors.network' : 'errors.unexpected')
  } finally {
    deleteBusy.value = false
  }
}

watch(search, (value, _, onCleanup) => {
  const timer = setTimeout(() => {
    pager.resetToFirstPage()
    pager.search.value = value.trim()
  }, 250)
  onCleanup(() => clearTimeout(timer))
})
watch([type, supplierId], pager.resetToFirstPage, { flush: 'sync' })
watch(query, () => void load(), { immediate: true })

onMounted(async () => {
  try {
    suppliers.value = await supplierService.active()
  } catch {
    // The supplier filter is optional; the history still loads without it.
  }
})
</script>

<template>
  <div class="flex h-full min-h-0 min-w-0 flex-col gap-3 sm:gap-5">
    <!-- As on the member page: the back link, then one white card with the title and the list. -->
    <div>
      <RouterLink
        :to="{ name: 'stock' }"
        class="inline-flex min-h-9 items-center gap-1 text-sm text-slate-500 hover:text-slate-800"
      >
        <BaseIcon name="chevron-left" class="inline size-4 align-[-0.2em]" /> {{ t('stockHistory.back') }}
      </RouterLink>
    </div>

    <section class="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-xl bg-white shadow-xs">
      <header class="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-300 p-4">
        <h1 class="text-2xl font-bold text-slate-900">{{ t('stockHistory.title') }}</h1>
        <p class="text-sm text-slate-500" data-testid="history-count">{{ t('stockHistory.count', pager.total.value) }}</p>
      </header>
      <div class="flex shrink-0 flex-wrap items-center gap-3 p-4">
        <BaseSearchInput
          v-model="search"
          :label="t('stockHistory.search')"
          :placeholder="t('stockHistory.searchPlaceholder')"
          class="w-full min-w-0 sm:w-72"
        />
        <div class="hidden flex-1 sm:block"></div>
        <BaseSelect v-model="type" :label="t('stockHistory.type')" hide-label class="w-full sm:!w-44">
          <option value="">{{ t('stockHistory.allTypes') }}</option>
          <option value="PURCHASE">{{ t('stock.purchase') }}</option>
          <option value="ADJUSTMENT">{{ t('stock.adjustment') }}</option>
        </BaseSelect>
        <BaseSelect v-model="supplierId" :label="t('stock.supplier')" hide-label class="w-full sm:!w-52">
          <option value="">{{ t('stock.allSuppliers') }}</option>
          <option v-for="supplier in suppliers" :key="supplier.id" :value="supplier.id">
            {{ supplier.code }} · {{ supplier.name }}
          </option>
        </BaseSelect>

      </div>
      <div class="mx-4 mb-4 flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-slate-300">
      <BaseTable
        :columns="columns"
        :rows="rows"
        :loading="loading"
        row-key="id"
        flush
        fill
        nowrap
        min-width="60rem"
        :row-class="() => 'hover:bg-brand-50'"
        :empty-text="filtered ? t('catalog.emptyFiltered') : t('stockHistory.empty')"
      >
        <template #cell-createdAt="{ row }">
          <button
            type="button"
            class="min-h-11 -ml-2 rounded-lg px-2 font-semibold text-brand-700 hover:text-brand-600"
            :aria-label="t('stockHistory.viewFor', { date: dateTime(row.createdAt) })"
            data-testid="history-open"
            @click="openEntry(row)"
          >
            {{ dateTime(row.createdAt) }}
          </button>
        </template>
        <template #cell-type="{ row }">
          <span
            class="inline-flex min-h-7 items-center rounded-full px-3 text-xs font-medium"
            :class="row.type === 'PURCHASE' ? 'bg-brand-50 text-brand-700' : 'bg-amber-50 text-amber-700'"
          >
            {{ t(row.type === 'PURCHASE' ? 'stock.purchase' : 'stock.adjustment') }}
          </span>
        </template>
        <template #cell-source="{ row }">
          <template v-if="row.supplier">
            <p class="text-slate-900">{{ row.supplier.name }}</p>
          </template>
          <span v-else-if="row.reason" class="text-slate-700">{{ row.reason }}</span>
          <span v-else class="text-slate-400">—</span>
        </template>
        <template #cell-products="{ row }">
          <button
            type="button"
            class="min-h-11 max-w-72 rounded-lg px-2 text-left"
            data-testid="history-products"
            @click="openEntry(row)"
          >
            <span class="block font-semibold text-brand-700">{{ t('stockHistory.productCount', row.lineCount) }}</span>
            <span class="block truncate text-xs text-slate-500">{{ preview(row) }}</span>
          </button>
        </template>
        <template #cell-totalCost="{ row }">
          <span class="font-semibold tabular-nums">{{ money(row.totalCost) }}</span>
        </template>
        <template #cell-user="{ row }">
          <span class="text-slate-700">{{ row.user?.fullName ?? t('stockHistory.system') }}</span>
        </template>
        <template #cell-actions="{ row }">
          <div class="flex items-center justify-end gap-1">
            <BaseIconButton
              icon="eye"
              icon-class="size-4.5"
              :label="t('stockHistory.view')"
              :name="dateTime(row.createdAt)"
              data-testid="history-view"
              @click="openEntry(row)"
            />
            <BaseIconButton
              icon="trash"
              tone="red"
              :label="t('catalog.delete')"
              :name="dateTime(row.createdAt)"
              data-testid="history-delete"
              @click="askDelete(row)"
            />
          </div>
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
    </section>

    <BaseModal
      v-model:open="detailOpen"
      size="lg"
      white-footer
      :title="selected ? t('stockHistory.detailTitle', { date: dateTime(selected.createdAt) }) : ''"
    >
      <template v-if="selected" #title-extra>
        <span
          class="inline-flex min-h-7 items-center rounded-full px-3 text-xs font-medium"
          :class="selected.type === 'PURCHASE' ? 'bg-brand-50 text-brand-700' : 'bg-amber-50 text-amber-700'"
        >
          {{ t(selected.type === 'PURCHASE' ? 'stock.purchase' : 'stock.adjustment') }}
        </span>
      </template>

      <div v-if="selected" class="space-y-4" data-testid="history-detail">
        <dl class="grid grid-cols-2 gap-3 rounded-xl bg-blue-50 p-4 text-sm">
          <div>
            <dt class="text-slate-500">{{ selected.supplier ? t('stock.supplier') : t('stock.reason') }}</dt>
            <dd class="font-medium text-slate-900">
              <template v-if="selected.supplier">{{ selected.supplier.name }} <span class="text-slate-500">· {{ selected.supplier.code }}</span></template>
              <template v-else>{{ selected.reason ?? '—' }}</template>
            </dd>
          </div>
          <div>
            <dt class="text-slate-500">{{ t('stockHistory.by') }}</dt>
            <dd class="font-medium text-slate-900">{{ selected.user?.fullName ?? t('stockHistory.system') }}</dd>
          </div>
        </dl>

        <BaseTable
          :columns="lineColumns"
          :rows="detail?.lines ?? []"
          :loading="detailLoading"
          row-key="id"
        >
          <template #cell-product="{ row }">
            <p class="font-semibold text-slate-900">{{ productName(row.product) }}</p>
            <p class="text-xs text-slate-500">{{ row.product.code }}</p>
          </template>
          <template #cell-quantity="{ row }">
            <span class="font-bold text-emerald-700 tabular-nums">+{{ lineQuantity(row) }}</span>
            <span class="ml-1 text-xs text-slate-500">{{ unitName(row) }}</span>
          </template>
          <template #cell-unitCost="{ row }"><span class="tabular-nums">{{ money(row.unitCost) }}</span></template>
          <template #cell-lineTotal="{ row }"><span class="font-semibold tabular-nums">{{ money(row.lineTotal) }}</span></template>
        </BaseTable>
      </div>

      <template #footer>
        <div class="flex w-full items-center justify-between gap-3">
          <p v-if="selected" class="text-base">
            <span class="text-slate-500">{{ t('stockHistory.totalCost') }}</span>
            <strong class="ml-2 text-brand-600 tabular-nums" data-testid="history-detail-total">{{ money(selected.totalCost) }}</strong>
          </p>
          <BaseButton variant="secondary" @click="detailOpen = false">{{ t('common.close') }}</BaseButton>
        </div>
      </template>
    </BaseModal>

    <BaseModal v-model:open="deleteOpen" :title="t('stockHistory.deleteTitle')" size="sm">
      <p class="leading-relaxed text-slate-700">
        {{ t('stockHistory.confirmDelete', { date: deleting ? dateTime(deleting.createdAt) : '' }) }}
      </p>
      <p v-if="deleteError" role="alert" class="mt-3 text-sm text-red-600">{{ deleteError }}</p>
      <template #footer>
        <BaseButton variant="secondary" @click="deleting = null">{{ t('common.cancel') }}</BaseButton>
        <BaseButton
          variant="danger"
          :loading="deleteBusy"
          data-testid="history-delete-confirm"
          @click="confirmDelete"
        >
          {{ t('catalog.delete') }}
        </BaseButton>
      </template>
    </BaseModal>
  </div>
</template>
