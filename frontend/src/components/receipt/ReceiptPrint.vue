<script setup lang="ts">
import { computed } from 'vue'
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
const props = defineProps<{ receipt: Receipt }>()

const { t, te } = useI18n()
const { format: money } = useMoney()
const { intlLocale } = storeToRefs(useSettingsStore())
const memberLevelLabel = computed(() => {
  if (!props.receipt.memberLevel) return ''
  if (props.receipt.memberLevel === 'noLevel') return t('members.noLevel')
  const key = `members.levels.${props.receipt.memberLevel}`
  return te(key) ? t(key) : props.receipt.memberLevel
})
const walkInCustomerLabel = computed(() => {
  const name = props.receipt.customerName?.trim()
  return !name || name === t('receipt.general') ? t('members.noLevel') : name
})

function receiptQuantity(value: string) {
  return new Intl.NumberFormat(intlLocale.value, {
    numberingSystem: 'latn',
    minimumFractionDigits: 1,
    maximumFractionDigits: 3,
  }).format(value as `${number}`)
}
</script>

<template>
  <Teleport to="body">
  <div class="print-area" aria-hidden="true">
    <header class="receipt-header">
      <p class="receipt-shop-name">ជា នី</p>
      <p class="receipt-shop-english">CHEA NY</p>
      <p class="receipt-shop-tagline">លក់ដុំ និងលក់រាយសម្ភារៈអគ្គិសនី</p>
      <div class="receipt-shop-contact">
        <p class="receipt-shop-address receipt-contact-a4">ផ្សារអូរឫស្សី · តូប ៥០–៥៣</p>
        <p class="receipt-shop-address receipt-contact-a4">085 93 93 00 · 097 693 9300 · 015 616 615</p>
        <p class="receipt-shop-address receipt-contact-thermal">អាសយដ្ឋាន · ផ្សារអូរឫស្សី · តូប ៥០–៥៣</p>
        <p class="receipt-shop-address receipt-contact-thermal">ទូរស័ព្ទ · 085 93 93 00 · 097 693 9300 · 015 616 615</p>
      </div>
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
      <dd>
        {{ receipt.memberName || walkInCustomerLabel }}
        <span v-if="receipt.memberName && memberLevelLabel">({{ memberLevelLabel }})</span>
      </dd>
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
            <span v-if="line.code" class="receipt-product-code">{{ line.code }}</span>
            <span class="receipt-product-name">{{ line.name }}</span>
          </td>
          <td class="receipt-quantity tabular">{{ receiptQuantity(line.quantity) }}</td>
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
