<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import BaseButton from '@/components/base/BaseButton.vue'
import BaseInput from '@/components/base/BaseInput.vue'
import { toApiError } from '@/services/api'
import { useAuthStore } from '@/stores/authStore'

withDefaults(defineProps<{ showCancel?: boolean }>(), { showCancel: false })
const emit = defineEmits<{ cancel: [] }>()

const { t } = useI18n()
const auth = useAuthStore()
const oldPassword = ref('')
const newPassword = ref('')
const confirmPassword = ref('')
const submitting = ref(false)
const filled = computed(() => !!oldPassword.value && !!newPassword.value && !!confirmPassword.value)
const formError = ref('')
const formNotice = ref('')

async function submit() {
  formError.value = ''
  formNotice.value = ''
  if (newPassword.value.length < 8) {
    formError.value = t('auth.passwordTooShort')
    return
  }
  if (newPassword.value !== confirmPassword.value) {
    formError.value = t('auth.passwordMismatch')
    return
  }

  submitting.value = true
  try {
    await auth.changePassword({ oldPassword: oldPassword.value, newPassword: newPassword.value })
    formNotice.value = t('auth.passwordChanged')
    oldPassword.value = ''
    newPassword.value = ''
    confirmPassword.value = ''
  } catch (error: unknown) {
    const apiError = toApiError(error)
    formError.value = t(apiError.isNetworkError ? 'errors.network' : 'auth.changePasswordFailed')
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <form class="space-y-4" @submit.prevent="submit">
    <BaseInput
      v-model="oldPassword"
      :label="t('auth.oldPassword')"
      type="password"
      autocomplete="current-password"
      required
    />
    <BaseInput
      v-model="newPassword"
      :label="t('auth.newPassword')"
      type="password"
      autocomplete="new-password"
      required
    />
    <BaseInput
      v-model="confirmPassword"
      :label="t('auth.confirmPassword')"
      type="password"
      autocomplete="new-password"
      required
    />
    <p v-if="formError" role="alert" class="text-sm text-red-600">{{ formError }}</p>
    <p v-if="formNotice" role="status" class="text-sm text-emerald-700">{{ formNotice }}</p>
    <div class="flex justify-end gap-2 pt-2">
      <BaseButton v-if="showCancel" variant="secondary" @click="emit('cancel')">
        {{ t('common.cancel') }}
      </BaseButton>
      <BaseButton type="submit" :loading="submitting" :disabled="!filled">{{
        t('common.save')
      }}</BaseButton>
    </div>
  </form>
</template>
