<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import ChangePasswordForm from '@/components/auth/ChangePasswordForm.vue'
import BaseButton from '@/components/base/BaseButton.vue'
import BaseInput from '@/components/base/BaseInput.vue'
import ExchangeRateCard from '@/components/settings/ExchangeRateCard.vue'
import MemberLevelsForm from '@/components/settings/MemberLevelsForm.vue'
import { useToast } from '@/composables/useToast'
import { toApiError } from '@/services/api'
import { settingsService } from '@/services/settingsService'
import { useSettingsStore } from '@/stores/settingsStore'

const { t } = useI18n()
const toast = useToast()
const settings = useSettingsStore()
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

    <ExchangeRateCard />

    <section class="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
      <h2 class="text-lg font-semibold text-slate-900">{{ t('pos.paper') }}</h2>
      <p class="mt-1 text-sm text-slate-500">Choose the default receipt layout for this browser.</p>
      <select v-model="settings.receiptPaperSize" class="mt-3 w-full max-w-xs rounded-lg border border-slate-300 px-3 py-2" @change="settings.setReceiptPaperSize(settings.receiptPaperSize)">
        <option value="80mm">80 mm thermal</option>
        <option value="A4">A4</option>
      </select>
    </section>

    <section class="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
      <div class="mb-5 border-b border-slate-100 pb-4">
        <h2 class="text-lg font-semibold text-slate-900">{{ t('settings.lowStockTitle') }}</h2>
        <p class="mt-1 text-sm text-slate-500">{{ t('settings.lowStockDescription') }}</p>
      </div>
      <form class="grid grid-cols-1 items-start gap-3 sm:grid-cols-[14rem_auto] sm:gap-y-0" @submit.prevent="saveThreshold">
        <BaseInput
          v-model="threshold"
          class="w-full"
          type="text"
          inputmode="decimal"
          :label="t('settings.lowStockThreshold')"
          :hint="t('settings.lowStockDefault')"
          :disabled="loadingThreshold || savingThreshold"
          required
        />
        <BaseButton
          type="submit"
          class="w-fit justify-self-start sm:mt-6"
          :disabled="!validThreshold || loadingThreshold"
          :loading="savingThreshold"
        >
          {{ t('common.save') }}
        </BaseButton>
      </form>
      <p v-if="thresholdError" role="alert" class="mt-3 text-sm text-red-700">{{ thresholdError }}</p>
    </section>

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
