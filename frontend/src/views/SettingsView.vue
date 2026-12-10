<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import ChangePasswordForm from '@/components/auth/ChangePasswordForm.vue'
import MemberLevelsForm from '@/components/settings/MemberLevelsForm.vue'

const { t } = useI18n()
const toast = useToast()
const threshold = ref('10')
const loadingThreshold = ref(true)
const savingThreshold = ref(false)
const thresholdError = ref('')
const validThreshold = computed(() => /^\d{1,9}(\.\d{1,3})?$/.test(threshold.value))

onMounted(async () => {
  try {
    threshold.value = (await settingsService.lowStockThreshold()).threshold
  } catch (error) {
    const apiError = toApiError(error)
    thresholdError.value = t(apiError.isNetworkError ? 'errors.network' : 'settings.thresholdLoadFailed')
  } finally {
    loadingThreshold.value = false
  }
})

async function saveThreshold() {
  if (!validThreshold.value) return
  savingThreshold.value = true
  thresholdError.value = ''
  try {
    threshold.value = (await settingsService.updateLowStockThreshold(threshold.value)).threshold
    toast.success(t('settings.thresholdSaved'))
  } catch (error) {
    const apiError = toApiError(error)
    thresholdError.value = t(apiError.isNetworkError ? 'errors.network' : 'settings.thresholdSaveFailed')
  } finally {
    savingThreshold.value = false
  }
}
</script>

<template>
  <div class="w-full space-y-6">
    <div>
      <h1 class="text-2xl font-bold tracking-tight text-slate-900">{{ t('nav.settings') }}</h1>
      <p class="mt-1 text-sm text-slate-500">{{ t('settings.accountDescription') }}</p>
    </div>

    <div class="grid w-full grid-cols-1 items-stretch gap-6 lg:grid-cols-2">
      <section class="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <div class="mb-5 border-b border-slate-100 pb-4">
          <h2 class="text-lg font-semibold text-slate-900">{{ t('auth.passwordDialogTitle') }}</h2>
          <p class="mt-1 text-sm text-slate-500">{{ t('settings.passwordDescription') }}</p>
        </div>
        <ChangePasswordForm />
      </section>

      <section class="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <div class="mb-5 border-b border-slate-100 pb-4">
          <h2 class="text-lg font-semibold text-slate-900">{{ t('settings.memberLevels.title') }}</h2>
          <p class="mt-1 text-sm text-slate-500">{{ t('settings.memberLevels.description') }}</p>
        </div>
        <MemberLevelsForm />
      </section>
    </div>
  </div>
</template>
