<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import BaseButton from '@/components/base/BaseButton.vue'
import BaseInput from '@/components/base/BaseInput.vue'
import { useToast } from '@/composables/useToast'
import { toApiError } from '@/services/api'
import { exchangeRateService } from '@/services/exchangeRateService'
import { useSettingsStore } from '@/stores/settingsStore'
import type { CurrentExchangeRate } from '@/types'
import { formatDate } from '@/utils/formatDate'
import { formatQuantityGrouped } from '@/utils/quantity'
import { khrRate, required, validate } from '@/utils/validators'

/**
 * Settings → Exchange rate: the USD→KHR rate sales use now. It follows the National Bank of
 * Cambodia exactly and updates itself every working day; "Update now" fetches it at once. "Set rate"
 * types one by hand (e.g. NBC's site is ahead of the feed); the next new NBC figure replaces it.
 */
const { t } = useI18n()
const toast = useToast()
const settings = useSettingsStore()

const current = ref<CurrentExchangeRate | null>(null)
const loadError = ref('')
const syncing = ref(false)

const riel = (rate: string) => `${formatQuantityGrouped(rate, settings.intlLocale)} ៛`

async function load() {
  loadError.value = ''
  try {
    current.value = await exchangeRateService.current()
  } catch (error: unknown) {
    loadError.value = t(toApiError(error).isNetworkError ? 'errors.network' : 'settings.rate.loadError')
  }
}

async function syncNow() {
  if (syncing.value) return
  syncing.value = true
  try {
    const result = await exchangeRateService.syncNbc()
    current.value = result.current
    toast.success(
      t(result.status === 'saved' ? 'settings.rate.updated' : 'settings.rate.unchanged', {
        rate: riel(result.current.rate),
        date: result.nbcDate,
      }),
    )
  } catch (error: unknown) {
    const { status, isNetworkError } = toApiError(error)
    toast.error(t(status === 502 ? 'settings.rate.nbcDown' : isNetworkError ? 'errors.network' : 'errors.unexpected'))
  } finally {
    syncing.value = false
  }
}

const manual = ref('')
const manualError = ref('')
const setting = ref(false)
async function setManual() {
  if (setting.value) return
  const key = validate(manual.value.trim(), required, khrRate)
  manualError.value = key ? t(key === 'validation.required' ? 'settings.rate.setInvalid' : key) : ''
  if (key) return
  setting.value = true
  try {
    current.value = await exchangeRateService.set(manual.value.trim())
    toast.success(t('settings.rate.setSaved', { rate: riel(current.value.rate) }))
    manual.value = ''
  } catch (error: unknown) {
    const { status, isNetworkError } = toApiError(error)
    toast.error(t(status === 400 ? 'settings.rate.setInvalid' : isNetworkError ? 'errors.network' : 'errors.unexpected'))
  } finally {
    setting.value = false
  }
}

onMounted(load)
</script>

<template>
  <section class="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6" data-testid="exchange-rate">
    <div class="mb-5 border-b border-slate-100 pb-4">
      <h2 class="text-lg font-semibold text-slate-900">{{ t('settings.rate.title') }}</h2>
      <p class="mt-1 text-sm text-slate-500">{{ t('settings.rate.description') }}</p>
    </div>

    <p v-if="loadError" role="alert" class="text-sm text-red-700">{{ loadError }}</p>
    <div v-else class="flex flex-wrap items-center justify-between gap-4">
      <div v-if="current" class="space-y-1">
        <p class="text-2xl font-bold tabular-nums text-slate-900" data-testid="exchange-rate-value">
          1 $ = {{ riel(current.rate) }}
        </p>
        <p class="flex flex-wrap items-center gap-2 text-sm text-slate-500">
          <span
            class="inline-flex min-h-7 items-center rounded-full px-3 text-xs font-medium"
            :class="current.source === 'NBC' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'"
            data-testid="exchange-rate-source"
          >
            {{ t(current.source === 'NBC' ? 'settings.rate.sourceNbc' : 'settings.rate.sourceManual') }}
          </span>
          <span>{{ t('settings.rate.since', { date: formatDate(current.effectiveFrom, 'datetime', settings.intlLocale) }) }}</span>
        </p>
      </div>
      <p v-else class="text-sm text-slate-500">{{ t('common.loading') }}</p>
      <BaseButton variant="secondary" :loading="syncing" data-testid="exchange-rate-sync" @click="syncNow">
        {{ t('settings.rate.updateNow') }}
      </BaseButton>
    </div>

    <form
      v-if="!loadError"
      class="mt-5 grid grid-cols-1 items-start gap-3 border-t border-slate-100 pt-4 sm:grid-cols-[minmax(0,20rem)_auto] sm:gap-y-0"
      novalidate
      data-testid="exchange-rate-manual"
      @submit.prevent="setManual"
    >
      <div class="w-full max-w-xs">
        <BaseInput
          v-model="manual"
          grouped
          inputmode="decimal"
          :label="t('settings.rate.setLabel')"
          :placeholder="t('settings.rate.setPlaceholder')"
          :error="manualError"
          :hint="manualError ? undefined : t('settings.rate.setHint')"
          :disabled="setting"
        />
      </div>
      <BaseButton type="submit" class="w-fit justify-self-start sm:mt-6" :loading="setting" data-testid="exchange-rate-set">
        {{ t('settings.rate.setButton') }}
      </BaseButton>
    </form>
  </section>
</template>
