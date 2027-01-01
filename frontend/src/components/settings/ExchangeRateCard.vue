<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import ArrowText from '@/components/base/ArrowText.vue'
import BaseButton from '@/components/base/BaseButton.vue'
import BaseInput from '@/components/base/BaseInput.vue'
import BaseSkeleton from '@/components/base/BaseSkeleton.vue'
import SkeletonGroup from '@/components/base/SkeletonGroup.vue'
import { useToast } from '@/composables/useToast'
import { toApiError } from '@/services/api'
import { exchangeRateService } from '@/services/exchangeRateService'
import { useSettingsStore } from '@/stores/settingsStore'
import type { CurrentExchangeRate } from '@/types'
import { formatDate } from '@/utils/formatDate'
import { formatQuantityGrouped } from '@/utils/quantity'
import { khrRate, required, validate } from '@/utils/validators'

const { t } = useI18n()
const toast = useToast()
const settings = useSettingsStore()
defineProps<{ embedded?: boolean }>()
const emit = defineEmits<{ saved: [rate: CurrentExchangeRate] }>()
const setting = defineModel<boolean>('saving', { default: false })

const current = ref<CurrentExchangeRate | null>(null)
const loadError = ref('')

const riel = (rate: string) => `${formatQuantityGrouped(rate, settings.intlLocale)} ៛`

async function load() {
  loadError.value = ''
  try {
    current.value = await exchangeRateService.current()
  } catch (error: unknown) {
    loadError.value = t(
      toApiError(error).isNetworkError ? 'errors.network' : 'settings.rate.loadError',
    )
  }
}

const manual = ref('')
const manualError = ref('')
async function setManual() {
  if (setting.value) return
  const key = validate(manual.value.trim(), required, khrRate)
  manualError.value = key ? t(key === 'validation.required' ? 'settings.rate.setInvalid' : key) : ''
  if (key) return
  setting.value = true
  try {
    current.value = await exchangeRateService.set(manual.value.trim())
    loadError.value = ''
    toast.success(t('settings.rate.setSaved', { rate: riel(current.value.rate) }))
    manual.value = ''
    emit('saved', current.value)
  } catch (error: unknown) {
    const { status, isNetworkError } = toApiError(error)
    toast.error(
      t(
        status === 400
          ? 'settings.rate.setInvalid'
          : isNetworkError
            ? 'errors.network'
            : 'errors.unexpected',
      ),
    )
  } finally {
    setting.value = false
  }
}

onMounted(load)
</script>

<template>
  <section
    :class="!embedded && 'rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6'"
    data-testid="exchange-rate"
  >
    <div v-if="!embedded" class="mb-5 border-b border-slate-100 pb-4">
      <h2 class="text-lg font-semibold text-slate-900"><ArrowText :text="t('settings.rate.title')" /></h2>
      <p class="mt-1 text-sm text-slate-500">{{ t('settings.rate.description') }}</p>
    </div>

    <p v-if="loadError" role="alert" class="text-sm text-red-700">{{ loadError }}</p>
    <div v-else>
      <div v-if="current" class="space-y-1">
        <p class="text-2xl font-bold tabular-nums text-slate-900" data-testid="exchange-rate-value">
          1 $ = {{ riel(current.rate) }}
        </p>
        <p v-if="!embedded" class="text-sm text-slate-500">
          {{
            t('settings.rate.since', {
              date: formatDate(current.effectiveFrom, 'datetime', settings.intlLocale),
            })
          }}
        </p>
      </div>
      <SkeletonGroup v-else class="space-y-2">
        <BaseSkeleton class="h-7 w-40" />
        <BaseSkeleton v-if="!embedded" class="h-4 w-56 max-w-full" />
      </SkeletonGroup>
    </div>

    <form
      class="mt-5 space-y-4 border-t border-slate-100 pt-4"
      novalidate
      data-testid="exchange-rate-manual"
      @submit.prevent="setManual"
    >
      <BaseInput
        v-model="manual"
        grouped
        inputmode="decimal"
        :label="t('settings.rate.setLabel')"
        required
        :placeholder="t('settings.rate.setPlaceholder')"
        :error="manualError"
        :hint="manualError ? undefined : t('settings.rate.setHint')"
        :disabled="setting || (!current && !loadError)"
      />
      <div class="flex justify-end pt-2">
        <BaseButton
          type="submit"
          :loading="setting"
          :disabled="!manual.trim() || (!current && !loadError)"
          data-testid="exchange-rate-set"
        >
          {{ t('settings.rate.setButton') }}
        </BaseButton>
      </div>
    </form>
  </section>
</template>
