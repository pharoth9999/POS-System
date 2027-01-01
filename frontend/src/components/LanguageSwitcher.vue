<script setup lang="ts">
import { storeToRefs } from 'pinia'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

import PillToggle from '@/components/base/PillToggle.vue'
import type { AppLocale } from '@/locales'
import { useSettingsStore } from '@/stores/settingsStore'

const settings = useSettingsStore()
const { locale } = storeToRefs(settings)
const { t } = useI18n()

const current = computed({
  get: () => locale.value,
  set: (code: AppLocale) => settings.setLocale(code),
})
</script>

<template>
  <PillToggle
    v-model="current"
    :label="t('language.label')"
    :options="[
      { value: 'km', label: t('language.km'), lang: 'km' },
      { value: 'en', label: t('language.en'), lang: 'en' },
    ]"
    small
  />
</template>
