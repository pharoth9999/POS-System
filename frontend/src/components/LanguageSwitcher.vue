<script setup lang="ts">
import { storeToRefs } from 'pinia'
import { useI18n } from 'vue-i18n'

import type { AppLocale } from '@/locales'
import { useSettingsStore } from '@/stores/settingsStore'

const settings = useSettingsStore()
const { locale } = storeToRefs(settings)
const { t } = useI18n()

const LANGUAGES: AppLocale[] = ['km', 'en']
</script>

<template>
  <!-- A two-sided pill: the filled half slides to the current language. It looks small, but each
       side's `before:` keeps the touch target 44px. -->
  <div
    class="relative grid shrink-0 grid-cols-2 rounded-full border border-brand-600 bg-white"
    role="group"
    :aria-label="t('language.label')"
  >
    <span
      class="pointer-events-none absolute inset-y-0 left-0 w-1/2 rounded-full bg-brand-600 transition-transform duration-200"
      :class="locale === 'en' && 'translate-x-full'"
      aria-hidden="true"
    />
    <button
      v-for="code in LANGUAGES"
      :key="code"
      type="button"
      :lang="code"
      class="relative min-h-8 min-w-11 rounded-full px-2 text-xs font-bold transition-colors before:absolute before:inset-x-0 before:-inset-y-1.5"
      :class="locale === code ? 'text-white' : 'text-brand-600 hover:bg-brand-50'"
      :aria-pressed="locale === code"
      @click="settings.setLocale(code)"
    >
      {{ t(`language.${code}`) }}
    </button>
  </div>
</template>
