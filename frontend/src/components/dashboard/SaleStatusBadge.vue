<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { SaleStatusKind } from '@/utils/saleStatus'

/** The Paid / Credit / Voided pill (Sales history and the sale details window). */
defineProps<{ status: SaleStatusKind }>()
const { t } = useI18n()

const STYLES: Record<SaleStatusKind, string> = {
  PAID: 'bg-emerald-50 text-emerald-700',
  CREDIT: 'bg-amber-50 text-amber-700',
  VOIDED: 'bg-slate-100 text-slate-600',
}
</script>

<template>
  <span
    class="inline-flex min-h-7 items-center rounded-full px-3 text-xs font-medium"
    :class="STYLES[status]"
    >{{ t(`members.saleStatuses.${status}`) }}</span
  >
</template>
