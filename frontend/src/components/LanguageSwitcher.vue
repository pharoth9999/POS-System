<script setup lang="ts">
import { storeToRefs } from 'pinia'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

import FlagIcon from '@/components/FlagIcon.vue'
import type { AppLocale } from '@/locales'
import { useSettingsStore } from '@/stores/settingsStore'

const settings = useSettingsStore()
const { locale } = storeToRefs(settings)
const { t } = useI18n()

/** The language a click switches to. */
const other = computed<AppLocale>(() => (locale.value === 'km' ? 'en' : 'km'))
</script>

<template>
  <!-- One round flag: the current language. Clicking it switches to the other language. -->
  <button
    type="button"
    :lang="locale"
    :aria-label="`${t('language.label')}: ${t(`language.${other}`)}`"
    :title="t(`language.${other}`)"
    class="shrink-0 p-1.5 transition"
    @click="settings.setLocale(other)"
  >
    <!-- Same frame as the account box (UserChip): 6px padding + 1px border around a 40px circle. -->
    <span class="block size-10 overflow-hidden rounded-full">
      <FlagIcon :code="locale" />
    </span>
  </button>
</template>
