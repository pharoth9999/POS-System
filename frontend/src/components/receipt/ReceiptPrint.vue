<script setup lang="ts">
import { storeToRefs } from 'pinia'
import { useI18n } from 'vue-i18n'

import { useMoney } from '@/composables/useMoney'
import { useSettingsStore } from '@/stores/settingsStore'
import type { Receipt } from '@/types'
import { formatDate } from '@/utils/formatDate'

/**
 * The printable receipt. Hidden on screen and the only thing visible when
 * printing (assets/print.css). Usage:
 *
 *   <ReceiptPrint :receipt="receipt" />
 *   printReceipt()   // from utils/print
 *
 * Every number is already computed by the backend: this only formats.
 */
defineProps<{ receipt: Receipt }>()

const { t } = useI18n()
const { format: money } = useMoney()
const { intlLocale } = storeToRefs(useSettingsStore())
</script>

<template>
  <Teleport to="body">
  <div class="print-area" aria-hidden="true">
    <header class="receipt-header">
      <p class="receipt-shop-name">{{ receipt.shopName }}</p>
      <p v-if="receipt.shopAddress" class="receipt-shop-address">{{ receipt.shopAddress }}</p>
      <p class="receipt-pos-label">POS</p>
      <h1 class="receipt-title">{{ t('receipt.title') }}</h1>
    </header>

    <dl class="receipt-details">
      <dt>{{ t('receipt.number') }}</dt>
      <dd>{{ receipt.number }}</dd>
      <dt>{{ t('receipt.date') }}</dt>
      <dd>{{ formatDate(receipt.issuedAt, 'datetime', intlLocale) }}</dd>
      <dt>{{ t('receipt.cashier') }}</dt>
      <dd>{{ receipt.cashierName }}</dd>
      <dt>{{ receipt.memberName ? t('receipt.member') : t('receipt.customer') }}</dt>
      <dd>{{ receipt.memberName || receipt.customerName || t('receipt.general') }}</dd>
    </dl>

    <table class="receipt-items">
      <thead>
        <tr>
          <th class="receipt-index">#</th>
          <th class="receipt-item-name">{{ t('receipt.item') }}</th>
          <th class="receipt-quantity">{{ t('receipt.qty') }}</th>
          <th class="receipt-amount">{{ t('receipt.amount') }}</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="(line, index) in receipt.lines" :key="index" class="receipt-line align-top">
          <td class="receipt-index">{{ index + 1 }}</td>
          <td class="receipt-item-name">
            {{ line.name }}<span class="receipt-unit-price"> @ {{ money(line.unitPrice) }}</span>
          </td>
          <td class="receipt-quantity tabular">{{ line.quantity }}</td>
          <td class="receipt-amount tabular">{{ money(line.lineTotal) }}</td>
        </tr>
      </tbody>
    </table>

    <dl class="receipt-totals tabular">
      <template v-if="receipt.discountPercent !== '0'">
        <dt>{{ t('receipt.subtotal') }}</dt>
        <dd>{{ money(receipt.subtotal) }}</dd>
        <dt>{{ t('receipt.discount', { percent: receipt.discountPercent }) }}</dt>
        <dd>−{{ money(receipt.discountAmount) }}</dd>
      </template>
      <dt class="receipt-grand-total">{{ t('receipt.total') }}</dt>
      <dd class="receipt-grand-total">{{ money(receipt.total) }}</dd>
      <dt>{{ t('receipt.totalKhr') }}</dt>
      <dd>{{ money(receipt.totalKhr, 'KHR') }}</dd>
    </dl>

    <dl v-if="receipt.payments.length || receipt.isCredit" class="receipt-payments tabular">
      <template v-for="(payment, index) in receipt.payments" :key="index">
        <dt>{{ payment.direction === 'CHANGE' ? t('receipt.change') : t('receipt.payment') }}</dt>
        <dd>{{ money(payment.amount, payment.currency) }}</dd>
      </template>
      <template v-if="receipt.isCredit">
        <dt>{{ t('receipt.credit') }}</dt>
        <dd>{{ money(receipt.creditAmount) }}</dd>
      </template>
    </dl>

    <footer class="receipt-footer">{{ t('receipt.thanks') }}</footer>
  </div>
  </Teleport>
</template>
