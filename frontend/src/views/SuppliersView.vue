<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import BaseActionMenu, { type ActionMenuItem } from '@/components/base/BaseActionMenu.vue'
import BaseButton from '@/components/base/BaseButton.vue'
import BaseIcon from '@/components/base/BaseIcon.vue'
import BaseInput from '@/components/base/BaseInput.vue'
import BaseModal from '@/components/base/BaseModal.vue'
import BasePagination from '@/components/base/BasePagination.vue'
import BaseSearchInput from '@/components/base/BaseSearchInput.vue'
import BaseSelect from '@/components/base/BaseSelect.vue'
import BaseTable from '@/components/base/BaseTable.vue'
import { usePagination } from '@/composables/usePagination'
import { useToast } from '@/composables/useToast'
import { toApiError } from '@/services/api'
import { supplierService } from '@/services/supplierService'
import type { Supplier, TableColumn } from '@/types'

/**
 * Suppliers (Catalog → Suppliers): only a code and a name. Same layout as the Categories and
 * Units pages (CatalogManagement), but suppliers are never deleted, only deactivated.
 */
type Row = Supplier & { actions?: never }
type Dialog = { mode: 'create' } | { mode: 'edit' | 'status'; target: Row }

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
  { key: 'isActive', label: t('catalog.status') },
  { key: 'actions', label: t('catalog.actions'), align: 'right' },
])

const formOpen = computed(() => dialog.value?.mode === 'create' || dialog.value?.mode === 'edit')
const editTarget = computed(() => (dialog.value?.mode === 'edit' ? dialog.value.target : null))
const statusTarget = computed(() => (dialog.value?.mode === 'status' ? dialog.value.target : null))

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

function actionItems(row: Row): ActionMenuItem[] {
  return [
    { key: 'edit', label: t('catalog.edit') },
    row.isActive
      ? { key: 'status', label: t('catalog.deactivate'), tone: 'danger' }
      : { key: 'status', label: t('catalog.activate'), tone: 'success' },
  ]
}

function onAction(row: Row, key: string) {
  if (key === 'edit') openForm(row)
  else if (key === 'status') dialog.value = { mode: 'status', target: row }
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
  <section class="flex min-h-[36rem] flex-col gap-4 h-page">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <h1 class="text-2xl font-bold text-slate-900">{{ t('nav.suppliers') }}</h1>
      <BaseButton :disabled="saving" @click="openForm()">
        <BaseIcon name="add" class="size-4" />
        {{ t('suppliers.add') }}
      </BaseButton>
    </div>

    <div v-if="listError" role="alert" class="flex flex-wrap items-center gap-3 text-red-700">
      {{ t(listError) }}
      <BaseButton variant="secondary" @click="load">{{ t('common.retry') }}</BaseButton>
    </div>

    <div class="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <div class="flex flex-wrap items-center gap-3 border-b border-slate-100 p-3">
        <span class="text-sm text-slate-500" data-testid="supplier-count">
          {{ t('nav.suppliers') }} • {{ t('catalog.count', pager.total.value) }}
        </span>
        <div class="hidden flex-1 sm:block" />
        <BaseSearchInput
          v-model="search"
          :label="t('suppliers.searchPlaceholder')"
          :placeholder="t('suppliers.searchPlaceholder')"
          class="w-full sm:w-80"
        />
        <BaseSelect
          v-model="status"
          :label="t('catalog.status')"
          hide-label
          class="!text-sm sm:!w-48"
        >
          <option value="">{{ t('catalog.statusAll') }}</option>
          <option value="active">{{ t('catalog.active') }}</option>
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
        :empty-text="search || status ? t('catalog.emptyFiltered') : ''"
      >
        <template #cell-code="{ row }">
          <span class="font-mono text-sm text-slate-700">{{ row.code }}</span>
        </template>
        <template #cell-name="{ row }">
          <span class="font-semibold text-slate-900">{{ row.name }}</span>
        </template>
        <template #cell-isActive="{ row }">
          <span
            class="inline-flex min-h-7 min-w-24 items-center justify-center rounded-full px-3 text-xs font-medium"
            :class="row.isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'"
          >
            {{ t(row.isActive ? 'catalog.active' : 'catalog.inactive') }}
          </span>
        </template>
        <template #cell-actions="{ row }">
          <BaseActionMenu
            :label="t('catalog.actionsFor', { name: row.name })"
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
  </section>
</template>
