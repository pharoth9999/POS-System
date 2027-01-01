<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import ActiveStatusButton from '@/components/base/ActiveStatusButton.vue'
import BaseButton from '@/components/base/BaseButton.vue'
import BaseIcon from '@/components/base/BaseIcon.vue'
import BaseInput from '@/components/base/BaseInput.vue'
import BaseModal from '@/components/base/BaseModal.vue'
import BasePagination from '@/components/base/BasePagination.vue'
import BaseSearchInput from '@/components/base/BaseSearchInput.vue'
import BaseSelect from '@/components/base/BaseSelect.vue'
import BaseTable from '@/components/base/BaseTable.vue'
import RowEditDeleteActions from '@/components/base/RowEditDeleteActions.vue'
import { usePagination } from '@/composables/usePagination'
import { useToast } from '@/composables/useToast'
import { toApiError } from '@/services/api'
import { supplierService } from '@/services/supplierService'
import type { Supplier, SupplierListItem, TableColumn } from '@/types'

/**
 * Suppliers (Catalog → Suppliers): only a code and a name. Same layout as the Categories and
 * Units pages (CatalogManagement). Delete works only for a supplier no purchase names;
 * one that a purchase names can only be deactivated.
 */
type Row = SupplierListItem & { actions?: never }
type Dialog = { mode: 'create' } | { mode: 'edit' | 'status' | 'delete'; target: Row }

const CODE_MAX = 50
const NAME_MAX = 200

const { t } = useI18n()
const toast = useToast()
const pager = usePagination({ limit: 10 })

const rows = ref<Row[]>([])
const search = ref('')
/** '' = all statuses. Filtered by the backend (isActive), so paging stays correct. */
const status = ref<'' | 'active' | 'inactive'>('')
const query = computed(() => ({
  ...pager.query.value,
  ...(status.value ? { isActive: status.value === 'active' } : {}),
}))
const loading = ref(false)
const saving = ref(false)
const listError = ref('')
const formError = ref('')
const dialog = ref<Dialog | null>(null)
const form = ref({ code: '', name: '' })
let request = 0

const columns = computed<TableColumn<Row>[]>(() => [
  { key: 'code', label: t('suppliers.code') },
  { key: 'name', label: t('suppliers.name') },
  { key: 'isActive', label: t('catalog.status'), align: 'center' },
  { key: 'actions', label: t('catalog.actions'), align: 'right' },
])

const formOpen = computed(() => dialog.value?.mode === 'create' || dialog.value?.mode === 'edit')
const editTarget = computed(() => (dialog.value?.mode === 'edit' ? dialog.value.target : null))
const statusTarget = computed(() => (dialog.value?.mode === 'status' ? dialog.value.target : null))
const deleteTarget = computed(() => (dialog.value?.mode === 'delete' ? dialog.value.target : null))
/** Set when the API refused the delete because a purchase names the supplier (409). */
const deleteBlocked = ref(false)

function errorKey(error: unknown) {
  const { status, isNetworkError } = toApiError(error)
  if (status === 409) return 'suppliers.duplicate'
  if (status === 400) return 'suppliers.invalid'
  if (status === 404) return 'catalog.notFound'
  return isNetworkError ? 'errors.network' : 'errors.unexpected'
}

async function load() {
  const current = ++request
  loading.value = true
  listError.value = ''
  try {
    const result = await supplierService.list(query.value)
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
    listError.value = errorKey(error)
    toast.error(t(listError.value))
  } finally {
    if (current === request) loading.value = false
  }
}

watch(search, (value, _, onCleanup) => {
  const timer = setTimeout(() => {
    pager.resetToFirstPage()
    pager.search.value = value.trim()
  }, 250)
  onCleanup(() => clearTimeout(timer))
})
watch(status, pager.resetToFirstPage, { flush: 'sync' })
watch(query, () => void load(), { immediate: true })

function openForm(target?: Row) {
  formError.value = ''
  form.value = { code: target?.code ?? '', name: target?.name ?? '' }
  dialog.value = target ? { mode: 'edit', target } : { mode: 'create' }
}

function closeDialog(open = false) {
  if (!open && !saving.value) dialog.value = null
}

async function mutate(action: () => Promise<Supplier>, successKey: string, showFormError = false) {
  if (saving.value) return
  saving.value = true
  try {
    await action()
    dialog.value = null
    toast.success(t(successKey))
    await load()
  } catch (error: unknown) {
    const key = errorKey(error)
    if (showFormError) formError.value = key
    toast.error(t(key))
  } finally {
    saving.value = false
  }
}

async function save() {
  const code = form.value.code.trim()
  const name = form.value.name.trim()
  if (!code || !name || code.length > CODE_MAX || name.length > NAME_MAX) {
    formError.value = 'suppliers.invalid'
    return
  }
  formError.value = ''
  const target = editTarget.value
  if (target) {
    await mutate(() => supplierService.update(target.id, { code, name }), 'catalog.updated', true)
  } else {
    await mutate(() => supplierService.create({ code, name }), 'catalog.created', true)
  }
}

function onAction(row: Row, key: string) {
  if (key === 'edit') openForm(row)
  else if (key === 'status') dialog.value = { mode: 'status', target: row }
  else if (key === 'delete') {
    deleteBlocked.value = false
    dialog.value = { mode: 'delete', target: row }
  }
}

/** "Used by 3 purchases. Deactivate it instead." for a supplier in use; undefined when free. */
function deleteTitle(row: Row): string | undefined {
  const count = row.purchaseCount ?? 0
  return count > 0 ? t('suppliers.deleteBlocked', { count }, count) : undefined
}

async function confirmDelete() {
  const target = deleteTarget.value
  if (!target || saving.value) return
  saving.value = true
  try {
    await supplierService.remove(target.id)
    dialog.value = null
    toast.success(t('catalog.deleted'))
    await load()
  } catch (error: unknown) {
    // A purchase named it since the list loaded: explain, offer to deactivate, reload the count.
    if (toApiError(error).status === 409) {
      deleteBlocked.value = true
      void load()
    } else toast.error(t(errorKey(error)))
  } finally {
    saving.value = false
  }
}

async function confirmStatus() {
  const target = statusTarget.value
  if (!target) return
  await mutate(
    () => supplierService.update(target.id, { isActive: !target.isActive }),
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
      <div class="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-300 p-4">
        <span class="text-sm text-slate-500" data-testid="supplier-count">
          {{ t('nav.suppliers') }} • {{ t('catalog.count', pager.total.value) }}
        </span>
        <div class="ml-auto flex flex-wrap justify-end gap-2">
      <BaseButton :disabled="saving" @click="openForm()">
        <BaseIcon name="add" class="size-5 sm:size-4" />
        <span class="sr-only sm:not-sr-only">{{ t('suppliers.add') }}</span>
      </BaseButton>
        </div>
      </div>
      <div class="flex shrink-0 flex-wrap items-center justify-end gap-3 p-4">
        <BaseSearchInput
          v-model="search"
          :label="t('suppliers.searchPlaceholder')"
          :placeholder="t('suppliers.searchPlaceholder')"
          class="w-full sm:w-80"
        />
        <div class="hidden flex-1 sm:block"></div>
        <BaseSelect
          v-model="status"
          :label="t('catalog.status')"
          class="!text-sm sm:!w-48"
        >
          <option value="">{{ t('catalog.statusAll') }}</option>
          <option value="active">{{ t('catalog.active') }}</option>
          <option value="inactive">{{ t('catalog.inactive') }}</option>
        </BaseSelect>

      </div>
      <div class="mx-4 mb-4 flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-xl border border-slate-300">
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
        <template #cell-code="{ row }">
          <span class="text-sm text-slate-700">{{ row.code }}</span>
        </template>
        <template #cell-name="{ row }">
          <span class="font-semibold text-slate-900">{{ row.name }}</span>
        </template>
        <template #cell-isActive="{ row }">
          <ActiveStatusButton
            :active="row.isActive"
            :name="row.name"
            :disabled="saving"
            @toggle="onAction(row, 'status')"
          />
        </template>
        <template #cell-actions="{ row }">
          <RowEditDeleteActions
            :name="row.name"
            :disabled="saving"
            deletable
            :delete-disabled="(row.purchaseCount ?? 0) > 0"
            :delete-title="deleteTitle(row)"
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

    <BaseModal
      :open="formOpen"
      :title="t(editTarget ? 'suppliers.edit' : 'suppliers.add')"
      :close-on-backdrop="false"
      @update:open="closeDialog"
    >
      <form class="space-y-4" data-testid="supplier-form" @submit.prevent="save">
        <BaseInput
          v-model="form.code"
          :label="t('suppliers.code')"
          :placeholder="t('suppliers.codePlaceholder')"
          :maxlength="CODE_MAX"
          :disabled="saving"
          required
        />
        <BaseInput
          v-model="form.name"
          :label="t('suppliers.name')"
          :placeholder="t('suppliers.namePlaceholder')"
          :maxlength="NAME_MAX"
          :disabled="saving"
          required
        />
        <p v-if="formError" role="alert" class="text-sm text-red-700">{{ t(formError) }}</p>
        <div class="flex justify-end gap-2">
          <BaseButton variant="secondary" :disabled="saving" @click="closeDialog()">{{
            t('common.cancel')
          }}</BaseButton>
          <BaseButton type="submit" :loading="saving">{{ t('common.save') }}</BaseButton>
        </div>
      </form>
    </BaseModal>

    <BaseModal
      :open="!!statusTarget"
      :title="t(statusTarget?.isActive ? 'catalog.deactivate' : 'catalog.activate')"
      :close-on-backdrop="false"
      size="sm"
      @update:open="closeDialog"
    >
      <p>
        {{
          t(statusTarget?.isActive ? 'catalog.confirmDeactivate' : 'catalog.confirmActivate', {
            name: statusTarget?.name,
          })
        }}
      </p>
      <template #footer>
        <BaseButton variant="secondary" :disabled="saving" @click="closeDialog()">{{
          t('common.cancel')
        }}</BaseButton>
        <BaseButton
          :variant="statusTarget?.isActive ? 'danger' : 'primary'"
          :loading="saving"
          @click="confirmStatus"
        >
          {{ t(statusTarget?.isActive ? 'catalog.deactivate' : 'catalog.activate') }}
        </BaseButton>
      </template>
    </BaseModal>

    <BaseModal
      :open="!!deleteTarget"
      :title="t('catalog.delete')"
      :close-on-backdrop="false"
      size="sm"
      @update:open="closeDialog"
    >
      <p v-if="deleteBlocked" role="alert" class="leading-relaxed text-slate-700">
        {{ t('suppliers.inUse', { name: deleteTarget?.name }) }}
      </p>
      <p v-else class="leading-relaxed">
        {{ t('catalog.confirmDelete', { name: deleteTarget?.name }) }}
      </p>
      <template #footer>
        <BaseButton variant="secondary" :disabled="saving" @click="closeDialog()">{{
          t('common.cancel')
        }}</BaseButton>
        <BaseButton
          v-if="deleteBlocked && deleteTarget?.isActive"
          variant="danger"
          :disabled="saving"
          @click="dialog = { mode: 'status', target: deleteTarget }"
        >
          {{ t('catalog.deactivateInstead') }}
        </BaseButton>
        <BaseButton
          v-else-if="!deleteBlocked"
          variant="danger"
          :loading="saving"
          @click="confirmDelete"
        >
          {{ t('catalog.delete') }}
        </BaseButton>
      </template>
    </BaseModal>
  </section>
</template>
