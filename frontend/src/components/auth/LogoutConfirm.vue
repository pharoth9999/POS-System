<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'

import ConfirmDialog from '@/components/base/ConfirmDialog.vue'
import { useAuthStore } from '@/stores/authStore'

/** The "Log out?" confirmation: Yes ends the session and goes to the login page. */
const open = defineModel<boolean>('open', { default: false })
const { t } = useI18n()
const router = useRouter()
const auth = useAuthStore()

async function logout() {
  open.value = false
  try {
    await auth.logout()
  } catch {
    // The session is cleared locally even if the server cannot be reached.
  }
  await router.replace({ name: 'login' })
}
</script>

<template>
  <ConfirmDialog
    v-model:open="open"
    :title="t('auth.logout')"
    :message="t('auth.logoutConfirm')"
    :confirm-label="t('common.yes')"
    :cancel-label="t('common.no')"
    @confirm="logout"
  />
</template>
