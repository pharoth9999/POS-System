<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import ChangePasswordForm from '@/components/auth/ChangePasswordForm.vue'
import BaseButton from '@/components/base/BaseButton.vue'
import BaseInput from '@/components/base/BaseInput.vue'
import BaseSkeleton from '@/components/base/BaseSkeleton.vue'
import SkeletonGroup from '@/components/base/SkeletonGroup.vue'
import ExchangeRateCard from '@/components/settings/ExchangeRateCard.vue'
import MemberLevelsForm from '@/components/settings/MemberLevelsForm.vue'
import { useToast } from '@/composables/useToast'
import { toApiError } from '@/services/api'
import { settingsService } from '@/services/settingsService'

const { t } = useI18n()
const toast = useToast()
const threshold = ref('10')
const savedThreshold = ref('10')
const loadingThreshold = ref(true)
const savingThreshold = ref(false)
const thresholdError = ref('')
const validThreshold = computed(() => /^\d{1,9}(\.\d{1,3})?$/.test(threshold.value))
const thresholdChanged = computed(() => threshold.value !== savedThreshold.value)

onMounted(async () => {
  try {
    threshold.value = (await settingsService.lowStockThreshold()).threshold
    savedThreshold.value = threshold.value
  } catch (error) {
    const apiError = toApiError(error)
    thresholdError.value = t(
      apiError.isNetworkError ? 'errors.network' : 'settings.thresholdLoadFailed',
    )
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
    savedThreshold.value = threshold.value
    toast.success(t('settings.thresholdSaved'))
  } catch (error) {
    const apiError = toApiError(error)
    thresholdError.value = t(
      apiError.isNetworkError ? 'errors.network' : 'settings.thresholdSaveFailed',
    )
  } finally {
    savingThreshold.value = false
  }
}
</script>

<template>
  <div class="relative h-page w-full space-y-6 overflow-y-auto rounded-xl bg-white p-4 sm:p-5">

    <div class="grid w-full grid-cols-1 items-stretch gap-6 lg:grid-cols-2">
      <ExchangeRateCard />

      <section class="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <div class="mb-5 border-b border-slate-100 pb-4">
          <h2 class="text-lg font-semibold text-slate-900">{{ t('settings.lowStockTitle') }}</h2>
          <p class="mt-1 text-sm text-slate-500">{{ t('settings.lowStockDescription') }}</p>
        </div>
        <form class="space-y-4" @submit.prevent="saveThreshold">
          <!-- Not the default number: it may not be the saved one. -->
          <SkeletonGroup v-if="loadingThreshold" class="space-y-2">
            <BaseSkeleton class="h-4 w-40" />
            <BaseSkeleton class="h-11" />
          </SkeletonGroup>
          <BaseInput
            v-else
            v-model="threshold"
            type="text"
            inputmode="decimal"
            :label="t('settings.lowStockThreshold')"
            :hint="t('settings.lowStockDefault')"
            :disabled="savingThreshold"
            required
          />
          <div class="flex justify-end pt-2">
            <BaseButton
              type="submit"
              :disabled="!validThreshold || !thresholdChanged || loadingThreshold"
              :loading="savingThreshold"
            >
              {{ t('common.save') }}
            </BaseButton>
          </div>
        </form>
        <p v-if="thresholdError" role="alert" class="mt-3 text-sm text-red-700">
          {{ thresholdError }}
        </p>
      </section>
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
          <h2 class="text-lg font-semibold text-slate-900">
            {{ t('settings.memberLevels.title') }}
          </h2>
          <p class="mt-1 text-sm text-slate-500">{{ t('settings.memberLevels.description') }}</p>
        </div>
        <MemberLevelsForm />
      </section>
    </div>
  </div>
</template>
