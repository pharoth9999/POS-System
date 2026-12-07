<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'

import BaseButton from '@/components/base/BaseButton.vue'
import BaseIcon from '@/components/base/BaseIcon.vue'
import BaseModal from '@/components/base/BaseModal.vue'
import ChangePasswordForm from '@/components/auth/ChangePasswordForm.vue'
import { useAuthStore } from '@/stores/authStore'

const props = withDefaults(defineProps<{ profileToSettings?: boolean }>(), {
  profileToSettings: false,
})
const { t } = useI18n()
const router = useRouter()
const auth = useAuthStore()
const menuOpen = ref(false)
const passwordDialogOpen = ref(false)
const logoutConfirmOpen = ref(false)

function openPasswordDialog() {
  menuOpen.value = false
  passwordDialogOpen.value = true
}

async function logout() {
  menuOpen.value = false
  try {
    await auth.logout()
  } catch {
    // The session is cleared locally even if the server cannot be reached.
  }
  await router.replace({ name: 'login' })
}

function requestLogout() {
  menuOpen.value = false
  logoutConfirmOpen.value = true
}
</script>

<template>
  <div v-if="props.profileToSettings" class="flex items-center gap-2">
    <RouterLink
      :to="{ name: 'settings' }"
      class="flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm text-slate-700 hover:bg-slate-100"
    >
      <BaseIcon name="profile" class="size-5 text-ink" />
      <span class="hidden max-w-36 truncate font-semibold sm:inline">{{ auth.user?.username }}</span>
    </RouterLink>
    <button
      type="button"
      class="group flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm font-medium transition-colors hover:bg-red-50 hover:text-red-600 focus-visible:bg-red-50 focus-visible:text-red-600"
      @click="requestLogout"
    >
      <BaseIcon
        name="logout"
        class="size-5 text-ink transition-colors group-hover:text-red-600 group-focus-visible:text-red-600"
      />
      {{ t('auth.logout') }}
    </button>
  </div>

  <div v-else class="relative">
    <button
      type="button"
      class="flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm text-slate-700 hover:bg-slate-100"
      :aria-expanded="menuOpen"
      aria-haspopup="menu"
      @click="menuOpen = !menuOpen"
    >
      <span class="grid size-8 place-items-center rounded-full bg-brand-100 font-semibold text-brand-700">
        {{ auth.user?.username.slice(0, 1).toUpperCase() }}
      </span>
      <span class="hidden max-w-36 truncate sm:inline">{{ auth.user?.username }}</span>
      <span aria-hidden="true">⌄</span>
    </button>

    <div
      v-if="menuOpen"
      class="absolute right-0 z-40 mt-2 w-56 rounded-xl border border-slate-200 bg-white p-2 shadow-lg"
      role="menu"
    >
      <div class="border-b border-slate-100 px-3 py-2">
        <p class="truncate text-sm font-semibold text-slate-900">{{ auth.user?.username }}</p>
        <span class="mt-1 inline-flex rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs font-medium text-slate-600">
          {{ t(`roles.${auth.user?.role}`) }}
        </span>
      </div>
      <button
        type="button"
        role="menuitem"
        class="mt-1 flex min-h-11 w-full items-center rounded-lg px-3 text-left text-sm text-slate-700 hover:bg-slate-50"
        @click="openPasswordDialog"
      >
        {{ t('auth.changePassword') }}
      </button>
      <button
        type="button"
        role="menuitem"
        class="flex min-h-11 w-full items-center rounded-lg px-3 text-left text-sm text-red-600 hover:bg-red-50"
        @click="requestLogout"
      >
        {{ t('auth.logout') }}
      </button>
    </div>
  </div>

  <BaseModal v-model:open="passwordDialogOpen" :title="t('auth.passwordDialogTitle')" size="sm">
    <ChangePasswordForm show-cancel @cancel="passwordDialogOpen = false" />
  </BaseModal>

  <BaseModal v-model:open="logoutConfirmOpen" :title="t('auth.logout')" size="sm">
    <p class="text-sm text-slate-600">{{ t('auth.logoutConfirm') }}</p>
    <template #footer>
      <BaseButton variant="secondary" @click="logoutConfirmOpen = false">{{ t('common.no') }}</BaseButton>
      <BaseButton @click="logoutConfirmOpen = false; logout()">{{ t('common.yes') }}</BaseButton>
    </template>
  </BaseModal>
</template>
