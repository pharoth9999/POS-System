<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import BaseButton from '@/components/base/BaseButton.vue'
import BaseInput from '@/components/base/BaseInput.vue'
import BaseModal from '@/components/base/BaseModal.vue'
import { useMoney } from '@/composables/useMoney'
import type { SaleCurrency, SaleMethod, SaleTender } from '@/types'
import { groupDigits } from '@/utils/numberInput'
import { tenderSummary } from '@/utils/paymentMath'

/**
 * The POS payment dialog: pick how (Cash / KHQR), then the currency (USD / KHR), type what was
 * received. Cash shows the change. Less than the total is only allowed for a member: the rest
 * (total − received) goes on their debt by itself (type 0 to put it all on debt). Emits the tender;
 * the parent checks out.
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
const emit = defineEmits<{ submit: [payments: SaleTender[]] }>()

const { t } = useI18n()
const { format } = useMoney()

const METHODS: { value: SaleMethod; label: string }[] = [
  { value: 'CASH', label: 'pos.methodCash' },
  { value: 'KHQR', label: 'pos.methodKhqr' },
]
const CURRENCIES: { value: SaleCurrency; label: string }[] = [
  { value: 'USD', label: 'pos.currencyUsd' },
  { value: 'KHR', label: 'pos.currencyKhr' },
]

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

function submit() {
  if (props.busy || problem.value) return
  emit('submit', summary.value.payments)
}
</script>

<template>
  <BaseModal v-model:open="open" :title="t('pos.payment')" size="md">
    <div class="space-y-4" data-testid="payment">
      <div class="flex items-start justify-between gap-4 text-slate-900" data-testid="payment-total">
        <span class="text-3xl font-semibold">{{ t('pos.total') }}</span>
        <div class="text-right tabular-nums">
          <p class="text-3xl font-bold" data-testid="payment-total-usd">{{ format(total) }}</p>
          <p class="text-xl font-semibold text-slate-600" data-testid="payment-total-khr">≈ {{ riel(totalKhr) }}</p>
        </div>
      </div>

      <div>
        <p class="mb-1.5 text-sm font-medium text-slate-700">{{ t('pos.method') }}</p>
        <div class="grid grid-cols-2 gap-2" role="group" :aria-label="t('pos.method')">
          <BaseButton
            v-for="item in METHODS"
            :key="item.value"
            :variant="method === item.value ? 'primary' : 'secondary'"
            :aria-pressed="method === item.value"
            :data-method="item.value"
            @click="method = item.value"
          >
            {{ t(item.label) }}
          </BaseButton>
        </div>
      </div>

      <div>
        <p class="mb-1.5 text-sm font-medium text-slate-700">{{ t('pos.currency') }}</p>
        <div class="grid grid-cols-2 gap-2" role="group" :aria-label="t('pos.currency')">
          <BaseButton
            v-for="item in CURRENCIES"
            :key="item.value"
            :variant="currency === item.value ? 'primary' : 'secondary'"
            :aria-pressed="currency === item.value"
            :data-currency="item.value"
            @click="currency = item.value"
          >
            {{ t(item.label) }}
          </BaseButton>
        </div>
      </div>

      <div class="flex items-end gap-2">
        <BaseInput
          v-model="amount"
          class="flex-1"
          grouped
          inputmode="decimal"
          autocomplete="off"
          :label="t('pos.amountReceived', { currency: currency === 'USD' ? '$' : '៛' })"
          :placeholder="inCurrency(summary.totalInCurrency)"
          data-testid="payment-amount"
          @keydown.enter.prevent="submit"
        />
        <BaseButton variant="secondary" data-testid="payment-exact" @click="exact">{{ t('pos.exactAmount') }}</BaseButton>
      </div>
      <p class="text-sm text-slate-500">{{ t('pos.exchangeRate', { rate }) }}</p>

      <div class="space-y-1 rounded-lg bg-slate-50 p-3" data-testid="payment-summary">
        <template v-if="cash && summary.overpaid">
          <p>{{ t('pos.changeUsd') }} <strong>{{ format(summary.changeUsd) }}</strong></p>
          <p>{{ t('pos.changeKhr') }} <strong>{{ riel(summary.changeKhr) }}</strong></p>
        </template>
        <p v-if="summary.short">
          {{ t('pos.remaining') }} <strong class="text-red-700">{{ format(summary.remainingUsd) }}</strong>
        </p>
        <p v-if="summary.short && member && amount !== ''" class="font-medium text-amber-700" data-testid="payment-debt">
          {{ t('pos.debtRest', { amount: format(summary.remainingUsd) }) }}
        </p>
        <p v-if="!summary.short && !summary.overpaid" class="font-medium text-emerald-700">{{ t('pos.paidExact') }}</p>
      </div>

      <p v-if="problem && amount !== ''" class="text-sm text-red-600" role="alert" data-testid="payment-problem">{{ problem }}</p>
    </div>

    <template #footer>
      <BaseButton variant="secondary" @click="open = false">{{ t('common.cancel') }}</BaseButton>
      <BaseButton :loading="busy" :disabled="Boolean(problem)" data-testid="payment-submit" @click="submit">
        {{ t('pos.completeSale') }}
      </BaseButton>
    </template>
  </BaseModal>
</template>
