<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import BaseButton from '@/components/base/BaseButton.vue'
import BaseIcon from '@/components/base/BaseIcon.vue'
import BaseModal from '@/components/base/BaseModal.vue'
import BaseSkeleton from '@/components/base/BaseSkeleton.vue'
import SkeletonGroup from '@/components/base/SkeletonGroup.vue'
import SaleStatusBadge from '@/components/dashboard/SaleStatusBadge.vue'
import ReceiptPrint from '@/components/receipt/ReceiptPrint.vue'
import { saleService } from '@/services/saleService'
import { useSettingsStore } from '@/stores/settingsStore'
import type { SaleDetail } from '@/types/sale'
import { formatDate } from '@/utils/formatDate'
import { formatMoney } from '@/utils/formatMoney'
import { printReceipt } from '@/utils/print'
import { formatQuantity } from '@/utils/quantity'
import { saleReceipt } from '@/utils/saleReceipt'
import { saleStatus } from '@/utils/saleStatus'

const id = defineModel<string | null>('id', { default: null })
const { t } = useI18n()
const settings = useSettingsStore()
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

const amount = (value: string, currency: 'USD' | 'KHR' = 'USD') =>
  formatMoney(value, { currency, locale: settings.intlLocale })

const receipt = computed(() => (id.value && data.value ? saleReceipt(data.value) : null))
const reprint = () => printReceipt(settings.receiptPaperSize)
</script>

<template>
  <BaseModal :open="!!id" :title="t('salesHistory.detail.title')" plain @update:open="id = null">
    <SkeletonGroup v-if="loading" class="mt-2 space-y-4">
      <BaseSkeleton class="h-28" />
      <BaseSkeleton v-for="n in 3" :key="n" class="h-14" />
      <BaseSkeleton class="ml-auto h-8 w-32" />
    </SkeletonGroup>
    <div v-else-if="error">
      <p role="alert">{{ t('reports.loadFailed') }}</p>
      <BaseButton variant="secondary" @click="load">{{ t('dashboard.retry') }}</BaseButton>
    </div>
    <div v-else-if="data" class="divide-y divide-dashed divide-slate-200 text-sm">
      <dl class="mt-2 grid grid-cols-2 gap-x-4 gap-y-3 rounded-lg bg-brand-50 p-4">
        <div>
          <dt class="text-slate-500">{{ t('salesHistory.detail.number') }}</dt>
          <dd class="font-semibold">{{ data.receiptNo }}</dd>
        </div>
        <div>
          <dt class="text-slate-500">{{ t('salesHistory.date') }}</dt>
          <dd class="font-semibold">
            {{ formatDate(data.createdAt, 'datetime', settings.intlLocale) }}
          </dd>
        </div>
        <div>
          <dt class="text-slate-500">{{ t('receipt.cashier') }}</dt>
          <dd class="font-semibold">{{ data.cashierName }}</dd>
        </div>
        <div>
          <dt class="text-slate-500">{{ t('salesHistory.detail.status') }}</dt>
          <dd><SaleStatusBadge :status="saleStatus(data)" /></dd>
        </div>
      </dl>

      <section class="mt-4 pt-1 pb-4">
        <h3 class="mb-2 font-semibold">{{ t('salesHistory.detail.items') }}</h3>
        <ul class="space-y-1">
          <li
            v-for="item in data.items"
            :key="item.id"
            class="flex justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2"
          >
            <span class="min-w-0">
              <span class="block font-semibold">
                {{ item.productName }}
                <span class="font-normal text-slate-500">• {{ item.productCode }}</span>
              </span>
              <span class="block text-xs tabular-nums">
                {{ amount(item.unitPrice) }} × {{ formatQuantity(item.quantity)
                }}<template v-if="item.unitName">{{ ` ${item.unitName}` }}</template>
              </span>
            </span>
            <span class="shrink-0 font-semibold text-brand-600 tabular-nums">
              {{ amount(item.lineTotal) }}
            </span>
          </li>
        </ul>
      </section>

      <div class="flex items-center justify-between gap-3 py-4">
        <span class="text-slate-500">{{ t('salesHistory.detail.totalPayment') }}</span>
        <span class="text-2xl font-bold text-brand-600 tabular-nums">{{ amount(data.total) }}</span>
      </div>

      <section class="pt-4">
        <h3 class="mb-1 font-semibold">{{ t('dashboard.paymentMethod') }}</h3>
        <ul class="space-y-1">
          <li
            v-for="payment in data.payments"
            :key="payment.id"
            class="flex justify-between gap-3"
            :class="payment.direction === 'CHANGE' && 'text-green-600'"
          >
            <span :class="payment.direction !== 'CHANGE' && 'text-slate-500'">
              {{
                payment.direction === 'CHANGE'
                  ? t('receipt.change')
                  : t(`dashboard.paymentMethods.${payment.method}`)
              }}
              · {{ payment.currency }}
            </span>
            <span class="tabular-nums">{{ amount(payment.amount, payment.currency) }}</span>
          </li>
          <li
            v-if="data.creditAmount !== '0.00'"
            class="flex justify-between gap-3 font-semibold text-amber-700"
          >
            <span>{{ t('dashboard.owed') }}</span>
            <span class="tabular-nums">{{ amount(data.creditAmount) }}</span>
          </li>
        </ul>
      </section>
    </div>
    <template #footer>
      <BaseButton variant="outline" class="flex-1" @click="id = null">
        {{ t('common.close') }}
      </BaseButton>
      <BaseButton class="flex-1" :disabled="!receipt" data-testid="sale-reprint" @click="reprint">
        <BaseIcon name="print" class="size-4" />
        {{ t('salesHistory.detail.reprint') }}
      </BaseButton>
    </template>
  </BaseModal>
  <ReceiptPrint v-if="receipt" :receipt="receipt" />
</template>
