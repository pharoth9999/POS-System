<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import ActiveStatusButton from '@/components/base/ActiveStatusButton.vue'
import AddButton from '@/components/base/AddButton.vue'
import BaseButton from '@/components/base/BaseButton.vue'
import BaseModal from '@/components/base/BaseModal.vue'
import BasePagination from '@/components/base/BasePagination.vue'
import BaseSearchInput from '@/components/base/BaseSearchInput.vue'
import BaseSelect from '@/components/base/BaseSelect.vue'
import BaseTable from '@/components/base/BaseTable.vue'
import ConfirmDialog from '@/components/base/ConfirmDialog.vue'
import RowEditDeleteActions from '@/components/base/RowEditDeleteActions.vue'
import CatalogEntryForm from '@/components/catalog/CatalogEntryForm.vue'
import {
  CATALOG_KINDS,
  type CatalogKind,
  type CatalogRow,
  type CatalogValues,
} from '@/components/catalog/catalogKinds'
import SupplierForm from '@/components/catalog/SupplierForm.vue'
import { useDebouncedSearch, usePagedList } from '@/composables/usePagedList'
import { usePagination } from '@/composables/usePagination'
import { useToast } from '@/composables/useToast'
import { toApiError } from '@/services/api'
import type { TableColumn } from '@/types'

/**
 * The Categories, Units and Suppliers pages; what differs is in `catalogKinds.ts`. Delete works
 * only for an entry nothing uses; one in use can only be deactivated.
 */
const props = defineProps<{ kind: CatalogKind }>()

type Row = CatalogRow & { actions?: never }
type Dialog = { mode: 'create' } | { mode: 'edit' | 'status' | 'delete'; target: Row }

const { t } = useI18n()
const toast = useToast()
const pager = usePagination({ limit: 10 })
const config = computed(() => CATALOG_KINDS[props.kind])
const service = computed(() => config.value.service)

const search = useDebouncedSearch(pager)
/** '' = all statuses. Filtered by the backend (isActive), so paging stays correct. */
const status = ref<'' | 'active' | 'inactive'>('')
const query = computed(() => ({
  ...pager.query.value,
  ...(status.value ? { isActive: status.value === 'active' } : {}),
}))
watch(status, pager.resetToFirstPage, { flush: 'sync' })
const { rows, loading, error, load } = usePagedList<Row, typeof query.value>({
  pager,
  query,
  list: (current) => service.value.list(current),
  onError: (cause) => toast.error(t(errorKey(cause))),
})
const listError = computed(() => (error.value ? errorKey(error.value) : ''))

const saving = ref(false)
const formError = ref('')
const dialog = ref<Dialog | null>(null)

const columns = computed<TableColumn<Row>[]>(() => [
  ...config.value.columns.map(({ key, label }) => ({ key, label: t(label) })),
  { key: 'isActive', label: t('catalog.status'), align: 'center' },
  { key: 'actions', label: t('catalog.actions'), align: 'right' },
])

const formOpen = computed(() => dialog.value?.mode === 'create' || dialog.value?.mode === 'edit')
const editTarget = computed(() => (dialog.value?.mode === 'edit' ? dialog.value.target : null))
const statusTarget = computed(() => (dialog.value?.mode === 'status' ? dialog.value.target : null))
const deleteTarget = computed(() => (dialog.value?.mode === 'delete' ? dialog.value.target : null))
/** Set when the API refused the delete because something uses the entry (409). */
const deleteBlocked = ref(false)

const nameOf = (row: Row | null) => row?.nameKm ?? row?.name ?? ''

function errorKey(cause: unknown) {
  const { status: code, isNetworkError } = toApiError(cause)
  if (code === 409) return config.value.text.duplicate
  if (code === 400) return config.value.text.invalid
  if (code === 404) return 'catalog.notFound'
  return isNetworkError ? 'errors.network' : 'errors.unexpected'
}

function openForm(target?: Row) {
  formError.value = ''
  dialog.value = target ? { mode: 'edit', target } : { mode: 'create' }
}

function closeDialog(open = false) {
  if (!open && !saving.value) dialog.value = null
}

async function mutate(action: () => Promise<unknown>, successKey: string, showFormError = false) {
  if (saving.value) return
  saving.value = true
  try {
    await action()
    dialog.value = null
    toast.success(t(successKey))
    await load()
  } catch (cause: unknown) {
    const key = errorKey(cause)
    if (showFormError) formError.value = key
    toast.error(t(key))
  } finally {
    saving.value = false
  }
}

async function save(values: CatalogValues) {
  const target = editTarget.value
  formError.value = ''
  if (target) await mutate(() => service.value.update(target.id, values), 'catalog.updated', true)
  else await mutate(() => service.value.create(values), 'catalog.created', true)
}

/** Why this entry can't be deleted, e.g. "Used by 3 purchases. …"; undefined when it can. */
function deleteBlockedReason(row: Row): string | undefined {
  const count = row.productCount ?? row.purchaseCount ?? 0
  return count ? t(config.value.text.deleteBlocked, { count }, count) : undefined
}

function askDelete(target: Row) {
  deleteBlocked.value = false
  dialog.value = { mode: 'delete', target }
}

async function confirmDelete() {
  const target = deleteTarget.value
  if (!target || saving.value) return
  saving.value = true
  try {
    await service.value.remove(target.id)
    dialog.value = null
    toast.success(t('catalog.deleted'))
    await load()
  } catch (cause: unknown) {
    // Put in use since the list loaded: explain, offer to deactivate instead, and reload
    // so the row shows the current count.
    if (toApiError(cause).status === 409) {
      deleteBlocked.value = true
      void load()
    } else toast.error(t(errorKey(cause)))
  } finally {
    saving.value = false
  }
}

async function confirmStatus() {
  const target = statusTarget.value
  if (!target) return
  await mutate(
    () => service.value.setActive(target.id, { isActive: !target.isActive }),
    target.isActive ? 'catalog.deactivated' : 'catalog.activated',
  )
}
</script>

<template>
  <section class="flex min-h-[36rem] min-w-0 flex-col gap-4 h-page">
    <div v-if="listError" role="alert" class="flex flex-wrap items-center gap-3 text-red-700">
      {{ t(listError) }}
      <BaseButton variant="secondary" @click="load">{{ t('common.retry') }}</BaseButton>
    </div>

    <div class="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-xl bg-white shadow-xs">
      <div
        class="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-300 p-4"
      >
        <span class="text-sm text-slate-500" data-testid="catalog-count">
          {{ t(`nav.${kind}`) }} • {{ t('catalog.count', pager.total.value) }}
        </span>
        <AddButton
          class="ml-auto"
          :label="t(config.text.add)"
          :disabled="saving"
          @click="openForm()"
        />
      </div>
      <div class="flex shrink-0 flex-wrap items-center justify-end gap-3 p-4">
        <BaseSearchInput
          v-model="search"
          :label="t(config.text.searchLabel)"
          :placeholder="t(config.text.search)"
          class="w-full min-w-0 sm:w-80"
        />
        <div class="hidden flex-1 sm:block"></div>
        <BaseSelect v-model="status" :label="t('catalog.status')" class="w-full !text-sm sm:!w-48">
          <option value="">{{ t('catalog.statusAll') }}</option>
          <option value="active">{{ t('catalog.active') }}</option>
          <option value="inactive">{{ t('catalog.inactive') }}</option>
        </BaseSelect>
      </div>
      <div
        class="mx-4 mb-4 flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-xl border border-slate-300"
      >
        <BaseTable
          :columns="columns"
          :rows="rows"
          :loading="loading"
          row-key="id"
          flush
          fill
          min-width="36rem"
          :empty-text="search || status ? t('catalog.emptyFiltered') : ''"
        >
          <template #cell-nameKm="{ row }">
            <span class="font-semibold text-slate-900">{{ row.nameKm }}</span>
          </template>
          <template #cell-nameEn="{ row }">
            <span class="text-slate-600">{{ row.nameEn ?? '—' }}</span>
          </template>
          <template #cell-code="{ row }">
            <span class="text-sm text-slate-700">{{ row.code }}</span>
          </template>
          <template #cell-name="{ row }">
            <span class="font-semibold text-slate-900">{{ row.name }}</span>
          </template>
          <template #cell-isActive="{ row }">
            <ActiveStatusButton
              :active="row.isActive"
              :name="nameOf(row)"
              :disabled="saving"
              @toggle="dialog = { mode: 'status', target: row }"
            />
          </template>
          <template #cell-actions="{ row }">
            <RowEditDeleteActions
              :name="nameOf(row)"
              :disabled="saving"
              deletable
              :delete-disabled="!!deleteBlockedReason(row)"
              :delete-title="deleteBlockedReason(row)"
              @edit="openForm(row)"
              @delete="askDelete(row)"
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

    <BaseModal
      :open="formOpen"
      :title="t(editTarget ? config.text.edit : config.text.add)"
      :close-on-backdrop="false"
      @update:open="closeDialog"
    >
      <template v-if="formOpen">
        <SupplierForm
          v-if="kind === 'suppliers'"
          :entry="editTarget"
          :saving="saving"
          :error="formError"
          @save="save"
          @cancel="closeDialog()"
        />
        <CatalogEntryForm
          v-else
          :kind="kind"
          :entry="editTarget"
          :saving="saving"
          :error="formError"
          @save="save"
          @cancel="closeDialog()"
        />
      </template>
    </BaseModal>

    <ConfirmDialog
      :open="!!statusTarget"
      :title="t(statusTarget?.isActive ? 'catalog.deactivate' : 'catalog.activate')"
      :confirm-label="t(statusTarget?.isActive ? 'catalog.deactivate' : 'catalog.activate')"
      :variant="statusTarget?.isActive ? 'danger' : 'primary'"
      :loading="saving"
      :close-on-backdrop="false"
      @update:open="closeDialog"
      @confirm="confirmStatus"
    >
      <p>
        {{
          t(statusTarget?.isActive ? 'catalog.confirmDeactivate' : 'catalog.confirmActivate', {
            name: nameOf(statusTarget),
          })
        }}
      </p>
    </ConfirmDialog>

    <ConfirmDialog
      :open="!!deleteTarget"
      :title="t('catalog.delete')"
      :confirm-label="t('catalog.delete')"
      variant="danger"
      :loading="saving"
      :close-on-backdrop="false"
      @update:open="closeDialog"
      @confirm="confirmDelete"
    >
      <p v-if="deleteBlocked" role="alert" class="leading-relaxed text-slate-700">
        {{ t(config.text.inUse, { name: nameOf(deleteTarget) }) }}
      </p>
      <p v-else class="leading-relaxed">
        {{ t('catalog.confirmDelete', { name: nameOf(deleteTarget) }) }}
      </p>
      <template v-if="deleteBlocked" #action>
        <BaseButton
          v-if="deleteTarget?.isActive"
          variant="danger"
          :disabled="saving"
          @click="dialog = { mode: 'status', target: deleteTarget }"
        >
          {{ t('catalog.deactivateInstead') }}
        </BaseButton>
      </template>
    </ConfirmDialog>
  </section>
</template>
