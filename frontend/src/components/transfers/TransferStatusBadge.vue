<script setup lang="ts">
import { useI18n } from 'vue-i18n'

import type { TransferStatus } from '@/types'

defineProps<{ status: TransferStatus }>()

const { t } = useI18n()

const COLORS: Record<TransferStatus, string> = {
  REQUESTED: 'bg-amber-50 text-amber-800 ring-amber-200',
  IN_TRANSIT: 'bg-sky-50 text-sky-800 ring-sky-200',
  RECEIVED: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
  RECEIVED_SHORT: 'bg-red-50 text-red-800 ring-red-200',
  CANCELLED: 'bg-slate-100 text-slate-600 ring-slate-200',
}
</script>

<template>
  <span
    class="inline-flex min-h-7 items-center whitespace-nowrap rounded-md px-2.5 text-xs font-semibold ring-1 ring-inset"
    :class="COLORS[status]"
  >
    {{ t(`transfers.status.${status}`) }}
  </span>
</template>
