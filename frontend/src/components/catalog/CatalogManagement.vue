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
import { categoryService } from '@/services/categoryService'
import { unitService } from '@/services/unitService'
import type { Category, TableColumn, Unit } from '@/types'

const props = defineProps<{ kind: 'categories' | 'units' }>()

type Entry = Category | Unit
/** productCount comes with every list row; Delete is only possible at 0. */
type Row = Entry & { abbreviation?: string | null; productCount?: number; actions?: never }
type Dialog = { mode: 'create' } | { mode: 'edit' | 'status' | 'delete'; target: Row }

const { t } = useI18n()
const toast = useToast()
const pager = usePagination({ limit: 10 })
const isUnit = computed(() => props.kind === 'units')
const service = computed(() => (isUnit.value ? unitService : categoryService))
const nameLimit = computed(() => (isUnit.value ? 50 : 100))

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
const form = ref({ nameKm: '', nameEn: '', abbreviation: '' })
let request = 0

const columns = computed<TableColumn<Row>[]>(() => [
  { key: 'nameKm', label: t('catalog.nameKm') },
  { key: 'nameEn', label: t('catalog.nameEn') },
  ...(isUnit.value ? ([{ key: 'abbreviation', label: t('catalog.abbreviation') }] as const) : []),
  { key: 'isActive', label: t('catalog.status') },
  { key: 'actions', label: t('catalog.actions'), align: 'right' },
])

const formOpen = computed(() => dialog.value?.mode === 'create' || dialog.value?.mode === 'edit')
const statusTarget = computed(() => (dialog.value?.mode === 'status' ? dialog.value.target : null))
const deleteTarget = computed(() => (dialog.value?.mode === 'delete' ? dialog.value.target : null))
/** Set when the API refused the delete because products use the entry (409). */
const deleteBlocked = ref(false)
const editTarget = computed(() => (dialog.value?.mode === 'edit' ? dialog.value.target : null))

function errorKey(error: unknown) {
  const { status, isNetworkError } = toApiError(error)
  if (status === 409) return 'catalog.duplicate'
  if (status === 400) return 'catalog.invalid'
  if (status === 404) return 'catalog.notFound'
  return isNetworkError ? 'errors.network' : 'errors.unexpected'
}

async function load() {
  const current = ++request
  loading.value = true
  listError.value = ''
  try {
    const result = await service.value.list(query.value)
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
  form.value = {
    nameKm: target?.nameKm ?? '',
    nameEn: target?.nameEn ?? '',
    abbreviation: target?.abbreviation ?? '',
  }
  formError.value = ''
  dialog.value = target ? { mode: 'edit', target } : { mode: 'create' }
}

function closeDialog(open = false) {
  if (!open && !saving.value) dialog.value = null
}

async function mutate(action: () => Promise<Entry>, successKey: string, showFormError = false) {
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
  const target = editTarget.value
  const nameKm = form.value.nameKm.trim()
  const nameEn = form.value.nameEn.trim()
  const abbreviation = form.value.abbreviation.trim()
  formError.value = ''
  if (
    !nameKm ||
    nameKm.length > nameLimit.value ||
    nameEn.length > nameLimit.value ||
    (isUnit.value && ((!abbreviation && !target) || abbreviation.length > 16))
  ) {
    formError.value = 'catalog.invalid'
    return
  }

  const names = { nameKm, ...(nameEn ? { nameEn } : {}) }
  if (target) {
    const changes = { ...names, ...(abbreviation ? { abbreviation } : {}) }
    await mutate(() => service.value.update(target.id, changes), 'catalog.updated', true)
    return
  }
  await mutate(
    () =>
      isUnit.value ? unitService.create({ ...names, abbreviation }) : categoryService.create(names),
    'catalog.created',
    true,
  )
}

function actionItems(row: Row): ActionMenuItem[] {
  return [
    { key: 'edit', label: t('catalog.edit') },
    row.isActive
      ? { key: 'status', label: t('catalog.deactivate'), tone: 'danger' }
      : { key: 'status', label: t('catalog.activate'), tone: 'success' },
    deleteItem(row),
  ]
}

/** Delete is offered only for an entry no product uses; otherwise it's disabled and says why. */
function deleteItem(row: Row): ActionMenuItem {
  const count = row.productCount ?? 0
  if (count === 0) return { key: 'delete', label: t('catalog.delete'), tone: 'danger' }
  return {
    key: 'delete',
    label: t('catalog.delete'),
    disabled: true,
    hint: t('catalog.usedBy', { count }, count),
    title: t('catalog.deleteBlocked', { count }, count),
  }
}

function onAction(row: Row, key: string) {
  if (key === 'edit') openForm(row)
  else if (key === 'status') dialog.value = { mode: 'status', target: row }
  else if (key === 'delete') askDelete(row)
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
  } catch (error: unknown) {
    // Put in use since the list loaded: explain, offer to deactivate instead, and reload
    // so the menu shows the current count.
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
    () => service.value.setActive(target.id, { isActive: !target.isActive }),
    target.isActive ? 'catalog.deactivated' : 'catalog.activated',
  )
}
</script>

<template>
  <section class="space-y-4">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <h1 class="text-2xl font-bold text-slate-900">{{ t(`nav.${kind}`) }}</h1>
      <BaseButton :disabled="saving" @click="openForm()">
        <BaseIcon name="add" class="size-4" />
        {{ t(`catalog.${kind}.add`) }}
      </BaseButton>
    </div>

    <div v-if="listError" role="alert" class="flex flex-wrap items-center gap-3 text-red-700">
      {{ t(listError) }}
      <BaseButton variant="secondary" @click="load">{{ t('common.retry') }}</BaseButton>
    </div>

    <div class="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <div class="flex flex-wrap items-center gap-3 border-b border-slate-100 p-3">
        <span
          class="inline-flex min-h-8 items-center rounded-full bg-brand-50 px-4 text-sm font-medium text-brand-700"
        >
          {{ t(`nav.${kind}`) }} • {{ t('catalog.count', pager.total.value) }}
        </span>
        <div class="hidden flex-1 sm:block" />
        <BaseSearchInput
          v-model="search"
          :label="t('catalog.search')"
          :placeholder="t('catalog.searchPlaceholder')"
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
        max-height="max(18rem, calc(100dvh - 21rem))"
        :empty-text="search || status ? t('catalog.emptyFiltered') : ''"
      >
        <template #cell-nameKm="{ row }">
          <span class="font-semibold text-slate-900">{{ row.nameKm }}</span>
        </template>
        <template #cell-nameEn="{ row }">
          <span class="text-slate-600">{{ row.nameEn ?? '—' }}</span>
        </template>
        <template #cell-abbreviation="{ row }">
          <span class="text-slate-500">{{ row.abbreviation ?? '—' }}</span>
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
            :label="t('catalog.actionsFor', { name: row.nameKm })"
            :items="actionItems(row)"
            :disabled="saving"
            @select="(key) => onAction(row, key)"
          />
        </template>
      </BaseTable>

      <BasePagination
        class="border-t border-slate-100"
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
      :title="t(`catalog.${kind}.${editTarget ? 'edit' : 'add'}`)"
      :close-on-backdrop="false"
      @update:open="closeDialog"
    >
      <form class="space-y-4" @submit.prevent="save">
        <BaseInput
          v-model="form.nameKm"
          :label="t('catalog.nameKm')"
          :maxlength="nameLimit"
          :disabled="saving"
          required
        />
        <BaseInput
          v-model="form.nameEn"
          :label="t('catalog.nameEn')"
          :hint="editTarget?.nameEn ? t('catalog.keepEnglishName') : undefined"
          :maxlength="nameLimit"
          :disabled="saving"
        />
        <BaseInput
          v-if="isUnit"
          v-model="form.abbreviation"
          :label="t('catalog.abbreviation')"
          :hint="editTarget?.abbreviation ? t('catalog.keepAbbreviation') : undefined"
          maxlength="16"
          :required="!editTarget"
          :disabled="saving"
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
            name: statusTarget?.nameKm,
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
        {{ t('catalog.inUse', { name: deleteTarget?.nameKm }) }}
      </p>
      <p v-else class="leading-relaxed">
        {{ t('catalog.confirmDelete', { name: deleteTarget?.nameKm }) }}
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
