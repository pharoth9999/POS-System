<script setup lang="ts">
import { useI18n } from 'vue-i18n'

import type { StockStatus } from '@/types'

/** The In stock / Low stock / Out of stock pill, from the backend's `stockStatus`. */
defineProps<{ status: StockStatus }>()
const { t } = useI18n()

const TONES: Record<StockStatus, string> = {
  IN_STOCK: 'bg-emerald-50 text-emerald-700',
  LOW: 'bg-amber-50 text-amber-700',
  OUT: 'bg-red-50 text-red-700',
}
</script>

<template>
  <span
    class="inline-flex min-h-7 min-w-24 items-center justify-center rounded-full px-3 text-xs font-medium whitespace-nowrap"
    :class="TONES[status]"
  >
    {{ t(`products.stockStatus.${status}`) }}
  </span>
</template>
