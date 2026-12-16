<script setup lang="ts">
import { useI18n } from 'vue-i18n'

import ExchangeRateCard from '@/components/settings/ExchangeRateCard.vue'

const { t } = useI18n()
</script>

<template>
  <div class="space-y-4">
    <h1 class="text-2xl font-bold text-slate-900">{{ t('nav.settings') }}</h1>
    <ExchangeRateCard />
  </div>
</template>
