<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import BaseButton from '@/components/base/BaseButton.vue'
import BaseIcon from '@/components/base/BaseIcon.vue'
import BaseInput from '@/components/base/BaseInput.vue'
import BaseModal from '@/components/base/BaseModal.vue'
import BasePagination from '@/components/base/BasePagination.vue'
import BaseSearchInput from '@/components/base/BaseSearchInput.vue'
import BaseSelect from '@/components/base/BaseSelect.vue'
import BaseTable from '@/components/base/BaseTable.vue'
import ActiveStatusButton from '@/components/base/ActiveStatusButton.vue'
import BaseIconButton from '@/components/base/BaseIconButton.vue'
import RowActionsMenu, { type RowAction } from '@/components/base/RowActionsMenu.vue'
import RowEditDeleteActions from '@/components/base/RowEditDeleteActions.vue'
import { usePagination } from '@/composables/usePagination'
import { useToast } from '@/composables/useToast'
import { toApiError } from '@/services/api'
import { userService } from '@/services/userService'
import { useAuthStore } from '@/stores/authStore'
import { useSettingsStore } from '@/stores/settingsStore'
import { Role, type User } from '@/types'
import type { TableColumn } from '@/types'
import { daysLeftToDelete } from '@/utils/deactivation'
import { formatDate } from '@/utils/formatDate'

type DialogMode = 'create' | 'edit' | 'reset-password'
type SortOption = '' | 'nameAsc' | 'roleAsc' | 'lastLoginDesc' | 'activeFirst'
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
const pager = usePagination({ limit: 10 })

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
const sortBy = ref<SortOption>('')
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

const rows = computed<UserRow[]>(() => {
  const sorted = !sortBy.value
    ? users.value
    : [...users.value].sort((a, b) => {
        if (sortBy.value === 'nameAsc') return a.fullName.localeCompare(b.fullName)
        if (sortBy.value === 'roleAsc') return a.role.localeCompare(b.role)
        if (sortBy.value === 'lastLoginDesc') {
          return (b.lastLoginAt ? new Date(b.lastLoginAt).getTime() : 0)
            - (a.lastLoginAt ? new Date(a.lastLoginAt).getTime() : 0)
        }
        return Number(b.isActive) - Number(a.isActive)
      })
  return sorted.map((user) => ({ ...user, actions: '' }))
})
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
    if (pager.page.value > pager.totalPages.value) {
      pager.goTo(pager.totalPages.value)
    }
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

  if (dialogMode.value === 'create') {
    if (/\s/.test(form.value.username)) {
      formError.value = t('users.usernameNoSpaces')
      return
    }
    if (!/^[a-zA-Z0-9._-]+$/.test(form.value.username)) {
      formError.value = t('users.usernameInvalid')
      return
    }
    if (form.value.username.trim().length < 3 || form.value.username.trim().length > 50) {
      formError.value = t('users.usernameLength')
      return
    }
    if (form.value.fullName.trim().length > 100) {
      formError.value = t('users.fullNameInvalid')
      return
    }
  } else if (dialogMode.value === 'edit' && form.value.fullName.trim().length > 100) {
    formError.value = t('users.fullNameInvalid')
    return
  }

  const passwordToCheck = dialogMode.value === 'reset-password'
    ? form.value.newPassword
    : form.value.password
  if ((dialogMode.value === 'create' || dialogMode.value === 'reset-password') && passwordToCheck.length < 8) {
    formError.value = t('users.passwordTooShort')
    return
  }
  if ((dialogMode.value === 'create' || dialogMode.value === 'reset-password') && passwordToCheck.length > 72) {
    formError.value = t('users.passwordTooLong')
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
    else if (apiError.status === 400) {
      const messages = apiError.messages.join(' ').toLowerCase()
      if (messages.includes('username')) formError.value = t('users.usernameInvalid')
      else if (messages.includes('password')) formError.value = t('users.passwordInvalid')
      else if (messages.includes('fullname')) formError.value = t('users.fullNameInvalid')
      else formError.value = t('users.validationError')
    }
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

/** You can't deactivate your own account while you're signed in with it. */
function isSelfActive(row: User) {
  return row.id === auth.user?.id && row.isActive
}

/** Why this user can't be deleted yet: it unlocks 10 days after deactivation. Undefined when it can. */
function deleteBlockedReason(row: User): string | undefined {
  const days = daysLeftToDelete(row.deactivatedAt)
  if (days === null) return t('users.deleteAfterTenDays')
  return days ? t('common.deleteDaysLeft', { count: days }, days) : undefined
}

/** The ⋮ menu of a phone card: what the icons do in the table (delete only once deactivated). */
function cardActions(row: User): RowAction[] {
  const actions: RowAction[] = [
    { key: 'edit', label: t('catalog.edit'), icon: 'pencil', disabled: saving.value },
    { key: 'reset', label: t('users.resetPassword'), icon: 'key', disabled: saving.value },
  ]
  if (!row.isActive) {
    const blocked = deleteBlockedReason(row)
    actions.push({
      key: 'delete',
      label: t('catalog.delete'),
      icon: 'trash',
      danger: true,
      disabled: saving.value || !!blocked,
      hint: blocked,
    })
  }
  return actions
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
</script>

<template>
  <section class="flex min-h-[36rem] min-w-0 flex-col gap-3 h-page">
    <div class="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl bg-white shadow-xs">
      <div class="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-300 p-4">
        <p class="text-sm text-slate-500">
          {{ t('common.total') }} • {{ t('users.count', pager.total.value) }}
        </p>
        <div class="ml-auto flex flex-wrap justify-end gap-2">
      <BaseButton @click="openCreateDialog">
        <BaseIcon name="add" class="size-5 sm:size-4" />
        <span class="sr-only sm:not-sr-only">{{ t('users.addUser') }}</span>
      </BaseButton>
        </div>
      </div>
      <div class="flex shrink-0 flex-wrap items-center justify-end gap-3 p-4">
        <BaseSearchInput
          v-model="pager.search.value"
          :label="t('users.searchLabel')"
          :placeholder="t('users.searchPlaceholder')"
          class="w-full sm:w-80"
        />
        <div class="hidden flex-1 sm:block"></div>
        <BaseSelect
          v-model="sortBy"
          :label="t('users.sortLabel')"
          class="sm:!w-52"
        >
          <option value="">{{ t('users.sortDefault') }}</option>
          <option value="nameAsc">{{ t('users.sortNameAsc') }}</option>
          <option value="roleAsc">{{ t('users.sortRoleAsc') }}</option>
          <option value="lastLoginDesc">{{ t('users.sortLastLoginDesc') }}</option>
          <option value="activeFirst">{{ t('users.sortActiveFirst') }}</option>
        </BaseSelect>

      </div>
      <p v-if="pageError" role="alert" class="m-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
        {{ pageError }}
        <button type="button" class="ml-2 font-semibold underline" @click="loadUsers">
          {{ t('common.retry') }}
        </button>
      </p>

      <!-- Mobile cards keep the same user details and actions as the desktop table. -->
      <div class="min-h-0 flex-1 overflow-y-auto p-4 md:hidden" :aria-busy="loading">
        <p v-if="loading" class="py-8 text-center text-sm text-slate-500">{{ t('common.loading') }}</p>
        <p v-else-if="rows.length === 0" class="py-8 text-center text-sm text-slate-500">
          {{ t(pager.search.value ? 'users.noSearchResults' : 'users.noUsers') }}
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
                <p class="truncate font-semibold text-slate-900">{{ row.fullName }}</p>
                <p class="truncate text-sm text-slate-500">{{ row.username }}</p>
              </div>
              <RowActionsMenu
                :name="row.fullName"
                :actions="cardActions(row)"
                @select="onAction(row, $event)"
              />
            </div>
            <div class="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-sm">
              <span class="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700">
                {{ t(`roles.${row.role}`) }}
              </span>
              <!-- Click the status to activate or deactivate; your own active account can't be. -->
              <ActiveStatusButton
                :active="row.isActive"
                :name="row.fullName"
                :disabled="saving || isSelfActive(row)"
                :title="isSelfActive(row) ? t('users.selfDeactivateBlocked') : undefined"
                @toggle="onAction(row, 'status')"
              />
            </div>
            <p class="mt-2 text-xs text-slate-500">
              {{ t('users.lastLoginColumn') }}: {{ displayLastLogin(row.lastLoginAt) }}
            </p>
          </li>
        </ul>
      </div>

      <!-- Rows scroll inside the card so the search bar and pagination stay on screen. -->
      <div class="mx-4 mb-4 hidden min-h-0 min-w-0 flex-1 overflow-hidden rounded-xl border border-slate-300 md:flex">
      <BaseTable
        :columns="columns"
        :rows="rows"
        row-key="id"
        :loading="loading"
        flush
        fill
      >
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
              class="inline-flex min-h-7 min-w-24 items-center justify-center whitespace-nowrap rounded-full bg-slate-100 px-3 text-xs font-medium text-slate-700"
            >
              {{ t(`roles.${row.role}`) }}
            </span>
          </div>
        </template>
        <template #cell-lastLoginAt="{ row }">
          <span class="whitespace-nowrap text-slate-600">{{ displayLastLogin(row.lastLoginAt) }}</span>
        </template>
        <template #cell-isActive="{ row }">
          <!-- Click the status to activate or deactivate; your own active account can't be. -->
          <ActiveStatusButton
            :active="row.isActive"
            :name="row.fullName"
            :disabled="saving || isSelfActive(row)"
            :title="isSelfActive(row) ? t('users.selfDeactivateBlocked') : undefined"
            @toggle="onAction(row, 'status')"
          />
        </template>
        <template #cell-actions="{ row }">
          <div class="flex justify-center">
            <RowEditDeleteActions
              :name="row.fullName"
              :disabled="saving"
              :deletable="!row.isActive"
              :delete-disabled="!!deleteBlockedReason(row)"
              :delete-title="deleteBlockedReason(row)"
              @edit="onAction(row, 'edit')"
              @delete="onAction(row, 'delete')"
            >
              <BaseIconButton
                icon="key"
                :label="t('users.resetPassword')"
                :name="row.fullName"
                :disabled="saving"
                @click="onAction(row, 'reset')"
              />
            </RowEditDeleteActions>
          </div>
        </template>
        <template #empty>
          {{ t(pager.search.value ? 'users.noSearchResults' : 'users.noUsers') }}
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
      v-model:open="dialogOpen"
      :title="dialogTitle"
    >
      <form class="flex min-h-full flex-col" @submit.prevent="submitDialog">
        <p class="mb-6 text-sm text-slate-500">{{ t('users.description') }}</p>
        <!-- mb-4: the last field keeps its distance from the buttons' line. -->
        <div class="mb-4 space-y-4">
        <template v-if="dialogMode === 'create'">
          <BaseInput
            v-model="form.username"
            :label="t('users.username')"
            :placeholder="t('users.usernamePlaceholder')"
            autocomplete="off"
            required
          />
          <BaseInput
            v-model="form.fullName"
            :label="t('users.fullName')"
            :placeholder="t('users.fullNamePlaceholder')"
            autocomplete="name"
            required
          />
          <BaseInput
            v-model="form.password"
            :label="t('auth.password')"
            type="password"
            autocomplete="new-password"
            :hint="t('users.passwordHint')"
            :placeholder="t('users.passwordPlaceholder')"
            required
          />
          <BaseInput
            v-model="form.confirmPassword"
            :label="t('users.confirmPassword')"
            type="password"
            autocomplete="new-password"
            :placeholder="t('users.confirmPasswordPlaceholder')"
            required
          />
        </template>
        <template v-else-if="dialogMode === 'edit'">
          <BaseInput v-model="form.fullName" :label="t('users.fullName')" autocomplete="name" required />
        </template>
        <BaseSelect v-if="dialogMode !== 'reset-password'" v-model="form.role" :label="t('users.role')">
          <option :value="Role.CASHIER">{{ t('roles.CASHIER') }}</option>
          <option :value="Role.ADMIN">{{ t('roles.ADMIN') }}</option>
        </BaseSelect>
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
