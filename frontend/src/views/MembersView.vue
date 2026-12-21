<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'

import BaseActionMenu, { type ActionMenuItem } from '@/components/base/BaseActionMenu.vue'
import BaseButton from '@/components/base/BaseButton.vue'
import BaseIcon from '@/components/base/BaseIcon.vue'
import MemberFields from '@/components/members/MemberFields.vue'
import BaseModal from '@/components/base/BaseModal.vue'
import BasePagination from '@/components/base/BasePagination.vue'
import BaseSearchInput from '@/components/base/BaseSearchInput.vue'
import BaseSelect from '@/components/base/BaseSelect.vue'
import BaseTable from '@/components/base/BaseTable.vue'
import MemberLevelBadge from '@/components/members/MemberLevelBadge.vue'
import { useMoney } from '@/composables/useMoney'
import { usePagination } from '@/composables/usePagination'
import { useToast } from '@/composables/useToast'
import { toApiError } from '@/services/api'
import { memberService } from '@/services/memberService'
import { useAuthStore } from '@/stores/authStore'
import type { Member, TableColumn } from '@/types'
import { money } from '@/utils/money'

type SortOption = '' | 'nameAsc' | 'spendDesc' | 'debtDesc' | 'visitsDesc'
type Row = Member & { actions?: never }
type FormMode = 'create' | 'edit'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const { format } = useMoney()
const toast = useToast()
const pager = usePagination({ limit: 10 })

const members = ref<Member[]>([])
const search = ref('')
const sortBy = ref<SortOption>('')
const query = computed(() => pager.query.value)
const loading = ref(false)
const saving = ref(false)
const listError = ref('')
const formError = ref('')
const formOpen = ref(false)
const formMode = ref<FormMode>('create')
const editTarget = ref<Row | null>(null)
const deleteTarget = ref<Row | null>(null)
const createConfirmOpen = ref(false)
const createConfirmed = ref(false)
const clearConfirmOpen = ref(false)
const form = ref({ name: '', phone: '' })
const createDraft = ref({ name: '', phone: '' })
let request = 0

const detailRouteName = computed(() =>
  route.name === 'posMembers' ? 'posMemberDetail' : 'memberDetail',
)

const rows = computed<Row[]>(() => {
  if (!sortBy.value) return members.value
  return [...members.value].sort((a, b) => {
    if (sortBy.value === 'nameAsc') return a.name.localeCompare(b.name)
    if (sortBy.value === 'spendDesc') return money(b.totalSpend).cmp(a.totalSpend)
    if (sortBy.value === 'debtDesc') return money(b.debtBalance).cmp(a.debtBalance)
    return b.visitCount - a.visitCount
  })
})

const columns = computed<TableColumn<Row>[]>(() => [
  {
    key: 'name',
    label: t('members.name'),
    align: 'left',
    class: 'w-[34%]',
  },
  {
    key: 'level',
    label: t('members.level'),
    align: 'center',
    headerAlign: 'center',
    class: 'w-[16%]',
  },
  {
    key: 'visitCount',
    label: t('members.visits'),
    align: 'center',
    headerAlign: 'center',
    class: 'w-[12%] whitespace-nowrap',
  },
  {
    key: 'totalSpend',
    label: t('members.totalSpend'),
    align: 'center',
    headerAlign: 'center',
    class: 'w-[16%] whitespace-nowrap',
  },
  {
    key: 'debtBalance',
    label: t('members.debtBalance'),
    align: 'center',
    headerAlign: 'center',
    class: 'w-[16%] whitespace-nowrap',
  },
  {
    key: 'actions',
    label: t('members.actions'),
    align: 'center',
    headerAlign: 'center',
    class: 'w-[6%]',
  },
])

function errorKey(error: unknown) {
  const { status: code, isNetworkError } = toApiError(error)
  if (code === 409) return 'members.duplicatePhone'
  if (code === 400) return 'members.invalid'
  if (code === 403) return 'members.forbidden'
  if (code === 404) return 'members.notFound'
  return isNetworkError ? 'errors.network' : 'errors.unexpected'
}

async function load() {
  const current = ++request
  loading.value = true
  listError.value = ''
  try {
    const result = await memberService.list(query.value)
    if (current !== request) return
    pager.setMeta(result.meta)
    if (pager.page.value > pager.totalPages.value) {
      pager.goTo(pager.totalPages.value)
      return
    }
    members.value = result.items
  } catch (error: unknown) {
    if (current !== request) return
    members.value = []
    listError.value = errorKey(error)
  } finally {
    if (current === request) loading.value = false
  }
}

watch(search, (value, _, onCleanup) => {
  const timer = setTimeout(() => {
    pager.resetToFirstPage()
    pager.search.value = value.trim()
  }, 300)
  onCleanup(() => clearTimeout(timer))
})
watch(query, () => void load(), { immediate: true })

function resetCreateForm() {
  form.value = { name: '', phone: '' }
  createDraft.value = { name: '', phone: '' }
  formError.value = ''
}

function openForm(target?: Row) {
  formError.value = ''
  if (target) {
    formMode.value = 'edit'
    editTarget.value = target
    form.value = { name: target.name, phone: target.phone ?? '' }
  } else {
    formMode.value = 'create'
    editTarget.value = null
    form.value = { ...createDraft.value }
  }
  formOpen.value = true
}

function closeForm(open = false) {
  if (!open && !saving.value) {
    if (formMode.value === 'create') createDraft.value = { ...form.value }
    formOpen.value = false
  }
}

function closeDelete(open = false) {
  if (!open && !saving.value) deleteTarget.value = null
}

function confirmClearForm() {
  resetCreateForm()
  clearConfirmOpen.value = false
}

function openDetails(row: Row) {
  void router.push({ name: detailRouteName.value, params: { id: row.id } })
}

async function save() {
  const name = form.value.name.trim()
  const phone = form.value.phone.trim()
  if (!name) {
    formError.value = 'validation.required'
    return
  }
  if (!editTarget.value && !createConfirmed.value) {
    createConfirmOpen.value = true
    return
  }
  createConfirmed.value = false
  if (saving.value) return

  saving.value = true
  formError.value = ''
  try {
    const target = editTarget.value
    if (target) {
      await memberService.update(target.id, { name, ...(phone ? { phone } : {}) })
      formOpen.value = false
      toast.success(t('members.updated'))
    } else {
      await memberService.create({ name, ...(phone ? { phone } : {}) })
      formOpen.value = false
      resetCreateForm()
      toast.success(t('members.created'))
    }
    await load()
  } catch (error: unknown) {
    formError.value = errorKey(error)
  } finally {
    saving.value = false
  }
}

function actionItems(row: Row): ActionMenuItem[] {
  const items: ActionMenuItem[] = [{ key: 'view', label: t('members.viewDetails') }]
  if (auth.isAdmin) {
    const hasDebt = money(row.debtBalance).gt(0)
    items.push(
      { key: 'edit', label: t('members.edit') },
      hasDebt
        ? {
            key: 'delete',
            label: t('members.delete'),
            disabled: true,
            hint: t('members.hasDebtCannotDelete'),
            title: t('members.hasDebtCannotDelete'),
          }
        : { key: 'delete', label: t('members.delete'), tone: 'danger' },
    )
  }
  return items
}

function onAction(row: Row, key: string) {
  if (key === 'view') openDetails(row)
  else if (key === 'edit') openForm(row)
  else if (key === 'delete') deleteTarget.value = row
}

async function confirmDelete() {
  const target = deleteTarget.value
  if (!target || saving.value) return
  saving.value = true
  try {
    await memberService.remove(target.id)
    deleteTarget.value = null
    toast.success(t('members.deleted'))
    await load()
  } catch (error: unknown) {
    const { status: code } = toApiError(error)
    if (code === 409) {
      deleteTarget.value = null
      toast.error(t('members.hasDebtCannotDelete'))
      await load()
    } else {
      toast.error(t(errorKey(error)))
    }
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <section class="flex min-h-[36rem] min-w-0 flex-col gap-3 h-page">
    <div class="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 class="text-2xl font-bold tracking-tight text-slate-900">{{ t('nav.members') }}</h1>
        <p class="mt-1 text-sm text-slate-500">{{ t('members.description') }}</p>
      </div>
      <BaseButton :disabled="saving" @click="openForm()">
        <BaseIcon name="add" class="size-4" />
        {{ t('members.add') }}
      </BaseButton>
    </div>

    <div class="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <div class="flex flex-wrap items-center gap-3 border-b border-slate-100 p-4">
        <p class="text-sm text-slate-500">
          {{ t('members.count', pager.total.value) }}
        </p>
        <div class="hidden flex-1 sm:block" />
        <BaseSearchInput
          v-model="search"
          :label="t('members.search')"
          :placeholder="t('members.searchPlaceholder')"
          class="w-full sm:w-80"
        />
        <BaseSelect
          v-model="sortBy"
          :label="t('members.sortLabel')"
          hide-label
          class="sm:!w-52"
        >
          <option value="">{{ t('members.sortDefault') }}</option>
          <option value="nameAsc">{{ t('members.sortNameAsc') }}</option>
          <option value="spendDesc">{{ t('members.sortSpendDesc') }}</option>
          <option value="debtDesc">{{ t('members.sortDebtDesc') }}</option>
          <option value="visitsDesc">{{ t('members.sortVisitsDesc') }}</option>
        </BaseSelect>
      </div>

      <p v-if="listError" role="alert" class="m-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
        {{ t(listError) }}
        <button type="button" class="ml-2 font-semibold underline" @click="load">
          {{ t('common.retry') }}
        </button>
      </p>

      <div class="min-h-0 flex-1 overflow-y-auto p-4 md:hidden" :aria-busy="loading">
        <p v-if="loading" class="py-8 text-center text-sm text-slate-500">{{ t('common.loading') }}</p>
        <p v-else-if="rows.length === 0" class="py-8 text-center text-sm text-slate-500">
          {{ search ? t('members.emptyFiltered') : t('members.empty') }}
        </p>
        <ul v-else class="space-y-3">
          <li
            v-for="row in rows"
            :key="row.id"
            class="rounded-xl border border-slate-200 bg-white p-4"
          >
            <div class="flex items-center gap-3">
              <span class="grid size-10 shrink-0 place-items-center rounded-full bg-brand-50">
                <BaseIcon name="profile" class="size-5 text-ink" />
              </span>
              <div class="min-w-0 flex-1">
                <RouterLink
                  :to="{ name: detailRouteName, params: { id: row.id } }"
                  class="inline-flex min-h-11 max-w-full items-center truncate font-semibold text-slate-900 hover:text-brand-700 hover:underline"
                >
                  {{ row.name }}
                </RouterLink>
                <p class="truncate text-sm text-slate-500">
                  <span class="font-mono">{{ row.code }}</span><span v-if="row.phone"> · {{ row.phone }}</span>
                </p>
              </div>
              <BaseActionMenu
                :label="t('members.actionsFor', { name: row.name })"
                :items="actionItems(row)"
                :disabled="saving"
                @select="(key) => onAction(row, key)"
              />
            </div>
            <div class="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
              <MemberLevelBadge :level="row.level" />
              <span class="text-xs text-slate-500">{{ t('members.visits') }}: {{ row.visitCount }}</span>
            </div>
            <div class="mt-3 grid grid-cols-2 gap-3 text-sm">
              <div>
                <p class="text-xs text-slate-500">{{ t('members.totalSpend') }}</p>
                <p class="mt-1 tabular-nums text-slate-700">{{ format(row.totalSpend) }}</p>
              </div>
              <div>
                <p class="text-xs text-slate-500">{{ t('members.debtBalance') }}</p>
                <p class="mt-1 tabular-nums" :class="money(row.debtBalance).gt(0) ? 'text-red-600' : 'text-slate-600'">
                  {{ format(row.debtBalance) }}
                </p>
              </div>
            </div>
          </li>
        </ul>
      </div>

      <div class="hidden min-h-0 min-w-0 flex-1 md:flex">
      <BaseTable
        :columns="columns"
        :rows="rows"
        :loading="loading"
        row-key="id"
        flush
        fill
        :empty-text="search ? t('members.emptyFiltered') : t('members.empty')"
      >
        <template #cell-name="{ row }">
          <div class="flex min-w-56 items-center justify-start gap-3 text-left">
            <span class="grid size-10 shrink-0 place-items-center rounded-full bg-brand-50">
              <BaseIcon name="profile" class="size-5 text-ink" />
            </span>
            <div class="min-w-0">
              <RouterLink
                :to="{ name: detailRouteName, params: { id: row.id } }"
                class="inline-flex min-h-11 items-center truncate font-semibold text-slate-900 hover:text-brand-700 hover:underline"
              >
                {{ row.name }}
              </RouterLink>
              <p class="truncate text-sm text-slate-500">
                <span class="font-mono">{{ row.code }}</span>
                <span v-if="row.phone"> · {{ row.phone }}</span>
              </p>
            </div>
          </div>
        </template>
        <template #cell-level="{ row }">
          <div class="flex w-full justify-center">
            <MemberLevelBadge :level="row.level" />
          </div>
        </template>
        <template #cell-visitCount="{ row }">
          <span class="tabular-nums text-slate-700">{{ row.visitCount }}</span>
        </template>
        <template #cell-totalSpend="{ row }">
          <span class="tabular-nums text-slate-700">{{ format(row.totalSpend) }}</span>
        </template>
        <template #cell-debtBalance="{ row }">
          <span
            class="tabular-nums"
            :class="money(row.debtBalance).gt(0) ? 'text-red-600' : 'text-slate-600'"
          >
            {{ format(row.debtBalance) }}
          </span>
        </template>
        <template #cell-actions="{ row }">
          <div class="flex justify-center">
            <BaseActionMenu
              :label="t('members.actionsFor', { name: row.name })"
              :items="actionItems(row)"
              :disabled="saving"
              @select="(key) => onAction(row, key)"
            />
          </div>
        </template>
      </BaseTable>
      </div>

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
      :title="t(formMode === 'edit' ? 'members.edit' : 'members.add')"
      @update:open="closeForm"
    >
      <form class="flex flex-col" @submit.prevent="save">
        <p class="mb-6 text-sm text-slate-500">{{ t('members.description') }}</p>
        <div class="space-y-4">
          <MemberFields v-model:name="form.name" v-model:phone="form.phone" :disabled="saving" />
          <p v-if="formError" role="alert" class="text-sm text-red-600">{{ t(formError) }}</p>
        </div>
        <div class="mt-6 flex justify-end gap-2 border-t border-slate-200 pt-4">
          <BaseButton
            variant="secondary"
            :disabled="saving"
            @click="formMode === 'create' ? (clearConfirmOpen = true) : closeForm()"
          >
            {{ t(formMode === 'create' ? 'members.clearAll' : 'common.cancel') }}
          </BaseButton>
          <BaseButton type="submit" :loading="saving">{{ t('common.save') }}</BaseButton>
        </div>
      </form>
    </BaseModal>

    <BaseModal v-model:open="createConfirmOpen" :title="t('members.add')" size="sm">
      <p class="text-sm text-slate-600">{{ t('members.confirmCreate') }}</p>
      <template #footer>
        <BaseButton variant="secondary" @click="createConfirmOpen = false">
          {{ t('common.no') }}
        </BaseButton>
        <BaseButton @click="createConfirmed = true; createConfirmOpen = false; save()">
          {{ t('common.yes') }}
        </BaseButton>
      </template>
    </BaseModal>

    <BaseModal
      v-model:open="clearConfirmOpen"
      :title="t('members.clearAll')"
      size="sm"
    >
      <p class="text-sm text-slate-600">{{ t('members.clearAllConfirm') }}</p>
      <template #footer>
        <BaseButton variant="secondary" @click="clearConfirmOpen = false">
          {{ t('common.cancel') }}
        </BaseButton>
        <BaseButton @click="confirmClearForm">
          {{ t('common.yes') }}
        </BaseButton>
      </template>
    </BaseModal>

    <BaseModal
      :open="!!deleteTarget"
      :title="t('members.delete')"
      :close-on-backdrop="false"
      size="sm"
      @update:open="closeDelete"
    >
      <p class="text-sm text-slate-600">
        {{ t('members.deleteConfirm', { name: deleteTarget?.name ?? '' }) }}
      </p>
      <template #footer>
        <BaseButton variant="secondary" :disabled="saving" @click="closeDelete()">
          {{ t('common.cancel') }}
        </BaseButton>
        <BaseButton variant="danger" :loading="saving" @click="confirmDelete">
          {{ t('members.delete') }}
        </BaseButton>
      </template>
    </BaseModal>
  </section>
</template>
