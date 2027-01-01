<script setup lang="ts">
import { useI18n } from 'vue-i18n'

import type { TransferStatus } from '@/types'

defineProps<{ status: TransferStatus }>()

const { t } = useI18n()

/** Waiting = amber, on the road = blue, done = green, done short = red, done over = amber, cancelled = grey. */
const COLORS: Record<TransferStatus, string> = {
  REQUESTED: 'bg-amber-50 text-amber-700',
  IN_TRANSIT: 'bg-sky-50 text-sky-700',
  RECEIVED: 'bg-emerald-50 text-emerald-700',
  RECEIVED_SHORT: 'bg-red-50 text-red-600',
  RECEIVED_OVER: 'bg-amber-50 text-amber-700',
  CANCELLED: 'bg-slate-100 text-slate-600',
}
</script>

<template>
  <span
    class="inline-flex min-h-7 min-w-28 items-center justify-center whitespace-nowrap rounded-full px-3 text-xs font-medium"
    :class="COLORS[status]"
  >
    {{ t(`transfers.status.${status}`) }}
  </span>
</template>
