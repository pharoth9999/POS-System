<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import BaseActionMenu, { type ActionMenuItem } from '@/components/base/BaseActionMenu.vue'
import BaseButton from '@/components/base/BaseButton.vue'
import BaseIcon from '@/components/base/BaseIcon.vue'
import BaseInput from '@/components/base/BaseInput.vue'
import BaseModal from '@/components/base/BaseModal.vue'
import BaseTable from '@/components/base/BaseTable.vue'
import { usePagination } from '@/composables/usePagination'
import { useToast } from '@/composables/useToast'
import { toApiError } from '@/services/api'
import { userService } from '@/services/userService'
import { useAuthStore } from '@/stores/authStore'
import { useSettingsStore } from '@/stores/settingsStore'
import { Role, type User } from '@/types'
import type { TableColumn } from '@/types'
import { deleteActionItem } from '@/utils/deactivation'
import { formatDate } from '@/utils/formatDate'

type DialogMode = 'create' | 'edit' | 'reset-password'
type SortKey = 'username' | 'role' | 'lastLoginAt' | 'isActive'
type UserRow = User & { actions: string }
interface UserForm {
  username: string
  fullName: string
  password: string
  confirmPassword: string
  newPassword: string
  role: Role
}

const { t } = useI18n()
const auth = useAuthStore()
const settings = useSettingsStore()
const toast = useToast()
const pager = usePagination({ limit: 100 })

const users = ref<User[]>([])
const loading = ref(false)
const pageError = ref('')
const dialogOpen = ref(false)
const clearConfirmOpen = ref(false)
const createConfirmOpen = ref(false)
const createConfirmed = ref(false)
const deleteTarget = ref<User | null>(null)
const dialogMode = ref<DialogMode>('create')
const selectedUser = ref<User | null>(null)
const sortKey = ref<SortKey | null>(null)
const sortAscending = ref(true)
const saving = ref(false)
const formError = ref('')
const form = ref<UserForm>({
  username: '',
  fullName: '',
  password: '',
  confirmPassword: '',
  newPassword: '',
  role: Role.CASHIER,
})
const requestSequence = ref(0)
let searchTimer: ReturnType<typeof setTimeout> | undefined

const rows = computed<UserRow[]>(() => [...users.value]
  .sort((a, b) => {
    if (!sortKey.value) return 0
    const comparison = sortKey.value === 'username'
      ? a.fullName.localeCompare(b.fullName)
      : sortKey.value === 'role'
        ? a.role.localeCompare(b.role)
        : sortKey.value === 'lastLoginAt'
          ? (a.lastLoginAt ? new Date(a.lastLoginAt).getTime() : 0)
            - (b.lastLoginAt ? new Date(b.lastLoginAt).getTime() : 0)
          : Number(a.isActive) - Number(b.isActive)
    return sortAscending.value ? comparison : -comparison
  })
  .map((user) => ({ ...user, actions: '' })))
const columns = computed<TableColumn<UserRow>[]>(() => [
  { key: 'username', label: t('users.userColumn'), align: 'left', class: 'w-[28%]' },
  { key: 'role', label: t('users.roleColumn'), align: 'center', headerAlign: 'center', class: 'w-[17%]' },
  { key: 'lastLoginAt', label: t('users.lastLoginColumn'), align: 'center', class: 'w-[23%]' },
  { key: 'isActive', label: t('users.statusColumn'), align: 'center', class: 'w-[18%]' },
  { key: 'actions', label: t('users.actionsColumn'), align: 'center', class: 'w-[14%]' },
])

async function loadUsers() {
  const sequence = ++requestSequence.value
  loading.value = true
  pageError.value = ''
  try {
    const result = await userService.list(pager.query.value)
    if (sequence !== requestSequence.value) return
    users.value = result.items
    pager.setMeta(result.meta)
  } catch (error: unknown) {
    if (sequence !== requestSequence.value) return
    const apiError = toApiError(error)
    pageError.value = t(apiError.isNetworkError ? 'errors.network' : 'errors.unexpected')
  } finally {
    if (sequence === requestSequence.value) loading.value = false
  }
}

watch(pager.search, () => {
  if (searchTimer) clearTimeout(searchTimer)
  searchTimer = setTimeout(() => {
    const wasFirstPage = pager.page.value === 1
    pager.resetToFirstPage()
    if (wasFirstPage) void loadUsers()
  }, 300)
})

watch([pager.page, pager.limit], () => void loadUsers())
onMounted(() => {
  void loadUsers()
})
onBeforeUnmount(() => {
  if (searchTimer) clearTimeout(searchTimer)
})

function resetForm() {
  form.value = {
    username: '',
    fullName: '',
    password: '',
    confirmPassword: '',
    newPassword: '',
    role: Role.CASHIER,
  }
  formError.value = ''
}

function openCreateDialog() {
  if (dialogMode.value !== 'create') resetForm()
  selectedUser.value = null
  dialogMode.value = 'create'
  dialogOpen.value = true
}

function confirmClearForm() {
  resetForm()
  clearConfirmOpen.value = false
}

function openEditDialog(user: User) {
  resetForm()
  selectedUser.value = user
  form.value.fullName = user.fullName
  form.value.role = user.role
  dialogMode.value = 'edit'
  dialogOpen.value = true
}

function openResetDialog(user: User) {
  resetForm()
  selectedUser.value = user
  dialogMode.value = 'reset-password'
  dialogOpen.value = true
}

const dialogTitle = computed(() => {
  if (dialogMode.value === 'create') return t('users.createTitle')
  if (dialogMode.value === 'edit') return t('users.editTitle')
  return t('users.resetPasswordTitle')
})

async function submitDialog() {
  formError.value = ''
  if (
    (dialogMode.value === 'create'
      && (!form.value.username.trim() || !form.value.fullName.trim() || !form.value.password))
    || (dialogMode.value === 'edit' && !form.value.fullName.trim())
    || (dialogMode.value === 'reset-password' && !form.value.newPassword)
  ) {
    formError.value = t('validation.required')
    return
  }

  const passwordToCheck = dialogMode.value === 'reset-password'
    ? form.value.newPassword
    : form.value.password
  if ((dialogMode.value === 'create' || dialogMode.value === 'reset-password') && passwordToCheck.length < 8) {
    formError.value = t('users.passwordHint')
    return
  }

  if (
    (dialogMode.value === 'create' && form.value.password !== form.value.confirmPassword)
    || (dialogMode.value === 'reset-password' && form.value.newPassword !== form.value.confirmPassword)
  ) {
    formError.value = t('auth.passwordMismatch')
    return
  }

  if (dialogMode.value === 'create' && !createConfirmed.value) {
    createConfirmOpen.value = true
    return
  }
  createConfirmed.value = false

  saving.value = true
  try {
    if (dialogMode.value === 'create') {
      await userService.create({
        username: form.value.username.trim(),
        fullName: form.value.fullName.trim(),
        password: form.value.password,
        role: form.value.role,
      })
      toast.success(t('users.created'))
      resetForm()
    } else if (dialogMode.value === 'edit' && selectedUser.value) {
      await userService.update(selectedUser.value.id, {
        fullName: form.value.fullName.trim(),
        role: form.value.role,
      })
      toast.success(t('users.updated'))
    } else if (dialogMode.value === 'reset-password' && selectedUser.value) {
      await userService.resetPassword(selectedUser.value.id, { newPassword: form.value.newPassword })
      toast.success(t('users.passwordReset'))
    }

    dialogOpen.value = false
    await loadUsers()
  } catch (error: unknown) {
    const apiError = toApiError(error)
    if (apiError.status === 409) formError.value = t('users.duplicateUsername')
    else if (apiError.status === 400) formError.value = t('users.validationError')
    else formError.value = t(apiError.isNetworkError ? 'errors.network' : 'errors.unexpected')
  } finally {
    saving.value = false
  }
}

async function toggleActive(user: User) {
  try {
    await userService.setActive(user.id, { isActive: !user.isActive })
    toast.success(t(user.isActive ? 'users.deactivated' : 'users.activated'))
    await loadUsers()
  } catch (error: unknown) {
    const apiError = toApiError(error)
    toast.error(
      t(apiError.status === 400 ? 'users.selfDeactivateBlocked' : 'errors.unexpected'),
    )
  }
}

function requestDeleteUser(user: User) {
  deleteTarget.value = user
}

function closeDelete(open = false) {
  if (!open && !saving.value) deleteTarget.value = null
}

function actionItems(row: User): ActionMenuItem[] {
  const isSelfActive = row.id === auth.user?.id && row.isActive
  const items: ActionMenuItem[] = [
    { key: 'edit', label: t('users.editUser') },
    { key: 'reset', label: t('users.resetPassword') },
    {
      key: 'status',
      label: t(row.isActive ? 'users.deactivateUser' : 'users.activateUser'),
      tone: row.isActive ? 'danger' : 'success',
      disabled: isSelfActive,
    },
  ]
  if (!row.isActive) {
    items.push(
      deleteActionItem(
        row.deactivatedAt,
        t('users.deleteUser'),
        (days) => t('common.deleteDaysLeft', { count: days }, days),
        t('users.deleteAfterTenDays'),
      ),
    )
  }
  return items
}

function onAction(row: User, key: string) {
  if (key === 'edit') openEditDialog(row)
  else if (key === 'reset') openResetDialog(row)
  else if (key === 'status') void toggleActive(row)
  else if (key === 'delete') requestDeleteUser(row)
}

async function deleteUser() {
  if (!deleteTarget.value || saving.value) return
  saving.value = true
  try {
    await userService.remove(deleteTarget.value.id)
    toast.success(t('users.deleted'))
    deleteTarget.value = null
    await loadUsers()
  } catch (error: unknown) {
    const apiError = toApiError(error)
    toast.error(t(apiError.status === 400 ? 'users.deleteNotEligible' : 'errors.unexpected'))
  } finally {
    saving.value = false
  }
}

function displayLastLogin(value: User['lastLoginAt']): string {
  return value ? formatDate(value, 'datetime', settings.intlLocale) : t('users.neverLoggedIn')
}

function sortBy(key: SortKey) {
  if (sortKey.value === key) sortAscending.value = !sortAscending.value
  else {
    sortKey.value = key
    sortAscending.value = true
  }
}

function sortIndicator(key: SortKey): string {
  if (sortKey.value !== key) return ''
  return sortAscending.value ? '↑' : '↓'
}
</script>

<template>
  <section class="space-y-3">
    <div class="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 class="text-2xl font-bold tracking-tight text-slate-900">{{ t('nav.users') }}</h1>
        <p class="mt-1 text-sm text-slate-500">{{ t('users.description') }}</p>
      </div>
      <BaseButton @click="openCreateDialog">
        <BaseIcon name="add" class="size-4" />
        {{ t('users.addUser') }}
      </BaseButton>
    </div>

    <div class="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <div class="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row sm:items-center sm:justify-between">
        <p class="text-sm text-slate-500">
          {{ t('users.resultsCount', { count: pager.total.value }) }}
        </p>
        <label class="relative block w-full sm:max-w-sm">
          <span class="sr-only">{{ t('users.searchLabel') }}</span>
          <span class="pointer-events-none absolute inset-y-0 left-3 grid place-items-center text-slate-400" aria-hidden="true">
            <BaseIcon name="search" class="size-4" />
          </span>
          <input
            v-model="pager.search.value"
            type="search"
            class="min-h-11 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
            :placeholder="t('users.searchPlaceholder')"
          />
        </label>
      </div>

      <p v-if="pageError" role="alert" class="m-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
        {{ pageError }}
        <button type="button" class="ml-2 font-semibold underline" @click="loadUsers">
          {{ t('common.retry') }}
        </button>
      </p>

      <!-- Rows scroll inside the card so the search bar and pagination stay on screen. -->
      <BaseTable
        :columns="columns"
        :rows="rows"
        row-key="id"
        :loading="loading"
        max-height="calc(100dvh - 22rem)"
      >
        <template #header-username>
          <button type="button" class="font-medium text-slate-600" @click="sortBy('username')">
            {{ t('users.userColumn') }} <span aria-hidden="true">{{ sortIndicator('username') }}</span>
          </button>
        </template>
        <template #header-role>
          <button type="button" class="font-medium text-slate-600" @click="sortBy('role')">
            {{ t('users.roleColumn') }} <span aria-hidden="true">{{ sortIndicator('role') }}</span>
          </button>
        </template>
        <template #header-lastLoginAt>
          <button type="button" class="font-medium text-slate-600" @click="sortBy('lastLoginAt')">
            {{ t('users.lastLoginColumn') }} <span aria-hidden="true">{{ sortIndicator('lastLoginAt') }}</span>
          </button>
        </template>
        <template #header-isActive>
          <button type="button" class="font-medium text-slate-600" @click="sortBy('isActive')">
            {{ t('users.statusColumn') }} <span aria-hidden="true">{{ sortIndicator('isActive') }}</span>
          </button>
        </template>
        <template #cell-username="{ row }">
          <div class="flex min-w-56 items-center justify-start gap-3 text-left">
            <span class="grid size-10 shrink-0 place-items-center rounded-full bg-brand-50">
              <BaseIcon name="profile" class="size-5 text-ink" />
            </span>
            <div class="min-w-0">
              <p class="truncate font-semibold text-slate-900">{{ row.fullName }}</p>
              <p class="mt-0.5 truncate text-sm text-slate-500">{{ row.username }}</p>
            </div>
          </div>
        </template>
        <template #cell-role="{ row }">
          <div class="flex w-full justify-center">
            <span
              class="inline-flex min-h-7 items-center rounded-md border border-slate-300 bg-white px-3 text-xs font-medium text-black"
            >
              {{ t(`roles.${row.role}`) }}
            </span>
          </div>
        </template>
        <template #cell-lastLoginAt="{ row }">
          <span class="whitespace-nowrap text-slate-600">{{ displayLastLogin(row.lastLoginAt) }}</span>
        </template>
        <template #cell-isActive="{ row }">
          <span
            class="inline-flex min-h-7 items-center gap-1.5 rounded-full px-3 text-xs font-medium"
            :class="row.isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'"
          >
            <span class="size-1.5 rounded-full" :class="row.isActive ? 'bg-emerald-500' : 'bg-slate-400'" />
            {{ t(row.isActive ? 'users.active' : 'users.inactive') }}
          </span>
        </template>
        <template #cell-actions="{ row }">
          <div class="flex justify-center">
            <BaseActionMenu
              :label="t('users.actionsFor', { name: row.fullName })"
              :items="actionItems(row)"
              :disabled="saving"
              @select="(key) => onAction(row, key)"
            />
          </div>
        </template>
        <template #empty>
          {{ t(pager.search.value ? 'users.noSearchResults' : 'users.noUsers') }}
        </template>
      </BaseTable>

      <footer class="border-t border-slate-100 px-4 py-3">
        <p class="text-xs text-slate-500">
        </p>
      </footer>
    </div>

    <BaseModal
      v-model:open="dialogOpen"
      :title="dialogTitle"
      size="lg"
      placement="right"
    >
      <form class="flex min-h-full flex-col" @submit.prevent="submitDialog">
        <p class="mb-6 text-sm text-slate-500">{{ t('users.description') }}</p>
        <div class="space-y-4">
        <template v-if="dialogMode === 'create'">
          <BaseInput v-model="form.username" :label="t('users.username')" autocomplete="off" required />
          <BaseInput v-model="form.fullName" :label="t('users.fullName')" autocomplete="name" required />
          <BaseInput
            v-model="form.password"
            :label="t('auth.password')"
            type="password"
            autocomplete="new-password"
            :hint="t('users.passwordHint')"
            required
          />
          <BaseInput
            v-model="form.confirmPassword"
            :label="t('users.confirmPassword')"
            type="password"
            autocomplete="new-password"
            required
          />
        </template>
        <template v-else-if="dialogMode === 'edit'">
          <BaseInput v-model="form.fullName" :label="t('users.fullName')" autocomplete="name" required />
        </template>
        <label v-if="dialogMode !== 'reset-password'" class="flex flex-col gap-1.5">
          <span class="text-sm font-medium text-slate-700">{{ t('users.role') }}</span>
          <select
            v-model="form.role"
            class="min-h-11 rounded-lg border border-slate-300 bg-white px-3 text-base outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
          >
            <option :value="Role.CASHIER">{{ t('roles.CASHIER') }}</option>
            <option :value="Role.ADMIN">{{ t('roles.ADMIN') }}</option>
          </select>
        </label>
        <BaseInput
          v-if="dialogMode === 'reset-password'"
          v-model="form.newPassword"
          :label="t('users.newPassword')"
          type="password"
          autocomplete="new-password"
          :hint="t('users.passwordHint')"
          required
        />
        <BaseInput
          v-if="dialogMode === 'reset-password'"
          v-model="form.confirmPassword"
          :label="t('users.confirmPassword')"
          type="password"
          autocomplete="new-password"
          required
        />
        <p v-if="formError" role="alert" class="text-sm text-red-600">{{ formError }}</p>
        </div>
        <div class="sticky -bottom-4 -mx-5 -mb-4 mt-auto flex justify-end gap-2 border-t border-slate-200 bg-white px-5 py-4">
          <BaseButton
            variant="secondary"
            @click="dialogMode === 'create' ? (clearConfirmOpen = true) : (dialogOpen = false)"
          >
            {{ dialogMode === 'create' ? t('users.clearAll') : t('common.cancel') }}
          </BaseButton>
          <BaseButton type="submit" :loading="saving">{{ t('common.save') }}</BaseButton>
        </div>
      </form>
    </BaseModal>

    <BaseModal v-model:open="createConfirmOpen" :title="t('users.createTitle')" size="sm">
      <p class="text-sm text-slate-600">{{ t('users.confirmCreate') }}</p>
      <template #footer>
        <BaseButton variant="secondary" @click="createConfirmOpen = false">{{ t('common.no') }}</BaseButton>
        <BaseButton @click="createConfirmed = true; createConfirmOpen = false; submitDialog()">
          {{ t('common.yes') }}
        </BaseButton>
      </template>
    </BaseModal>

    <BaseModal
      v-model:open="clearConfirmOpen"
      :title="t('users.clearAll')"
      size="sm"
    >
      <p class="text-sm text-slate-600">{{ t('users.clearAllConfirm') }}</p>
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
      :title="t('users.deleteUser')"
      :close-on-backdrop="false"
      size="sm"
      @update:open="closeDelete"
    >
      <p class="text-sm text-slate-600">
        {{ t('users.deleteConfirm', { name: deleteTarget?.fullName ?? '' }) }}
      </p>
      <template #footer>
        <BaseButton variant="secondary" :disabled="saving" @click="closeDelete()">
          {{ t('common.cancel') }}
        </BaseButton>
        <BaseButton variant="danger" :loading="saving" @click="deleteUser">
          {{ t('users.deleteUser') }}
        </BaseButton>
      </template>
    </BaseModal>
  </section>
</template>
