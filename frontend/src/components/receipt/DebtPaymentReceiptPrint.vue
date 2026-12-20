<script setup lang="ts">
import { useI18n } from 'vue-i18n'

import { useMoney } from '@/composables/useMoney'
import { useSettingsStore } from '@/stores/settingsStore'
import type { DebtPaymentResult } from '@/types'
import { formatDate } from '@/utils/formatDate'
import { storeToRefs } from 'pinia'

defineProps<{ result: DebtPaymentResult; cashier: string }>()
const { t } = useI18n()
const { format } = useMoney()
const { intlLocale } = storeToRefs(useSettingsStore())
</script>

<template>
  <Teleport to="body">
    <div class="print-area" aria-hidden="true">
      <header class="receipt-header">
        <p class="receipt-shop-name">{{ t('app.name') }}</p>
        <h1 class="receipt-title">{{ t('debts.receiptTitle') }}</h1>
      </header>
      <dl class="receipt-details">
        <dt>{{ t('debts.receiptNo') }}</dt>
        <dd>{{ result.payment.id }}</dd>
        <dt>{{ t('debts.date') }}</dt>
        <dd>{{ formatDate(result.payment.createdAt, 'datetime', intlLocale) }}</dd>
        <dt>{{ t('debts.cashier') }}</dt>
        <dd>{{ cashier }}</dd>
        <dt>{{ t('debts.member') }}</dt>
        <dd>{{ result.member.name }} ({{ result.member.code }})</dd>
        <dt>{{ t('debts.method') }}</dt>
        <dd>{{ t(`debts.methods.${result.payment.method}`) }}</dd>
      </dl>
      <dl class="receipt-totals tabular">
        <dt>{{ t('debts.paid') }}</dt>
        <dd>{{ format(result.payment.amount, result.payment.currency) }}</dd>
        <dt>{{ t('debts.appliedUsd') }}</dt>
        <dd>{{ format(result.payment.amountUsd) }}</dd>
        <dt>{{ t('debts.balanceBefore') }}</dt>
        <dd>{{ format(result.balanceBefore) }}</dd>
        <dt class="receipt-grand-total">{{ t('debts.balanceAfter') }}</dt>
        <dd class="receipt-grand-total">{{ format(result.member.debtBalance) }}</dd>
      </dl>
      <p v-if="result.payment.note" class="receipt-footer">{{ result.payment.note }}</p>
    </div>
  </Teleport>
</template>
