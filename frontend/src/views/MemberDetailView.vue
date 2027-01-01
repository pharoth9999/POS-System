<script setup lang="ts">
import { computed, onMounted, ref, watch, useTemplateRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'

import BaseButton from '@/components/base/BaseButton.vue'
import BaseIcon from '@/components/base/BaseIcon.vue'
import BaseInput from '@/components/base/BaseInput.vue'
import BaseModal from '@/components/base/BaseModal.vue'
import BasePagination from '@/components/base/BasePagination.vue'
import BaseSearchInput from '@/components/base/BaseSearchInput.vue'
import BaseSelect from '@/components/base/BaseSelect.vue'
import BaseTable from '@/components/base/BaseTable.vue'
import MetricCard from '@/components/base/MetricCard.vue'
import MemberLevelBadge from '@/components/members/MemberLevelBadge.vue'
import DebtPaymentForm from '@/components/debts/DebtPaymentForm.vue'
import DebtPaymentReceiptPrint from '@/components/receipt/DebtPaymentReceiptPrint.vue'
import { useExchangeRate } from '@/composables/useExchangeRate'
import { useMoney } from '@/composables/useMoney'
import { useToast } from '@/composables/useToast'
import { toApiError } from '@/services/api'
import { debtService } from '@/services/debtService'
import { exchangeRateService } from '@/services/exchangeRateService'
import { memberService } from '@/services/memberService'
import { useAuthStore } from '@/stores/authStore'
import { useSettingsStore } from '@/stores/settingsStore'
import type { CreateDebtPaymentRequest, DebtPaymentResult, MemberDebtPayment, MemberDetail, MemberLevel, MemberSale, TableColumn } from '@/types'
import { formatDate } from '@/utils/formatDate'
import { nextLevel, unpaidReceiptCount } from '@/utils/memberSummary'
import { money, toWholeMoneyString } from '@/utils/money'
import { printReceipt } from '@/utils/print'
import { formatQuantityGrouped } from '@/utils/quantity'

type HistoryTab = 'sales' | 'debts'
type SaleStatusKind = 'PAID' | 'CREDIT' | 'VOIDED'

const { t, te } = useI18n()
const route = useRoute()
const auth = useAuthStore()
const settings = useSettingsStore()
const toast = useToast()
const { format } = useMoney()

const member = ref<MemberDetail | null>(null)
const loading = ref(false)
const errorKey = ref('')
let request = 0

const activeTab = ref<HistoryTab>('sales')
const historySearch = ref('')
const saleStatusFilter = ref<'' | SaleStatusKind>('')
const historyPage = ref(1)
const PAGE_SIZES = [5, 10, 20] as const
const historyLimit = ref<number>(PAGE_SIZES[0])

const editOpen = ref(false)
const saving = ref(false)
const editForm = ref({ name: '', phone: '' })
const editError = ref('')
const paymentOpen = ref(false)
const paymentSaving = ref(false)
const paymentError = ref('')
const paymentErrorStatus = ref<number | null>(null)
const paymentResult = ref<DebtPaymentResult | null>(null)
const paymentExchangeRate = ref('')
const paymentForm = ref<CreateDebtPaymentRequest>({
  method: 'CASH',
  currency: 'USD',
  amount: '',
  note: '',
})

const backRouteName = computed(() =>
  route.name === 'posMemberDetail' ? 'posMembers' : 'members',
)

const { rate, load: loadRate } = useExchangeRate()
const levels = ref<MemberLevel[]>([])

function levelName(level: MemberLevel): string {
  const key = `members.levels.${level.name}`
  return te(key) ? t(key) : level.name
}

/** Under Total spend: what is left to the next level. Empty at the highest one, or until the levels load. */
const levelHint = computed(() => {
  if (!member.value || !levels.value.length) return ''
  const next = nextLevel(levels.value, member.value.totalSpend)
  return next
    ? t('members.toNextLevel', { amount: format(next.remaining), level: levelName(next.level) })
    : ''
})

/** Under Visits: the newest sale that wasn't voided (sales come newest first). */
const lastPurchase = computed(() => {
  const sale = member.value?.sales.find(({ status }) => status !== 'VOIDED')
  return sale
    ? t('members.lastPurchase', { date: formatDate(sale.createdAt, 'date', settings.intlLocale) })
    : t('members.noSales')
})

const hasDebt = computed(() => !!member.value && money(member.value.debtBalance).gt(0))
/** Under Debt balance: the debt in riel, and how many receipts it comes from. */
const debtHint = computed(() => {
  if (!member.value) return ''
  if (!hasDebt.value) return t('members.noDebt')
  const { debtBalance, sales } = member.value
  const count = unpaidReceiptCount(sales, debtBalance)
  return [
    rate.value ? `${formatQuantityGrouped(toWholeMoneyString(money(debtBalance).times(rate.value)), settings.intlLocale)} ៛` : '',
    count ? t('members.fromReceipts', { count }, count) : '',
  ]
    .filter(Boolean)
    .join(' ')
})

function saleStatusOf(sale: MemberSale): SaleStatusKind {
  if (sale.status === 'VOIDED') return 'VOIDED'
  if (money(sale.creditAmount).gt(0)) return 'CREDIT'
  return 'PAID'
}

const SALE_STATUS_STYLES: Record<SaleStatusKind, string> = {
  PAID: 'bg-emerald-50 text-emerald-700',
  CREDIT: 'bg-amber-50 text-amber-700',
  VOIDED: 'bg-slate-100 text-slate-600',
}

const saleColumns = computed<TableColumn<MemberSale>[]>(() => [
  { key: 'receiptNo', label: t('members.receiptNo'), class: 'whitespace-nowrap' },
  { key: 'createdAt', label: t('members.paymentDate'), class: 'whitespace-nowrap' },
  { key: 'total', label: t('members.saleTotal'), align: 'right', class: 'whitespace-nowrap' },
  { key: 'paidAmount', label: t('members.paidAmount'), align: 'right', class: 'whitespace-nowrap' },
  { key: 'creditAmount', label: t('members.creditAmount'), align: 'right', class: 'whitespace-nowrap' },
  { key: 'status', label: t('members.saleStatus'), align: 'center', headerAlign: 'center', class: 'whitespace-nowrap' },
])

const debtColumns = computed<TableColumn<MemberDebtPayment>[]>(() => [
  { key: 'createdAt', label: t('members.paymentDate'), class: 'whitespace-nowrap' },
  { key: 'method', label: t('members.paymentMethod'), class: 'whitespace-nowrap' },
  { key: 'amount', label: t('members.paymentAmount'), align: 'right', class: 'whitespace-nowrap' },
  { key: 'amountUsd', label: t('members.paymentUsd'), align: 'right', class: 'whitespace-nowrap' },
  { key: 'note', label: t('members.paymentNote') },
])

const filteredSales = computed(() => {
  const sales = member.value?.sales ?? []
  const term = historySearch.value.trim().toLowerCase()
  return sales.filter((sale) => {
    if (saleStatusFilter.value && saleStatusOf(sale) !== saleStatusFilter.value) return false
    if (term && !sale.receiptNo.toLowerCase().includes(term)) return false
    return true
  })
})

const filteredDebtPayments = computed(() => {
  const payments = member.value?.debtPayments ?? []
  const term = historySearch.value.trim().toLowerCase()
  if (!term) return payments
  return payments.filter(
    (payment) =>
      payment.method.toLowerCase().includes(term)
      || (payment.note?.toLowerCase().includes(term) ?? false),
  )
})

const activeTotal = computed(() =>
  activeTab.value === 'sales' ? filteredSales.value.length : filteredDebtPayments.value.length,
)
const activeTotalPages = computed(() => Math.max(1, Math.ceil(activeTotal.value / historyLimit.value)))

const pagedSales = computed(() => {
  const start = (historyPage.value - 1) * historyLimit.value
  return filteredSales.value.slice(start, start + historyLimit.value)
})

const pagedDebtPayments = computed(() => {
  const start = (historyPage.value - 1) * historyLimit.value
  return filteredDebtPayments.value.slice(start, start + historyLimit.value)
})

const tabs = computed(() => [
  { key: 'sales' as const, label: t('members.salesTab'), count: member.value?.sales.length ?? 0 },
  {
    key: 'debts' as const,
    label: t('members.debtsTab'),
    count: member.value?.debtPayments.length ?? 0,
  },
])

watch([activeTab, historySearch, saleStatusFilter], () => {
  historyPage.value = 1
})

function setTab(tab: HistoryTab) {
  if (activeTab.value === tab) return
  activeTab.value = tab
  historySearch.value = ''
  saleStatusFilter.value = ''
  historyPage.value = 1
}

function setLimit(next: number) {
  historyLimit.value = next
  historyPage.value = 1
}

function openDebtPayment() {
  if (!member.value || !money(member.value.debtBalance).gt(0)) return
  paymentForm.value = { method: 'CASH', currency: 'USD', amount: '', note: '' }
  paymentError.value = ''
  paymentErrorStatus.value = null
  paymentOpen.value = true
  paymentExchangeRate.value = ''
  void loadPaymentExchangeRate()
}

async function loadPaymentExchangeRate() {
  try {
    paymentExchangeRate.value = (await exchangeRateService.current()).rate
  } catch {
    paymentExchangeRate.value = ''
  }
}


async function submitDebtPayment(print: boolean) {
  if (!member.value || paymentSaving.value) return
  paymentSaving.value = true
  paymentError.value = ''
  paymentErrorStatus.value = null
  try {
    paymentResult.value = await debtService.pay(member.value.id, {
      ...paymentForm.value,
      amount: String(paymentForm.value.amount).trim(),
      note: paymentForm.value.note?.trim() || undefined,
    })
    paymentOpen.value = false
    activeTab.value = 'debts'
    historySearch.value = ''
    historyPage.value = 1
    toast.success(t('members.debtPaymentRecorded'))
    await load()
    if (!print) return
    try {
      await printReceipt('80mm')
    } catch {
      // Payment is saved; the receipt can be printed again from the member page.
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
    await load()
  } finally {
    paymentSaving.value = false
  }
}

function openEdit() {
  if (!member.value) return
  editError.value = ''
  editForm.value = { name: member.value.name, phone: member.value.phone ?? '' }
  editOpen.value = true
}

function closeEdit(open = false) {
  if (!open && !saving.value) editOpen.value = false
}

async function saveEdit() {
  if (!member.value || saving.value) return
  const name = editForm.value.name.trim()
  const phone = editForm.value.phone.trim()
  if (!name) {
    editError.value = 'validation.required'
    return
  }
  saving.value = true
  editError.value = ''
  try {
    await memberService.update(member.value.id, { name, ...(phone ? { phone } : {}) })
    editOpen.value = false
    toast.success(t('members.updated'))
    await load()
  } catch (error: unknown) {
    const { status, isNetworkError } = toApiError(error)
    if (status === 409) editError.value = 'members.duplicatePhone'
    else if (status === 403) editError.value = 'members.forbidden'
    else if (status === 400) editError.value = 'members.invalid'
    else editError.value = isNetworkError ? 'errors.network' : 'errors.unexpected'
  } finally {
    saving.value = false
  }
}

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

watch(() => route.params.id, () => {
  paymentOpen.value = false
  paymentResult.value = null
  void load()
})
async function loadLevels() {
  try {
    levels.value = await memberService.listLevels()
  } catch {
    // Only the hint under Total spend needs them.
  }
}

onMounted(() => {
  void load()
  void loadLevels()
  void loadRate()
})
// The phone's row of figure cards: which one is on screen, and moving to another.
const METRIC_COUNT = 3
const metricRow = useTemplateRef<HTMLElement>('metricRow')
const metricIndex = ref(0)
/** From one card's left edge to the next. */
const metricStep = (row: HTMLElement) => {
  const [first, second] = row.children as unknown as HTMLElement[]
  return second!.offsetLeft - first!.offsetLeft
}
function onMetricScroll() {
  const row = metricRow.value
  if (row) metricIndex.value = Math.round(row.scrollLeft / (metricStep(row) || 1))
}
function showMetric(index: number) {
  const row = metricRow.value
  if (!row) return
  metricIndex.value = index
  row.scrollTo?.({ left: index * metricStep(row), behavior: 'smooth' })
}
</script>

<template>
  <!-- As on the transfer page: the back link, then one white card at least as tall as the screen. -->
  <section
    class="flex min-h-[calc(100dvh-var(--app-header-h,4.25rem)-var(--page-pad,2rem))] flex-col gap-4"
  >
    <div>
      <RouterLink
        :to="{ name: backRouteName }"
        class="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-slate-600"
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

    <div
      v-else-if="member"
      class="min-w-0 flex-1 space-y-5 rounded-xl bg-white p-4 shadow-xs sm:p-5"
    >
      <!-- Who: name, level and contact details. -->
      <div
        class="relative flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5"
        data-testid="member-profile"
      >
        <div class="flex min-w-0 items-center gap-4">
          <span
            class="grid size-16 shrink-0 place-items-center rounded-full bg-brand-100 text-brand-600"
            aria-hidden="true"
          >
            <BaseIcon name="member" class="size-7" />
          </span>
          <div class="min-w-0 max-sm:pr-8">
            <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
              <h1 class="text-2xl font-bold tracking-tight break-words text-slate-900">
                {{ member.name }}
              </h1>
              <MemberLevelBadge :level="member.level" />
            </div>
            <ul class="mt-1 flex flex-wrap gap-x-6 gap-y-1 text-sm text-slate-600">
              <li v-if="member.phone" class="flex items-center gap-2">
                <BaseIcon name="phone" class="size-4 text-slate-500" />
                <span class="sr-only">{{ t('members.phone') }}</span> {{ member.phone }}
              </li>
              <li class="flex items-center gap-2">
                <BaseIcon name="debt" class="size-4 text-slate-500" />
                <span class="sr-only">{{ t('members.code') }}</span> {{ member.code }}
              </li>
              <li class="flex items-center gap-2">
                <BaseIcon name="calendar" class="size-4 text-slate-500" />
                {{
                  t('members.joinedOn', {
                    date: formatDate(member.createdAt, 'date', settings.intlLocale),
                  })
                }}
              </li>
            </ul>
          </div>
        </div>
        <!-- A phone shows only a brand pencil, no background, in the card's top right corner. -->
        <BaseButton
          v-if="auth.isAdmin"
          variant="secondary"
          class="ml-auto max-sm:absolute max-sm:top-2 max-sm:right-2 max-sm:!px-3 max-sm:!text-brand-600 max-sm:!ring-0"
          @click="openEdit"
        >
          <BaseIcon name="pencil" class="size-5 sm:hidden" />
          <span class="sr-only sm:not-sr-only">{{ t('catalog.edit') }}</span>
        </BaseButton>
      </div>

      <!-- A phone shows one card at a time, between ‹ and ›; it can be swiped too. -->
      <div class="-mx-2 flex items-center gap-1 sm:mx-0 sm:block">
        <button
          type="button"
          class="grid h-11 w-8 shrink-0 place-items-center rounded-lg text-brand-600 hover:bg-brand-50 disabled:text-slate-300 sm:hidden"
          :aria-label="t('common.previous')"
          :disabled="metricIndex === 0"
          @click="showMetric(metricIndex - 1)"
        >
          <BaseIcon name="chevron-left" class="size-6" />
        </button>
        <div
          ref="metricRow"
          class="flex min-w-0 flex-1 snap-x snap-mandatory gap-3 overflow-x-auto [scrollbar-width:none] sm:grid sm:grid-cols-2 sm:gap-5 sm:overflow-visible lg:grid-cols-[1fr_1fr_1.6fr]"
          data-testid="member-metrics"
          @scroll.passive="onMetricScroll"
        >
        <MetricCard
          icon="dashboard"
          tone="green"
          :label="t('members.totalSpend')"
          :value="format(member.totalSpend)"
          :note="levelHint"
          class="w-full shrink-0 snap-center sm:w-auto"
          data-testid="member-spend"
        />
        <MetricCard
          icon="cart"
          tone="blue"
          :label="t('members.visits')"
          :value="String(member.visitCount)"
          :note="lastPurchase"
          class="w-full shrink-0 snap-center sm:w-auto"
          data-testid="member-visits"
        />
        <MetricCard
          icon="debt"
          tone="red"
          class="w-full shrink-0 snap-center sm:col-span-2 sm:w-auto lg:col-span-1"
          :label="t('members.debtBalance')"
          :value="format(member.debtBalance)"
          :note="debtHint"
          data-testid="member-debt"
        >
          <template v-if="hasDebt" #action>
            <!-- A phone shows only the money icon; the words still name the button. -->
            <BaseButton variant="danger" class="max-sm:!px-3" @click="openDebtPayment">
              <BaseIcon name="banknote" class="size-6 sm:hidden" />
              <span class="sr-only sm:not-sr-only">{{ t('debts.pay') }}</span>
            </BaseButton>
          </template>
        </MetricCard>
        </div>
        <button
          type="button"
          class="grid h-11 w-8 shrink-0 place-items-center rounded-lg text-brand-600 hover:bg-brand-50 disabled:text-slate-300 sm:hidden"
          :aria-label="t('common.next')"
          :disabled="metricIndex === METRIC_COUNT - 1"
          @click="showMetric(metricIndex + 1)"
        >
          <BaseIcon name="chevron-right" class="size-6" />
        </button>
      </div>

      <div class="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <!-- The tabs, as the All / Short filter of a transfer, then search and status filter. -->
        <div class="flex flex-wrap items-center justify-end gap-3 p-4">
          <div class="flex w-full justify-center gap-2 sm:mr-auto sm:w-auto" role="tablist" :aria-label="t('members.historyTabsLabel')">
            <BaseButton
              v-for="tab in tabs"
              :key="tab.key"
              size="sm"
              role="tab"
              :variant="activeTab === tab.key ? 'primary' : 'secondary'"
              :aria-selected="activeTab === tab.key"
              @click="setTab(tab.key)"
            >
              {{ tab.label }} <span class="tabular-nums">{{ tab.count }}</span>
            </BaseButton>
          </div>
          <div class="hidden flex-1 sm:block" />
          <BaseSearchInput
            v-model="historySearch"
            :label="activeTab === 'sales' ? t('members.searchSalesPlaceholder') : t('members.searchDebtsPlaceholder')"
            :placeholder="activeTab === 'sales' ? t('members.searchSalesPlaceholder') : t('members.searchDebtsPlaceholder')"
            class="w-full sm:w-72"
          />
          <BaseSelect
            v-if="activeTab === 'sales'"
            v-model="saleStatusFilter"
            :label="t('members.saleStatus')"
            class="sm:!w-48"
          >
            <option value="">{{ t('transfers.list.allStatuses') }}</option>
            <option value="PAID">{{ t('members.saleStatuses.PAID') }}</option>
            <option value="CREDIT">{{ t('members.saleStatuses.CREDIT') }}</option>
            <option value="VOIDED">{{ t('members.saleStatuses.VOIDED') }}</option>
          </BaseSelect>
        </div>

        <BaseTable
          v-if="activeTab === 'sales'"
          :columns="saleColumns"
          :rows="pagedSales"
          row-key="id"
          class="mx-4 mb-4"
          :empty-text="historySearch || saleStatusFilter ? t('members.emptyHistoryFiltered') : t('members.noSales')"
        >
          <template #cell-receiptNo="{ row }">
            <span class="font-semibold text-slate-900">{{ row.receiptNo }}</span>
          </template>
          <template #cell-createdAt="{ row }">
            <p class="text-slate-700">{{ formatDate(row.createdAt, 'date', settings.intlLocale) }}</p>
            <p class="text-xs text-slate-500">
              {{ formatDate(row.createdAt, 'time', settings.intlLocale) }}
            </p>
          </template>
          <template #cell-total="{ row }">
            <span class="font-semibold tabular-nums text-slate-900">{{ format(row.total) }}</span>
          </template>
          <template #cell-paidAmount="{ row }">
            <span class="tabular-nums text-slate-700">{{ format(row.paidAmount) }}</span>
          </template>
          <template #cell-creditAmount="{ row }">
            <span
              class="tabular-nums"
              :class="money(row.creditAmount).gt(0) ? 'font-semibold text-amber-700' : 'text-slate-500'"
            >
              {{ format(row.creditAmount) }}
            </span>
          </template>
          <template #cell-status="{ row }">
            <span
              class="inline-flex min-h-7 items-center rounded-full px-4 text-xs font-semibold"
              :class="SALE_STATUS_STYLES[saleStatusOf(row)]"
            >
              {{ t(`members.saleStatuses.${saleStatusOf(row)}`) }}
            </span>
          </template>
        </BaseTable>

        <BaseTable
          v-else
          :columns="debtColumns"
          :rows="pagedDebtPayments"
          row-key="id"
          class="mx-4 mb-4"
          :empty-text="historySearch ? t('members.emptyHistoryFiltered') : t('members.noDebtPayments')"
        >
          <template #cell-createdAt="{ row }">
            <span class="whitespace-nowrap text-slate-600">
              {{ formatDate(row.createdAt, 'datetime', settings.intlLocale) }}
            </span>
          </template>
          <template #cell-method="{ row }">
            <span class="inline-flex min-h-7 items-center rounded-md border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-700">
              {{ row.method }}
            </span>
          </template>
          <template #cell-amount="{ row }">
            <span class="font-semibold tabular-nums text-slate-900">
              {{ format(row.amount, row.currency) }}
            </span>
          </template>
          <template #cell-amountUsd="{ row }">
            <span class="tabular-nums text-slate-700">{{ format(row.amountUsd) }}</span>
          </template>
          <template #cell-note="{ row }">{{ row.note ?? '—' }}</template>
        </BaseTable>

        <!-- Everything fits on the smallest page: no pager. -->
        <BasePagination
          v-if="activeTotal > PAGE_SIZES[0]"
          class="border-t border-slate-100"
          :page="historyPage"
          :total-pages="activeTotalPages"
          :total="activeTotal"
          :limit="historyLimit"
          :limit-options="[...PAGE_SIZES]"
          @update:page="historyPage = $event"
          @update:limit="setLimit"
        />
      </div>
    </div>

    <BaseModal :open="editOpen" :title="t('members.edit')" @update:open="closeEdit">
      <form class="flex flex-col" @submit.prevent="saveEdit">
        <p class="mb-6 text-sm text-slate-500">{{ t('members.description') }}</p>
        <div class="space-y-4">
          <BaseInput
            v-model="editForm.name"
            :label="t('members.name')"
            :placeholder="t('members.namePlaceholder')"
            :maxlength="150"
            :disabled="saving"
            required
            :error="editError && !editForm.name.trim() ? t(editError) : null"
          />
          <BaseInput
            v-model="editForm.phone"
            :label="t('members.phone')" optional
            :placeholder="t('members.phonePlaceholder')"
            :hint="t('members.phoneOptionalHint')"
            :maxlength="30"
            :disabled="saving"
          />
          <p v-if="editError && editForm.name.trim()" role="alert" class="text-sm text-red-600">
            {{ t(editError) }}
          </p>
        </div>
        <div class="mt-6 flex justify-end gap-2 border-t border-slate-200 pt-4">
          <BaseButton variant="secondary" :disabled="saving" @click="closeEdit(false)">
            {{ t('common.cancel') }}
          </BaseButton>
          <BaseButton type="submit" :loading="saving">{{ t('common.save') }}</BaseButton>
        </div>
      </form>
    </BaseModal>

    <BaseModal v-model:open="paymentOpen" :title="t('debts.payTitle')">
      <DebtPaymentForm
        v-model="paymentForm"
        :member="member"
        :rate="paymentExchangeRate"
        :saving="paymentSaving"
        :error="paymentError ? t(paymentError, { status: paymentErrorStatus ?? '' }) : ''"
        @submit="submitDebtPayment"
      />
    </BaseModal>
    <DebtPaymentReceiptPrint
      v-if="paymentResult"
      :result="paymentResult"
      :cashier="auth.user?.full_name ?? ''"
    />
  </section>
</template>
