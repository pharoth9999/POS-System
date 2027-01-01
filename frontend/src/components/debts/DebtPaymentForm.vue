<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import BaseButton from '@/components/base/BaseButton.vue'
import BaseChoiceTabs from '@/components/base/BaseChoiceTabs.vue'
import BaseIcon from '@/components/base/BaseIcon.vue'
import BaseInput from '@/components/base/BaseInput.vue'
import RequiredMark from '@/components/base/RequiredMark.vue'
import { useMoney } from '@/composables/useMoney'
import { useSettingsStore } from '@/stores/settingsStore'
import type { CreateDebtPaymentRequest, Member } from '@/types'
import { quickAmounts } from '@/utils/debtPayment'
import { money, toWholeMoneyString } from '@/utils/money'
import { formatQuantityGrouped } from '@/utils/quantity'

/**
 * The body of "Record debt payment" (member page and member list): total owed, method, currency,
 * amount with quick amounts, note, and save with or without printing. The parent saves.
 * The default slot goes above the total (the list's member picker).
 */
const form = defineModel<CreateDebtPaymentRequest>({ required: true })
const props = defineProps<{
  member: Pick<Member, 'name' | 'code' | 'debtBalance'> | null
  /** USD → KHR; empty while unknown. */
  rate: string
  saving: boolean
  /** Already translated; empty for none. */
  error: string
}>()
const emit = defineEmits<{ submit: [print: boolean] }>()

const { t } = useI18n()
const settings = useSettingsStore()
const { format } = useMoney()

const formElement = ref<HTMLFormElement | null>(null)
const riel = (value: string) => `${formatQuantityGrouped(value, settings.intlLocale)} ៛`
const amounts = computed(() =>
  props.member ? quickAmounts(props.member.debtBalance, form.value.currency, props.rate) : [],
)
const amountLabel = (value: string) =>
  form.value.currency === 'USD' ? format(value) : riel(value)

/** A typed amount means nothing in the other currency. */
function setCurrency(currency: CreateDebtPaymentRequest['currency']) {
  form.value.currency = currency
  form.value.amount = ''
}

/** Which button was pressed: only that one shows the spinner. */
const printing = ref(true)
function submit(print: boolean) {
  printing.value = print
  emit('submit', print)
}
function saveWithoutPrinting() {
  if (formElement.value?.reportValidity()) submit(false)
}
</script>

<template>
  <form ref="formElement" class="space-y-4" @submit.prevent="submit(true)">
    <p class="text-sm text-slate-600">{{ t('debts.hint') }}</p>
    <slot />
    <div
      v-if="member"
      class="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-brand-50 p-4"
      data-testid="payment-total"
    >
      <div class="min-w-0 text-sm">
        <p class="text-slate-700">{{ t('debts.balance') }}:</p>
        <p class="break-words text-slate-500">{{ member.name }} · {{ member.code }}</p>
      </div>
      <div class="text-right tabular-nums">
        <p class="text-2xl font-bold text-brand-600">{{ format(member.debtBalance) }}</p>
        <p v-if="rate" class="text-sm text-slate-500">
          {{ riel(toWholeMoneyString(money(member.debtBalance).times(rate))) }}
        </p>
      </div>
    </div>
    <BaseChoiceTabs
      v-model="form.method"
      :label="t('debts.method')"
      :options="[
        { value: 'CASH', label: t('debts.methods.CASH'), icon: 'banknote' },
        { value: 'KHQR', label: t('debts.methods.KHQR'), icon: 'qr' },
      ]"
    />
    <BaseChoiceTabs
      :model-value="form.currency"
      :label="t('debts.currency')"
      :options="[
        { value: 'USD', label: 'USD', symbol: '$' },
        { value: 'KHR', label: 'KHR', symbol: '៛' },
      ]"
      @update:model-value="setCurrency"
    />
    <div>
      <label for="debt-payment-amount" class="block text-sm font-medium text-slate-700">
        {{ t('debts.amountToPay') }} <RequiredMark />
      </label>
      <div class="relative mt-1">
        <span
          class="pointer-events-none absolute inset-y-0 left-3 flex items-center text-lg text-slate-500"
          aria-hidden="true"
          >{{ form.currency === 'USD' ? '$' : '៛' }}</span
        >
        <input
          id="debt-payment-amount"
          v-model="form.amount"
          type="text"
          inputmode="decimal"
          pattern="[0-9]{1,12}([.][0-9]{1,2})?"
          maxlength="15"
          placeholder="0.00"
          required
          :disabled="saving"
          class="min-h-13 w-full rounded-lg border border-slate-300 bg-white pr-3 pl-8 text-xl font-semibold text-slate-900 shadow-xs outline-none placeholder:text-slate-400 focus:border-brand-500 focus:ring-2 focus:ring-brand-100 disabled:bg-slate-100"
        />
      </div>
      <div v-if="amounts.length" class="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <BaseButton
          v-for="value in amounts"
          :key="value"
          variant="secondary"
          class="!px-2 tabular-nums"
          :disabled="saving"
          data-testid="quick-amount"
          @click="form.amount = value"
        >
          {{ amountLabel(value) }}
        </BaseButton>
      </div>
    </div>
    <BaseInput v-model="form.note" :label="t('debts.note')" optional :maxlength="500" />
    <p v-if="error" role="alert" class="text-sm text-red-600">{{ error }}</p>
    <div class="grid gap-2 border-t border-slate-200 pt-4 sm:grid-cols-2">
      <BaseButton type="submit" :disabled="!member || saving" :loading="saving && printing">
        <BaseIcon v-if="!(saving && printing)" name="print" class="size-5" />
        {{ t('common.savePrint') }}
      </BaseButton>
      <BaseButton
        variant="outline"
        :disabled="!member || saving"
        :loading="saving && !printing"
        @click="saveWithoutPrinting"
      >
        {{ t('common.saveOnly') }}
      </BaseButton>
    </div>
  </form>
</template>
