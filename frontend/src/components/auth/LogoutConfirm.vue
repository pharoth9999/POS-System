<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'

import BaseButton from '@/components/base/BaseButton.vue'
import BaseModal from '@/components/base/BaseModal.vue'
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
  <BaseModal v-model:open="open" :title="t('auth.logout')" size="sm">
    <p class="text-sm text-slate-600">{{ t('auth.logoutConfirm') }}</p>
    <template #footer>
      <BaseButton variant="secondary" @click="open = false">{{ t('common.no') }}</BaseButton>
      <BaseButton @click="logout">{{ t('common.yes') }}</BaseButton>
    </template>
  </BaseModal>
</template>
