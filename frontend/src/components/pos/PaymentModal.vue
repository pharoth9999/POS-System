<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import BaseButton from '@/components/base/BaseButton.vue'
import BaseIcon from '@/components/base/BaseIcon.vue'
import BaseInput from '@/components/base/BaseInput.vue'
import BaseModal from '@/components/base/BaseModal.vue'
import type { IconName } from '@/components/base/icons'
import { useMoney } from '@/composables/useMoney'
import { useSettingsStore } from '@/stores/settingsStore'
import type { SaleCurrency, SaleMethod, SaleTender } from '@/types'
import { groupDigits } from '@/utils/numberInput'
import { tenderSummary } from '@/utils/paymentMath'
import type { ReceiptPaperSize } from '@/utils/print'
import { formatQuantity } from '@/utils/quantity'

/**
 * The POS payment dialog: pick how (Cash / KHQR), then the currency (USD / KHR), type what was
 * received. Cash shows the change. Less than the total is only allowed for a member: the rest
 * (total − received) goes on their debt by itself (type 0 to put it all on debt). The receipt size is
 * chosen here too (remembered on this device). Emits the tender; the parent checks out and prints.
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
const settings = useSettingsStore()

const METHODS: { value: SaleMethod; label: string; icon: IconName }[] = [
  { value: 'CASH', label: 'pos.methodCash', icon: 'banknote' },
  { value: 'KHQR', label: 'pos.methodKhqr', icon: 'qr' },
]
const CURRENCIES: { value: SaleCurrency; label: string; symbol: string }[] = [
  { value: 'USD', label: 'pos.currencyUsd', symbol: '$' },
  { value: 'KHR', label: 'pos.currencyKhr', symbol: '៛' },
]
const PAPER_SIZES: { value: ReceiptPaperSize; label: string }[] = [
  { value: '80mm', label: '80 mm' },
  { value: 'A4', label: 'A4' },
]
const tileClass =
  'min-h-15 min-w-0 flex-col !gap-1.5 !rounded-md border border-slate-200 !px-1 py-2 text-center !text-sm !leading-normal text-slate-600 aria-pressed:border-slate-400 aria-pressed:bg-slate-100 aria-pressed:font-semibold aria-pressed:text-slate-900'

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
  <BaseModal v-model:open="open" :title="t('pos.payment')" plain>
    <div class="space-y-4 border-b border-slate-200 pb-4" data-testid="payment">
      <div class="flex items-end justify-between gap-4 border-b border-slate-200 pb-4" data-testid="payment-total">
        <span class="text-sm font-medium text-slate-600">{{ t('pos.total') }}</span>
        <div class="text-right tabular-nums">
          <p class="text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl" data-testid="payment-total-usd">{{ format(total) }}</p>
          <p class="mt-1 text-sm text-slate-600" data-testid="payment-total-khr">≈ {{ riel(totalKhr) }}</p>
        </div>
      </div>

      <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <p class="mb-1.5 text-sm font-medium text-slate-700">{{ t('pos.method') }}</p>
          <div class="grid grid-cols-2 gap-2" role="group" :aria-label="t('pos.method')">
            <BaseButton
              v-for="item in METHODS"
              :key="item.value"
              variant="ghost"
              :class="tileClass"
              :aria-pressed="method === item.value"
              :data-method="item.value"
              @click="method = item.value"
            >
              <BaseIcon :name="item.icon" class="size-4" />
              <span>{{ t(item.label) }}</span>
            </BaseButton>
          </div>
        </div>
        <div>
          <p class="mb-1.5 text-sm font-medium text-slate-700">{{ t('pos.currency') }}</p>
          <div class="grid grid-cols-2 gap-2" role="group" :aria-label="t('pos.currency')">
            <BaseButton
              v-for="item in CURRENCIES"
              :key="item.value"
              variant="ghost"
              :class="tileClass"
              :aria-pressed="currency === item.value"
              :data-currency="item.value"
              @click="currency = item.value"
            >
              <span class="grid size-4 place-items-center font-semibold leading-none" aria-hidden="true">{{ item.symbol }}</span>
              <span>{{ t(item.label) }}</span>
            </BaseButton>
          </div>
        </div>
      </div>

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
          @keydown.enter.prevent="submit"
        />
        <BaseButton
          variant="ghost"
          class="absolute bottom-1 right-1 !text-sm"
          data-testid="payment-exact"
          @click="exact"
        >
          <span class="border-l border-slate-200 pl-3">{{ t('pos.exactAmount') }}</span>
        </BaseButton>
      </div>

      <div>
        <p class="mb-1.5 text-sm font-medium text-slate-700">{{ t('pos.paper') }}</p>
        <div class="grid grid-cols-2 gap-2" role="group" :aria-label="t('pos.paper')">
          <BaseButton
            v-for="item in PAPER_SIZES"
            :key="item.value"
            variant="ghost"
            :class="[tileClass, '!min-h-11']"
            :aria-pressed="settings.receiptPaperSize === item.value"
            :data-paper="item.value"
            @click="settings.setReceiptPaperSize(item.value)"
          >
            {{ item.label }}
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
      <p class="mr-auto text-xs text-slate-600">{{ t('pos.exchangeRate', { rate: groupDigits(formatQuantity(rate)) }) }}</p>
      <BaseButton :loading="busy" :disabled="Boolean(problem)" data-testid="payment-submit" @click="submit">
        {{ t('pos.completeSale') }}
      </BaseButton>
    </template>
  </BaseModal>
</template>
