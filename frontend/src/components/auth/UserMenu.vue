<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'

import BaseModal from '@/components/base/BaseModal.vue'
import ChangePasswordForm from '@/components/auth/ChangePasswordForm.vue'
import UserChip from '@/components/auth/UserChip.vue'
import { useAuthStore } from '@/stores/authStore'

const props = withDefaults(defineProps<{ profileToSettings?: boolean }>(), {
  profileToSettings: false,
})
const { t } = useI18n()
const auth = useAuthStore()
const menuOpen = ref(false)
const passwordDialogOpen = ref(false)

function openPasswordDialog() {
  menuOpen.value = false
  passwordDialogOpen.value = true
}
</script>

<template>
  <div v-if="props.profileToSettings" class="flex items-center gap-2">
    <RouterLink
      :to="{ name: 'settings' }"
      class="group rounded-xl"
      :aria-label="auth.user?.username"
    >
      <UserChip />
    </RouterLink>
  </div>

  <div v-else class="relative">
    <button
      type="button"
      class="group rounded-xl"
      :aria-expanded="menuOpen"
      aria-haspopup="menu"
      :aria-label="auth.user?.username"
      @click="menuOpen = !menuOpen"
    >
      <UserChip />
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
    </div>
  </div>

  <BaseModal v-model:open="passwordDialogOpen" :title="t('auth.passwordDialogTitle')" size="sm">
    <ChangePasswordForm show-cancel @cancel="passwordDialogOpen = false" />
  </BaseModal>
</template>
