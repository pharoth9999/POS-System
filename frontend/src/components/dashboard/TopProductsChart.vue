<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { Dashboard } from '@/services/reportService'
import { formatMoney } from '@/utils/formatMoney'
import { money } from '@/utils/money'
import { stockLabel } from '@/utils/quantity'

/**
 * Dashboard "Top-selling products": the period's best sellers by sales amount (the dashboard
 * API's `topProducts`, at most 5, highest first) as horizontal bars. The longest bar is the top
 * seller; the others are scaled to it.
 */
const props = defineProps<{ products: Dashboard['topProducts'] }>()
const { t, locale } = useI18n()

const top = computed(() => props.products[0]?.salesUsd ?? '0.00')
const rows = computed(() =>
  props.products.map((product) => ({
    ...product,
    name: locale.value === 'km' ? product.nameKm : product.nameEn || product.nameKm,
    // Width as a share of the top seller; at least a sliver so a tiny seller still shows.
    width: money(top.value).gt(0)
      ? `${Math.max(2, money(product.salesUsd).div(top.value).times(100).toNumber())}%`
      : '0%',
  })),
)
const amount = (value: string) =>
  formatMoney(value, { locale: locale.value === 'km' ? 'km-KH' : 'en-US' })
</script>

<template>
  <div class="flex h-full flex-col gap-4">
    <h2 class="text-xl font-semibold text-slate-900">{{ t('dashboard.topSelling') }}</h2>
    <ol
      v-if="rows.length"
      class="flex flex-1 flex-col justify-center gap-4"
      data-testid="top-products"
    >
      <li v-for="(row, index) in rows" :key="row.id" class="min-w-0">
        <div class="mb-1.5 flex items-baseline justify-between gap-3 text-sm">
          <span class="flex min-w-0 items-baseline gap-2">
            <span class="shrink-0 text-xs font-semibold text-slate-400 tabular-nums">{{
              index + 1
            }}</span>
            <span class="truncate font-medium text-slate-800" :title="row.name">{{
              row.name
            }}</span>
          </span>
          <span class="shrink-0 text-right whitespace-nowrap">
            <strong class="font-semibold text-slate-900 tabular-nums">{{
              amount(row.salesUsd)
            }}</strong>
            <span class="ml-1.5 text-xs text-slate-500">{{
              t('dashboard.quantitySold', { quantity: stockLabel(row.quantity, row, locale) })
            }}</span>
          </span>
        </div>
        <div class="h-2.5 overflow-hidden rounded-full bg-slate-100" aria-hidden="true">
          <div
            class="h-full rounded-full"
            :class="
              index === 0
                ? 'bg-brand-600'
                : 'bg-[color-mix(in_srgb,var(--color-brand-600)_55%,white)]'
            "
            :style="{ width: row.width }"
            data-testid="top-product-bar"
          />
        </div>
      </li>
    </ol>
    <p v-else class="flex flex-1 items-center justify-center text-sm text-slate-500">
      {{ t('dashboard.noTopProducts') }}
    </p>
  </div>
</template>
