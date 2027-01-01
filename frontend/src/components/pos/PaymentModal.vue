<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import BaseButton from '@/components/base/BaseButton.vue'
import BaseChoiceTabs from '@/components/base/BaseChoiceTabs.vue'
import BaseIcon from '@/components/base/BaseIcon.vue'
import BaseInput from '@/components/base/BaseInput.vue'
import BaseModal from '@/components/base/BaseModal.vue'
import { useMoney } from '@/composables/useMoney'
import type { SaleCurrency, SaleMethod, SaleTender } from '@/types'
import { groupDigits } from '@/utils/numberInput'
import { tenderQuickAmounts, tenderSummary } from '@/utils/paymentMath'
import { formatQuantity } from '@/utils/quantity'

/**
 * The POS payment dialog: pick how (Cash / KHQR), then the currency (USD / KHR), type what was
 * received. Cash shows the change. Less than the total is only allowed for a member: the rest
 * (total − received) goes on their debt by itself (type 0 to put it all on debt). Emits the tender
 * and whether to print the receipt; the parent checks out.
 */
const open = defineModel<boolean>('open', { default: false })
const props = defineProps<{
  /** The sale total in USD (from the cart). */
  total: string
  rate: string
  /** A member is chosen, so the rest may go on their debt. */
  member: boolean
  busy?: boolean
}>()
const emit = defineEmits<{ submit: [payments: SaleTender[], print: boolean] }>()

const { t } = useI18n()
const { format } = useMoney()

const method = ref<SaleMethod>('CASH')
const currency = ref<SaleCurrency>('USD')
const amount = ref('')

const summary = computed(() =>
  tenderSummary({ totalUsd: props.total, method: method.value, currency: currency.value, amount: amount.value, rate: props.rate }),
)
const cash = computed(() => method.value === 'CASH')
/** The total in riel, shown under the dollar total whichever currency is picked. */
const totalKhr = computed(
  () => tenderSummary({ totalUsd: props.total, method: method.value, currency: 'KHR', amount: '', rate: props.rate }).totalInCurrency,
)
const riel = (value: string) => `${groupDigits(value)} ៛`
const inCurrency = (value: string) => (currency.value === 'USD' ? format(value) : riel(value))

/** Why the sale can't be completed yet, or '' when it can. */
const problem = computed(() => {
  const s = summary.value
  if (!s.amountValid) return t(currency.value === 'USD' ? 'pos.amountInvalidUsd' : 'pos.amountInvalidKhr')
  if (s.overpaid && !cash.value) return t('pos.overTotal')
  if (amount.value.trim() === '') return t('pos.enterAmount')
  if (s.short && !props.member) return t('pos.shortNeedsMember')
  return ''
})

/** Cash only: a KHQR payment can't go over the total, and "Exact" fills that in. */
const amounts = computed(() =>
  cash.value ? tenderQuickAmounts(summary.value.totalInCurrency, currency.value) : [],
)
function exact() {
  amount.value = summary.value.totalInCurrency.replace(/\.00$/, '')
}

// A new payment starts as cash in dollars; KHQR and bank start at the exact total.
watch(open, (isOpen) => {
  if (!isOpen) return
  method.value = 'CASH'
  currency.value = 'USD'
  amount.value = ''
})
watch(currency, () => {
  amount.value = ''
  if (!cash.value) exact()
})
watch(method, () => {
  if (!cash.value) exact()
})

/** Which button was pressed: only that one shows the spinner. */
const printing = ref(true)
function submit(print: boolean) {
  if (props.busy || problem.value) return
  printing.value = print
  emit('submit', summary.value.payments, print)
}
</script>

<template>
  <BaseModal v-model:open="open" :title="t('pos.payment')" plain>
    <div class="space-y-4 border-b border-slate-200 pb-4" data-testid="payment">
      <p class="text-sm text-slate-600">{{ t('pos.paymentHint') }}</p>
      <div
        class="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-brand-50 p-4"
        data-testid="payment-total"
      >
        <div class="text-sm">
          <p class="text-slate-700">{{ t('pos.totalToPay') }}:</p>
          <p class="text-slate-500">{{ t('pos.exchangeRate', { rate: groupDigits(formatQuantity(rate)) }) }}</p>
        </div>
        <div class="text-right tabular-nums">
          <p class="text-3xl font-bold text-brand-600" data-testid="payment-total-usd">{{ format(total) }}</p>
          <p class="text-sm text-slate-500" data-testid="payment-total-khr">≈ {{ riel(totalKhr) }}</p>
        </div>
      </div>

      <BaseChoiceTabs
        v-model="method"
        :label="t('pos.method')"
        :options="[
          { value: 'CASH', label: t('pos.methodCash'), icon: 'banknote' },
          { value: 'KHQR', label: t('pos.methodKhqr'), icon: 'qr' },
        ]"
      />
      <BaseChoiceTabs
        v-model="currency"
        :label="t('pos.currency')"
        :options="[
          { value: 'USD', label: t('pos.currencyUsd'), symbol: '$' },
          { value: 'KHR', label: t('pos.currencyKhr'), symbol: '៛' },
        ]"
      />

      <div>
        <div class="relative">
          <BaseInput
            v-model="amount"
            class="!min-h-13 !pr-28 !text-xl !font-semibold !shadow-none"
            grouped
            inputmode="decimal"
            autocomplete="off"
            :label="t('pos.amountReceived', { currency: currency === 'USD' ? '$' : '៛' })"
            :placeholder="inCurrency(summary.totalInCurrency)"
            data-testid="payment-amount"
            @keydown.enter.prevent="submit(true)"
          />
          <BaseButton
            variant="ghost"
            class="absolute bottom-1 right-1 !text-sm hover:!bg-brand-50 hover:!text-brand-600"
            data-testid="payment-exact"
            @click="exact"
          >
            <span class="border-l border-slate-200 pl-3">{{ t('pos.exactAmount') }}</span>
          </BaseButton>
        </div>
        <div v-if="amounts.length" class="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <BaseButton
            v-for="value in amounts"
            :key="value"
            variant="secondary"
            class="!px-2 tabular-nums"
            data-testid="quick-amount"
            @click="amount = value"
          >
            {{ inCurrency(value) }}
          </BaseButton>
        </div>
      </div>

      <div class="space-y-1 text-sm text-slate-600" data-testid="payment-summary">
        <div v-if="cash && summary.overpaid" class="flex items-start justify-between gap-3">
          <span>{{ t('pos.paymentChange') }}</span>
          <div class="text-right tabular-nums">
            <p class="text-lg font-bold text-slate-900">{{ format(summary.changeUsd) }}</p>
            <p>≈ {{ riel(summary.changeKhr) }}</p>
          </div>
        </div>
        <p v-if="summary.short" class="flex items-baseline justify-between gap-3">
          <span>{{ t('pos.remaining') }}</span>
          <strong class="text-base tabular-nums" :class="amount === '' ? 'text-slate-900' : 'text-red-700'">{{ format(summary.remainingUsd) }}</strong>
        </p>
        <p v-if="summary.short && member && amount !== ''" class="font-medium text-amber-700" data-testid="payment-debt">
          {{ t('pos.debtRest', { amount: format(summary.remainingUsd) }) }}
        </p>
        <p v-if="!summary.short && !summary.overpaid" class="font-medium text-emerald-700">{{ t('pos.paidExact') }}</p>
      </div>

      <p v-if="problem && amount !== ''" class="text-sm text-red-600" role="alert" data-testid="payment-problem">{{ problem }}</p>
    </div>

    <template #footer>
      <div class="grid w-full gap-2 py-1 sm:grid-cols-2">
        <BaseButton
          :loading="busy && printing"
          :disabled="busy || Boolean(problem)"
          data-testid="payment-submit"
          @click="submit(true)"
        >
          <BaseIcon v-if="!(busy && printing)" name="print" class="size-5" />
          {{ t('common.savePrint') }}
        </BaseButton>
        <BaseButton
          variant="outline"
          :loading="busy && !printing"
          :disabled="busy || Boolean(problem)"
          data-testid="payment-submit-only"
          @click="submit(false)"
        >
          {{ t('common.saveOnly') }}
        </BaseButton>
      </div>
    </template>
  </BaseModal>
</template>
