<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import BaseButton from '@/components/base/BaseButton.vue'
import BaseIcon from '@/components/base/BaseIcon.vue'
import BaseInput from '@/components/base/BaseInput.vue'
import BaseModal from '@/components/base/BaseModal.vue'
import BaseTable from '@/components/base/BaseTable.vue'
import { usePagination } from '@/composables/usePagination'
import { useToast } from '@/composables/useToast'
import { toApiError } from '@/services/api'
import { categoryService } from '@/services/categoryService'
import { unitService } from '@/services/unitService'
import type { Category, TableColumn, Unit } from '@/types'

const props = defineProps<{ kind: 'categories' | 'units' }>()

type Entry = Category | Unit
type Row = Entry & { abbreviation?: string | null; actions?: never }
type Dialog = { mode: 'create' } | { mode: 'edit' | 'status'; target: Row }

const { t } = useI18n()
const toast = useToast()
const pager = usePagination()
const isUnit = computed(() => props.kind === 'units')
const service = computed(() => (isUnit.value ? unitService : categoryService))
const nameLimit = computed(() => (isUnit.value ? 50 : 100))

const rows = ref<Row[]>([])
const search = ref('')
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
    const result = await service.value.list(pager.query.value)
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
watch(pager.query, () => void load(), { immediate: true })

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
    <div class="flex flex-wrap items-end justify-between gap-3">
      <h1 class="text-2xl font-bold text-slate-900">{{ t(`nav.${kind}`) }}</h1>
      <BaseButton :disabled="saving" @click="openForm()">
        <BaseIcon name="add" class="size-4" />
        {{ t(`catalog.${kind}.add`) }}
      </BaseButton>
    </div>

    <BaseInput
      v-model="search"
      type="search"
      maxlength="100"
      :label="t('catalog.search')"
      class="max-w-sm"
    />

    <div v-if="listError" role="alert" class="flex flex-wrap items-center gap-3 text-red-700">
      {{ t(listError) }}
      <BaseButton variant="secondary" @click="load">{{ t('common.retry') }}</BaseButton>
    </div>

    <BaseTable :columns="columns" :rows="rows" :loading="loading" row-key="id">
      <template #cell-nameEn="{ row }">{{ row.nameEn ?? '—' }}</template>
      <template #cell-abbreviation="{ row }">{{ row.abbreviation ?? '—' }}</template>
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
          <BaseButton variant="ghost" :disabled="saving" @click="openForm(row)">
            {{ t('catalog.edit') }}
          </BaseButton>
          <BaseButton
            variant="secondary"
            :disabled="saving"
            @click="dialog = { mode: 'status', target: row }"
          >
            {{ t(row.isActive ? 'catalog.deactivate' : 'catalog.activate') }}
          </BaseButton>
        </div>
      </template>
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
  </section>
</template>
