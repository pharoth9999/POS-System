<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'

import BaseButton from '@/components/base/BaseButton.vue'
import BaseIcon from '@/components/base/BaseIcon.vue'
import BaseTable from '@/components/base/BaseTable.vue'
import MemberLevelBadge from '@/components/members/MemberLevelBadge.vue'
import { useMoney } from '@/composables/useMoney'
import { toApiError } from '@/services/api'
import { memberService } from '@/services/memberService'
import { useSettingsStore } from '@/stores/settingsStore'
import type { MemberDebtPayment, MemberDetail, MemberSale, TableColumn } from '@/types'
import { formatDate } from '@/utils/formatDate'
import { money } from '@/utils/money'

const { t } = useI18n()
const route = useRoute()
const settings = useSettingsStore()
const { format } = useMoney()

const member = ref<MemberDetail | null>(null)
const loading = ref(false)
const errorKey = ref('')
let request = 0

const backRouteName = computed(() =>
  route.name === 'posMemberDetail' ? 'posMembers' : 'members',
)

const saleColumns = computed<TableColumn<MemberSale>[]>(() => [
  { key: 'receiptNo', label: t('members.receiptNo'), class: 'font-mono text-xs whitespace-nowrap' },
  { key: 'createdAt', label: t('members.paymentDate'), class: 'whitespace-nowrap' },
  { key: 'total', label: t('members.saleTotal'), align: 'right', class: 'whitespace-nowrap' },
  { key: 'paidAmount', label: t('members.paidAmount'), align: 'right', class: 'whitespace-nowrap' },
  { key: 'creditAmount', label: t('members.creditAmount'), align: 'right', class: 'whitespace-nowrap' },
  { key: 'status', label: t('members.saleStatus') },
])

const debtColumns = computed<TableColumn<MemberDebtPayment>[]>(() => [
  { key: 'createdAt', label: t('members.paymentDate'), class: 'whitespace-nowrap' },
  { key: 'method', label: t('members.paymentMethod') },
  { key: 'amount', label: t('members.paymentAmount'), align: 'right', class: 'whitespace-nowrap' },
  { key: 'amountUsd', label: t('members.paymentUsd'), align: 'right', class: 'whitespace-nowrap' },
  { key: 'note', label: t('members.paymentNote') },
])

async function load() {
  const id = String(route.params.id ?? '')
  if (!id) return
  const current = ++request
  loading.value = true
  errorKey.value = ''
  try {
    const detail = await memberService.get(id)
    if (current !== request) return
    member.value = detail
  } catch (error: unknown) {
    if (current !== request) return
    member.value = null
    const { status, isNetworkError } = toApiError(error)
    errorKey.value =
      status === 404
        ? 'members.notFound'
        : isNetworkError
          ? 'errors.network'
          : 'errors.unexpected'
  } finally {
    if (current === request) loading.value = false
  }
}

watch(() => route.params.id, () => void load())
onMounted(() => void load())
</script>

<template>
  <section class="space-y-4">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <RouterLink
        :to="{ name: backRouteName }"
        class="inline-flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900"
      >
        <BaseIcon name="chevron-left" class="size-4" />
        {{ t('members.backToList') }}
      </RouterLink>
    </div>

    <div v-if="errorKey" role="alert" class="flex flex-wrap items-center gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-red-700">
      <span>{{ t(errorKey) }}</span>
      <BaseButton variant="secondary" @click="load">{{ t('common.retry') }}</BaseButton>
    </div>

    <div v-else-if="loading && !member" class="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500">
      {{ t('common.loading') }}
    </div>

    <template v-else-if="member">
      <div class="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div class="flex flex-wrap items-start justify-between gap-4">
          <div class="space-y-1">
            <div class="flex flex-wrap items-center gap-2">
              <h1 class="text-2xl font-bold text-slate-900">{{ member.name }}</h1>
              <MemberLevelBadge :level="member.level" />
            </div>
            <p class="text-sm text-slate-500">
              <span class="font-mono">{{ member.code }}</span>
              <span> • </span>
              <span>{{ member.phone ?? '—' }}</span>
              <span> • </span>
              <span>{{ t('members.createdAt') }}: {{ formatDate(member.createdAt, 'date', settings.intlLocale) }}</span>
            </p>
          </div>
        </div>

        <dl class="mt-5 grid gap-4 sm:grid-cols-3">
          <div class="rounded-lg border border-slate-100 bg-slate-50 p-4">
            <dt class="text-xs font-medium text-slate-500">{{ t('members.visits') }}</dt>
            <dd class="mt-1 text-2xl font-bold tabular-nums text-slate-900">{{ member.visitCount }}</dd>
          </div>
          <div class="rounded-lg border border-slate-100 bg-slate-50 p-4">
            <dt class="text-xs font-medium text-slate-500">{{ t('members.totalSpend') }}</dt>
            <dd class="mt-1 text-2xl font-bold tabular-nums text-slate-900">{{ format(member.totalSpend) }}</dd>
          </div>
          <div class="rounded-lg border border-slate-100 bg-slate-50 p-4">
            <dt class="text-xs font-medium text-slate-500">{{ t('members.debtBalance') }}</dt>
            <dd
              class="mt-1 text-2xl font-bold tabular-nums"
              :class="money(member.debtBalance).gt(0) ? 'text-red-600' : 'text-slate-900'"
            >
              {{ format(member.debtBalance) }}
            </dd>
          </div>
        </dl>
      </div>

      <div class="grid gap-4 lg:grid-cols-2">
        <div class="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div class="border-b border-slate-100 px-4 py-3">
            <h2 class="font-semibold text-slate-900">{{ t('members.recentSales') }}</h2>
          </div>
          <BaseTable
            :columns="saleColumns"
            :rows="member.sales"
            row-key="id"
            flush
            :empty-text="t('members.noSales')"
          >
            <template #cell-createdAt="{ row }">
              {{ formatDate(row.createdAt, 'datetime', settings.intlLocale) }}
            </template>
            <template #cell-total="{ row }">{{ format(row.total) }}</template>
            <template #cell-paidAmount="{ row }">{{ format(row.paidAmount) }}</template>
            <template #cell-creditAmount="{ row }">{{ format(row.creditAmount) }}</template>
          </BaseTable>
        </div>

        <div class="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div class="border-b border-slate-100 px-4 py-3">
            <h2 class="font-semibold text-slate-900">{{ t('members.debtPayments') }}</h2>
          </div>
          <BaseTable
            :columns="debtColumns"
            :rows="member.debtPayments"
            row-key="id"
            flush
            :empty-text="t('members.noDebtPayments')"
          >
            <template #cell-createdAt="{ row }">
              {{ formatDate(row.createdAt, 'datetime', settings.intlLocale) }}
            </template>
            <template #cell-amount="{ row }">{{ format(row.amount, row.currency) }}</template>
            <template #cell-amountUsd="{ row }">{{ format(row.amountUsd) }}</template>
            <template #cell-note="{ row }">{{ row.note ?? '—' }}</template>
          </BaseTable>
        </div>
      </div>
    </template>
  </section>
</template>
