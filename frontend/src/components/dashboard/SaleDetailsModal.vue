<script setup lang="ts">
import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import BaseModal from '@/components/base/BaseModal.vue'
import BaseButton from '@/components/base/BaseButton.vue'
import BaseTable from '@/components/base/BaseTable.vue'
import { saleService } from '@/services/saleService'
import type { SaleDetail } from '@/types/sale'
import { formatMoney } from '@/utils/formatMoney'
import { formatQuantity } from '@/utils/quantity'
const id = defineModel<string | null>('id', { default: null })
const { t, locale } = useI18n()
const data = ref<SaleDetail | null>(null)
const loading = ref(false)
const error = ref(false)
let requestId = 0
async function load() {
  if (!id.value) return
  const current = ++requestId
  loading.value = true
  error.value = false
  data.value = null
  try {
    const result = await saleService.get(id.value)
    if (current === requestId) data.value = result
  } catch {
    if (current === requestId) error.value = true
  } finally {
    if (current === requestId) loading.value = false
  }
}
watch(id, load)
const amount = (value: string) =>
  formatMoney(value, { locale: locale.value === 'km' ? 'km-KH' : 'en-US' })
</script>
<template>
  <BaseModal
    :open="!!id"
    :title="data?.receiptNo ?? t('dashboard.receipt')"
    size="lg"
    @update:open="id = null"
  >
    <p v-if="loading" role="status">{{ t('common.loading') }}</p>
    <div v-else-if="error">
      <p role="alert">{{ t('reports.loadFailed') }}</p>
      <BaseButton variant="secondary" @click="load">{{ t('dashboard.retry') }}</BaseButton>
    </div>
    <template v-else-if="data">
      <BaseTable
        :rows="data.items"
        row-key="id"
        :columns="[
          { key: 'productName', label: t('reports.columns.nameEn') },
          { key: 'quantity', label: t('reports.columns.quantity'), align: 'right' },
          { key: 'unitPrice', label: t('dashboard.price'), align: 'right' },
          { key: 'lineTotal', label: t('dashboard.total'), align: 'right' },
        ]"
        flush
      >
        <template #cell-quantity="{ value }">{{ formatQuantity(String(value)) }}</template>
        <template #cell-unitPrice="{ value }">{{ amount(String(value)) }}</template>
        <template #cell-lineTotal="{ value }">{{ amount(String(value)) }}</template>
      </BaseTable>
      <div class="my-4 flex justify-between border-y border-slate-200 py-3 font-semibold">
        <span>{{ t('dashboard.total') }}</span
        ><span>{{ amount(data.total) }}</span>
      </div>
      <h3 class="font-semibold">{{ t('dashboard.paymentMethod') }}</h3>
      <ul class="my-2 space-y-2 text-sm">
        <li v-for="payment in data.payments" :key="payment.id" class="flex justify-between gap-3">
          <span
            >{{ t(`dashboard.paymentMethods.${payment.method}`) }} · {{ payment.currency }}
            <span v-if="payment.direction === 'CHANGE'">({{ t('dashboard.change') }})</span></span
          ><span>{{ formatMoney(payment.amount, { currency: payment.currency, locale }) }}</span>
        </li>
      </ul>
      <p class="flex justify-between font-semibold">
        <span>{{ t('dashboard.owed') }}</span
        ><span>{{ amount(data.creditAmount) }}</span>
      </p>
    </template>
  </BaseModal>
</template>
