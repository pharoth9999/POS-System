<script setup lang="ts">
import { useI18n } from 'vue-i18n'

import type { MiniUnitProduct, QuantityString } from '@/types'
import { stockLabel } from '@/utils/quantity'

/** Product rows (name, code, × quantity) of the send confirmation and the transfer details window. */
defineProps<{ lines: { id: string; name: string; code: string; quantity: QuantityString; product?: MiniUnitProduct }[] }>()
const { locale } = useI18n()
</script>

<template>
  <ul class="divide-y divide-slate-200 border-b border-slate-200 text-sm">
    <li
      v-for="line in lines"
      :key="line.id"
      class="flex items-center gap-3 px-5 py-3"
      data-testid="transfer-line"
    >
      <span class="min-w-0 flex-1 truncate font-semibold">{{ line.name }}</span>
      <span class="w-28 shrink-0 truncate text-slate-500">{{ line.code }}</span>
      <span class="min-w-14 shrink-0 text-right font-semibold text-brand-600 tabular-nums"
        >× {{ stockLabel(line.quantity, line.product ?? {}, locale) }}</span
      >
    </li>
  </ul>
</template>
