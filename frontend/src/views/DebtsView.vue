<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import DebtPaymentReceiptPrint from '@/components/receipt/DebtPaymentReceiptPrint.vue'
import BaseButton from '@/components/base/BaseButton.vue'
import BaseIcon from '@/components/base/BaseIcon.vue'
import BaseInput from '@/components/base/BaseInput.vue'
import BaseModal from '@/components/base/BaseModal.vue'
import BasePagination from '@/components/base/BasePagination.vue'
import BaseSearchInput from '@/components/base/BaseSearchInput.vue'
import BaseTable from '@/components/base/BaseTable.vue'
import { useMoney } from '@/composables/useMoney'
import { toApiError } from '@/services/api'
import { debtService } from '@/services/debtService'
import { memberService } from '@/services/memberService'
import { useAuthStore } from '@/stores/authStore'
import { useSettingsStore } from '@/stores/settingsStore'
import type {
  CreateDebtPaymentRequest,
  DebtPaymentResult,
  DebtSummary,
  Member,
  TableColumn,
} from '@/types'
import { formatDate } from '@/utils/formatDate'
import { printReceipt } from '@/utils/print'

const { t, te } = useI18n()
const { format } = useMoney()
const auth = useAuthStore()
const settings = useSettingsStore()
const items = ref<Member[]>([])
const summary = ref<DebtSummary | null>(null)
const total = ref(0)
const page = ref(1)
const limit = ref(10)
const search = ref('')
const loading = ref(false)
const error = ref('')
const payOpen = ref(false)
const paying = ref(false)
const selected = ref<Member | null>(null)
const paymentError = ref('')
const paymentErrorStatus = ref<number | null>(null)
const result = ref<DebtPaymentResult | null>(null)
const form = ref<CreateDebtPaymentRequest>({
  method: 'CASH',
  currency: 'USD',
  amount: '',
  note: '',
})

type DebtTableRow = Member & { paymentAction: string }

const tableRows = computed<DebtTableRow[]>(() =>
  items.value.map((member) => ({ ...member, paymentAction: 'pay' })),
)

const columns = computed<TableColumn<DebtTableRow>[]>(() => [
  { key: 'name', label: t('debts.member') },
  { key: 'code', label: t('members.code') },
  { key: 'phone', label: t('members.phone') },
  { key: 'totalSpend', label: t('debts.lifetimeSpend'), align: 'right' },
  { key: 'debtBalance', label: t('debts.balance'), align: 'right' },
  { key: 'level', label: t('members.level') },
  { key: 'paymentAction', label: t('members.actions'), align: 'right' },
])

const metrics = computed(() => [
  {
    key: 'outstandingTotal',
    label: t('debts.outstandingTotal'),
    value: format(summary.value?.outstandingUsd ?? '0.00'),
    icon: 'debt' as const,
    accent: 'text-red-600 bg-red-50',
  },
  {
    key: 'memberCount',
    label: t('debts.membersOwing'),
    value: new Intl.NumberFormat(settings.intlLocale, { numberingSystem: 'latn' }).format(
      summary.value?.memberCount ?? 0,
    ),
    icon: 'member' as const,
    accent: 'text-blue-600 bg-blue-50',
  },
  {
    key: 'paidTotal',
    label: t('debts.paidTotal'),
    value: format(summary.value?.paidUsd ?? '0.00'),
    icon: 'banknote' as const,
    accent: 'text-emerald-600 bg-emerald-50',
  },
  {
    key: 'paymentCount',
    label: t('debts.paymentCount'),
    value: new Intl.NumberFormat(settings.intlLocale, { numberingSystem: 'latn' }).format(
      summary.value?.paymentCount ?? 0,
    ),
    icon: 'history' as const,
    accent: 'text-amber-600 bg-amber-50',
  },
])

async function load() {
  loading.value = true
  error.value = ''
  try {
    const [data, totals] = await Promise.all([
      debtService.list({
        page: page.value,
        limit: limit.value,
        search: search.value.trim() || undefined,
      }),
      debtService.summary(),
    ])
    items.value = data.items
    total.value = data.meta.total
    summary.value = totals
  } catch (cause) {
    const apiError = toApiError(cause)
    error.value = apiError.isNetworkError ? 'errors.network' : 'errors.unexpected'
  } finally {
    loading.value = false
  }
}

watch([page, limit, search], () => void load())
onMounted(() => void load())

function openPayment(member: Member) {
  selected.value = member
  form.value = { method: 'CASH', currency: 'USD', amount: '', note: '' }
  paymentError.value = ''
  paymentErrorStatus.value = null
  result.value = null
  payOpen.value = true
}

async function submitPayment() {
  if (!selected.value || paying.value) return
  paying.value = true
  paymentError.value = ''
  paymentErrorStatus.value = null
  try {
    result.value = await debtService.pay(selected.value.id, {
      ...form.value,
      amount: String(form.value.amount).trim(),
      note: form.value.note?.trim() || undefined,
    })
    payOpen.value = false
    page.value = 1
    await load()
    try {
      await printReceipt('80mm')
    } catch {
      // The payment is already saved; the receipt remains available to print again.
    }
  } catch (cause) {
    const apiError = toApiError(cause)
    paymentError.value =
      apiError.status === 409
        ? 'debts.paymentConflict'
        : apiError.status === 400
          ? 'debts.paymentInvalid'
          : apiError.status === 404
            ? 'debts.endpointUnavailable'
            : (apiError.status ?? 0) >= 500
              ? 'debts.serverError'
              : apiError.status === 401 || apiError.status === 403
                ? 'debts.permissionDenied'
                : apiError.isNetworkError
                  ? 'errors.network'
                  : apiError.status !== null
                    ? 'debts.requestFailed'
                    : 'debts.unknownRequestError'
    paymentErrorStatus.value = apiError.status
    if (selected.value) {
      try {
        selected.value = await memberService.get(selected.value.id)
      } catch {
        // Preserve the last known member details if refresh also fails.
      }
    }
    await load()
  } finally {
    paying.value = false
  }
}

async function reprint() {
  if (result.value) await printReceipt('80mm')
}
</script>

<template>
  <section class="space-y-5">
    <header class="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 class="text-2xl font-bold tracking-tight text-slate-900">{{ t('debts.title') }}</h1>
        <p class="mt-1 text-sm text-slate-500">{{ t('debts.subtitle') }}</p>
      </div>
      <BaseButton v-if="result" variant="secondary" @click="reprint">{{
        t('debts.reprint')
      }}</BaseButton>
    </header>

    <div class="grid gap-3 sm:grid-cols-2 2xl:grid-cols-4">
      <article
        v-for="metric in metrics"
        :key="metric.key"
        class="flex min-h-24 items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
      >
        <div class="min-w-0">
          <p class="text-sm text-slate-500">{{ metric.label }}</p>
          <p class="mt-1 truncate text-xl font-bold tabular-nums text-slate-900">
            {{ metric.value }}
          </p>
        </div>
        <span class="grid size-11 shrink-0 place-items-center rounded-xl" :class="metric.accent">
          <BaseIcon :name="metric.icon" class="size-5" />
        </span>
      </article>
    </div>

    <div class="rounded-xl border border-slate-200 bg-white shadow-sm">
      <div class="flex flex-wrap items-center gap-3 border-b border-slate-100 p-4">
        <p class="text-sm text-slate-500">{{ t('debts.count', { count: total }) }}</p>
        <div class="flex-1" />
        <BaseSearchInput
          v-model="search"
          :label="t('debts.search')"
          :placeholder="t('debts.search')"
          class="w-full sm:w-80"
        />
      </div>
      <p v-if="error" role="alert" class="p-5 text-sm text-red-700">{{ t(error) }}</p>
      <BaseTable
        v-else
        :columns="columns"
        :rows="tableRows"
        row-key="id"
        :loading="loading"
        :empty-text="t('debts.empty')"
      >
        <template #cell-name="{ row }">
          <div class="flex min-w-44 items-center gap-3">
            <span
              class="grid size-9 shrink-0 place-items-center rounded-full bg-amber-50 text-xs font-bold text-amber-700"
            >
              {{ row.name.slice(0, 1) }}
            </span>
            <RouterLink
              :to="{
                name: auth.isAdmin ? 'memberDetail' : 'posMemberDetail',
                params: { id: row.id },
              }"
              class="truncate font-semibold text-slate-900 hover:text-brand-700"
              >{{ row.name }}</RouterLink
            >
          </div>
        </template>
        <template #cell-phone="{ row }">{{ row.phone || '—' }}</template>
        <template #cell-totalSpend="{ row }">
          <span class="tabular-nums text-slate-600">{{ format(row.totalSpend) }}</span>
        </template>
        <template #cell-debtBalance="{ row }"
          ><span
            class="inline-flex rounded-full bg-red-50 px-3 py-1 text-xs font-semibold tabular-nums text-red-700"
            >{{ format(row.debtBalance) }}</span
          ></template
        >
        <template #cell-level="{ row }">
          {{
            row.level
              ? te(`members.levels.${row.level.name}`)
                ? t(`members.levels.${row.level.name}`)
                : row.level.name
              : t('members.noLevel')
          }}
        </template>
        <template #cell-paymentAction="{ row }">
          <BaseButton size="sm" @click="openPayment(row)">{{ t('debts.pay') }}</BaseButton>
        </template>
      </BaseTable>
      <BasePagination
        :page="page"
        :total-pages="Math.max(1, Math.ceil(total / limit))"
        :total="total"
        :limit="limit"
        :limit-options="[10, 20, 50]"
        @update:page="page = $event"
        @update:limit="limit = $event"
      />
    </div>

    <BaseModal v-model:open="payOpen" :title="t('debts.payTitle')">
      <form class="space-y-4" @submit.prevent="submitPayment">
        <div v-if="selected" class="rounded-lg bg-slate-50 p-3 text-sm">
          <p class="font-semibold text-slate-900">{{ selected.name }} · {{ selected.code }}</p>
          <p class="mt-1 text-slate-600">
            {{ t('debts.balance') }}: <strong>{{ format(selected.debtBalance) }}</strong>
          </p>
        </div>
        <label class="block text-sm font-medium text-slate-700"
          >{{ t('debts.method') }}
          <select
            v-model="form.method"
            class="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3"
          >
            <option value="CASH">{{ t('debts.methods.CASH') }}</option>
            <option value="KHQR">{{ t('debts.methods.KHQR') }}</option>
            <option value="BANK">{{ t('debts.methods.BANK') }}</option>
          </select>
        </label>
        <label class="block text-sm font-medium text-slate-700"
          >{{ t('debts.currency') }}
          <select
            v-model="form.currency"
            class="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3"
          >
            <option value="USD">USD</option>
            <option value="KHR">KHR</option>
          </select>
        </label>
        <BaseInput
          v-model="form.amount"
          :label="t('debts.amount')"
          type="text"
          inputmode="decimal"
          pattern="[0-9]{1,12}([.][0-9]{1,2})?"
          maxlength="15"
          required
        />
        <BaseInput v-model="form.note" :label="t('debts.note')" :maxlength="500" />
        <p v-if="paymentError" role="alert" class="text-sm text-red-600">
          {{ t(paymentError, { status: paymentErrorStatus ?? '' }) }}
        </p>
        <div class="flex justify-end gap-2 border-t border-slate-200 pt-4">
          <BaseButton variant="secondary" :disabled="paying" @click="payOpen = false">{{
            t('common.cancel')
          }}</BaseButton>
          <BaseButton type="submit" :loading="paying">{{ t('debts.confirmPayment') }}</BaseButton>
        </div>
      </form>
    </BaseModal>
    <DebtPaymentReceiptPrint v-if="result" :result="result" :cashier="auth.user?.full_name ?? ''" />
  </section>
</template>
