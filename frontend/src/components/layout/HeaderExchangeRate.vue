<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import BaseButton from '@/components/base/BaseButton.vue'
import BaseIcon from '@/components/base/BaseIcon.vue'
import BaseModal from '@/components/base/BaseModal.vue'
import ExchangeRateCard from '@/components/settings/ExchangeRateCard.vue'
import { useExchangeRate } from '@/composables/useExchangeRate'
import { useSettingsStore } from '@/stores/settingsStore'
import type { CurrentExchangeRate } from '@/types'
import { formatQuantityGrouped } from '@/utils/quantity'

/** The "Exchange rate $1 = 4,073 ៛ ✎" pill in the middle of the top bar; the pencil opens the editor. */
const { t } = useI18n()
const settings = useSettingsStore()
const { rate, failed, load, apply } = useExchangeRate()
const editorOpen = ref(false)
const saving = ref(false)

const label = computed(() => {
  if (rate.value) return `$1 = ${formatQuantityGrouped(rate.value, settings.intlLocale)} ៛`
  return t(failed.value ? 'settings.rate.loadError' : 'common.loading')
})

function onSaved(next: CurrentExchangeRate) {
  apply(next)
  editorOpen.value = false
}

onMounted(() => {
  if (!rate.value) void load()
})
</script>

<template>
  <div
    class="flex items-center gap-x-3 rounded-lg bg-brand-50 pl-3"
    data-testid="header-exchange-rate"
  >
    <span class="hidden text-sm font-medium text-slate-600 md:inline">{{
      t('settings.rate.label')
    }}</span>
    <span class="text-sm font-bold tabular-nums text-slate-900" aria-live="polite">{{
      label
    }}</span>
    <BaseButton
      variant="ghost"
      class="size-11 shrink-0 !px-0 !text-brand-600 hover:!bg-transparent hover:!text-brand-700 focus-visible:!outline-brand-600"
      :aria-label="t('settings.rate.edit')"
      :title="t('settings.rate.edit')"
      aria-haspopup="dialog"
      @click="editorOpen = true"
    >
      <BaseIcon name="pencil" class="size-4" />
    </BaseButton>
  </div>
  <BaseModal
    :open="editorOpen"
    :title="t('settings.rate.edit')"
    size="sm"
    @update:open="!saving && (editorOpen = $event)"
  >
    <ExchangeRateCard v-model:saving="saving" embedded @saved="onSaved" />
  </BaseModal>
</template>
