<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { formatMoney } from '@/utils/formatMoney'
import { money, sumMoney, toMoneyString } from '@/utils/money'

/**
 * Dashboard "Sales by payment method": the period's completed sales split into Cash (net of
 * change), KHQR and Credit (left on a member's debt), as a donut with the total in the middle.
 * The three come from the dashboard API (`cashUsd`, `khqrUsd`, `newCreditUsd`) and add up to
 * total sales.
 */
const props = defineProps<{ cash: string; khqr: string; credit: string }>()
const { t, locale } = useI18n()

const METHODS = [
  { key: 'CASH', stroke: 'stroke-brand-600', dot: 'bg-brand-600' },
  { key: 'KHQR', stroke: 'stroke-cyan-500', dot: 'bg-cyan-500' },
  { key: 'CREDIT', stroke: 'stroke-amber-500', dot: 'bg-amber-500' },
] as const
const RADIUS = 70
const CIRCUMFERENCE = 2 * Math.PI * RADIUS
// A thin white gap between slices.
const GAP = 2

const amounts = computed(() => ({ CASH: props.cash, KHQR: props.khqr, CREDIT: props.credit }))
// A negative figure (more change given than cash taken) draws as nothing.
const drawn = (value: string) => (money(value).gt(0) ? value : '0.00')
const total = computed(() =>
  toMoneyString(sumMoney(METHODS.map((m) => drawn(amounts.value[m.key])))),
)
const hasSales = computed(() => money(total.value).gt(0))

const slices = computed(() => {
  let start = 0
  return METHODS.map((method) => {
    const value = amounts.value[method.key]
    const share = hasSales.value ? money(drawn(value)).div(total.value) : money('0')
    const length = share.times(CIRCUMFERENCE).toNumber()
    const slice = {
      ...method,
      value,
      percent: share.times(100).toFixed(1),
      // Slices start at 12 o'clock and go clockwise (the circle is turned -90°).
      dash: `${Math.max(0, length - (length > GAP * 2 ? GAP : 0))} ${CIRCUMFERENCE}`,
      offset: -start,
      visible: length > 0,
    }
    start += length
    return slice
  })
})

const amount = (value: string) =>
  formatMoney(value, { locale: locale.value === 'km' ? 'km-KH' : 'en-US' })
const label = (key: string) => t(`dashboard.paymentMethods.${key}`)
const summary = computed(() =>
  slices.value
    .map((slice) => `${label(slice.key)}: ${amount(slice.value)} (${slice.percent}%)`)
    .join(', '),
)
</script>

<template>
  <div class="flex h-full flex-col gap-4">
    <h2 class="text-xl font-semibold text-slate-900">{{ t('dashboard.salesByMethod') }}</h2>
    <div class="flex flex-1 flex-wrap items-center justify-center gap-6">
      <div class="relative size-44 shrink-0">
        <svg
          viewBox="0 0 180 180"
          class="size-full -rotate-90"
          role="img"
          :aria-label="`${t('dashboard.salesByMethod')}: ${summary}`"
        >
          <circle
            cx="90"
            cy="90"
            :r="RADIUS"
            fill="none"
            stroke-width="22"
            class="stroke-slate-100"
          />
          <template v-for="slice in slices" :key="slice.key">
            <circle
              v-if="slice.visible"
              cx="90"
              cy="90"
              :r="RADIUS"
              fill="none"
              stroke-width="22"
              :class="slice.stroke"
              :stroke-dasharray="slice.dash"
              :stroke-dashoffset="slice.offset"
              :data-method="slice.key"
            />
          </template>
        </svg>
        <div class="absolute inset-0 grid place-content-center text-center" aria-hidden="true">
          <span class="text-xs text-slate-500">{{ t('dashboard.sales') }}</span>
          <strong class="text-lg font-bold text-slate-900 tabular-nums" data-testid="donut-total">{{
            amount(total)
          }}</strong>
        </div>
      </div>
      <ul class="min-w-40 flex-1 space-y-3 text-sm" data-testid="donut-legend">
        <li
          v-for="slice in slices"
          :key="slice.key"
          class="flex items-center justify-between gap-3"
          :data-method="slice.key"
        >
          <span class="flex min-w-0 items-center gap-2">
            <span class="size-2.5 shrink-0 rounded-full" :class="slice.dot" aria-hidden="true" />
            <span class="truncate text-slate-700">{{ label(slice.key) }}</span>
          </span>
          <span class="text-right whitespace-nowrap">
            <strong class="font-semibold text-slate-900 tabular-nums">{{
              amount(slice.value)
            }}</strong>
            <span class="ml-1.5 text-xs text-slate-500 tabular-nums">{{ slice.percent }}%</span>
          </span>
        </li>
      </ul>
    </div>
    <p v-if="!hasSales" class="text-center text-sm text-slate-500">{{ t('dashboard.noSales') }}</p>
  </div>
</template>
