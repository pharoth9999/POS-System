<script setup lang="ts">
import RequiredMark from '@/components/base/RequiredMark.vue'
import { computed, onMounted, ref, watch } from 'vue'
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
import MemberLevelBadge from '@/components/members/MemberLevelBadge.vue'
import DebtPaymentReceiptPrint from '@/components/receipt/DebtPaymentReceiptPrint.vue'
import { useMoney } from '@/composables/useMoney'
import { useToast } from '@/composables/useToast'
import { toApiError } from '@/services/api'
import { debtService } from '@/services/debtService'
import { exchangeRateService } from '@/services/exchangeRateService'
import { memberService } from '@/services/memberService'
import { useAuthStore } from '@/stores/authStore'
import { useSettingsStore } from '@/stores/settingsStore'
import type { CreateDebtPaymentRequest, DebtPaymentResult, MemberDebtPayment, MemberDetail, MemberSale, TableColumn } from '@/types'
import { formatDate } from '@/utils/formatDate'
import { money, toMoneyString, toWholeMoneyString } from '@/utils/money'
import { printReceipt } from '@/utils/print'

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
const historyLimit = ref(5)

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

const levelLabel = computed(() => {
  const level = member.value?.level
  if (!level) return t('members.noLevel')
  const key = `members.levels.${level.name}`
  return te(key) ? t(key) : level.name
})

function saleStatusOf(sale: MemberSale): SaleStatusKind {
  if (sale.status === 'VOIDED') return 'VOIDED'
  if (money(sale.creditAmount).gt(0)) return 'CREDIT'
  return 'PAID'
}

const SALE_STATUS_STYLES: Record<SaleStatusKind, { pill: string; dot: string }> = {
  PAID: { pill: 'bg-emerald-50 text-emerald-700', dot: 'bg-emerald-500' },
  CREDIT: { pill: 'bg-amber-50 text-amber-700', dot: 'bg-amber-500' },
  VOIDED: { pill: 'bg-slate-100 text-slate-600', dot: 'bg-slate-400' },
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

function fillExactDebtPayment() {
  if (!member.value) return
  paymentForm.value.amount = paymentForm.value.currency === 'USD'
    ? toMoneyString(member.value.debtBalance)
    : paymentExchangeRate.value
      ? toWholeMoneyString(money(member.value.debtBalance).times(paymentExchangeRate.value))
      : ''
}

async function submitDebtPayment() {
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
    await load()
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
onMounted(() => void load())
</script>

<template>
  <section class="space-y-5">
    <div>
      <RouterLink
        :to="{ name: backRouteName }"
        class="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-brand-600 hover:bg-brand-50 hover:text-brand-700"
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
      <div class="flex flex-wrap items-center justify-between gap-4">
        <div class="flex flex-wrap items-center gap-3">
          <h1 class="text-2xl font-bold tracking-tight text-slate-900">{{ member.name }}</h1>
          <MemberLevelBadge :level="member.level" />
        </div>

        <div class="flex flex-wrap gap-2">
          <BaseButton v-if="money(member.debtBalance).gt(0)" @click="openDebtPayment">
            {{ t('debts.pay') }}
          </BaseButton>
          <BaseButton v-if="auth.isAdmin" variant="secondary" @click="openEdit">
            {{ t('catalog.edit') }}
          </BaseButton>
        </div>
      </div>

      <div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-12">
        <div class="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:col-span-2 xl:col-span-5">
          <div class="flex items-center gap-2 text-sm font-semibold text-slate-800">
            <span class="grid size-7 place-items-center rounded-lg bg-brand-50 text-brand-600">
              <BaseIcon name="member" class="size-4" />
            </span>
            <span>{{ t('members.infoTitle') }}</span>
          </div>
          <dl class="mt-4 grid grid-cols-1 gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
            <div>
              <dt class="text-m text-slate-500">{{ t('members.phone') }}</dt>
              <dd class="mt-0.5 font-bold text-slate-900">{{ member.phone ?? '—' }}</dd>
            </div>
            <div>
              <dt class="text-m text-slate-500">{{ t('members.createdAt') }}</dt>
              <dd class="mt-0.5 font-bold text-slate-900">
                {{ formatDate(member.createdAt, 'date', settings.intlLocale) }}
              </dd>
            </div>
            <div>
              <dt class="text-m text-slate-500">{{ t('members.code') }}</dt>
              <dd class="mt-0.5 font-mono font-bold text-slate-900">{{ member.code }}</dd>
            </div>
            <div>
              <dt class="text-m text-slate-500">{{ t('members.level') }}</dt>
              <dd class="mt-0.5 font-bold text-slate-900">{{ levelLabel }}</dd>
            </div>
          </dl>
        </div>

        <div class="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-sm xl:col-span-3">
          <div class="flex items-center gap-2.5">
            <span class="grid size-8 place-items-center rounded-lg bg-brand-50 text-brand-600">
              <BaseIcon name="debt" class="size-4" />
            </span>
          </div>
          <div class="mt-4">
            <p class="text-m font-medium text-slate-500">{{ t('members.totalSpend') }}</p>
            <p class="mt-1 text-2xl font-bold tabular-nums text-brand-600">
              {{ format(member.totalSpend) }}
            </p>
          </div>
        </div>

        <div class="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-sm xl:col-span-2">
          <div class="flex items-center gap-2.5">
            <span class="grid size-8 place-items-center rounded-lg bg-slate-100 text-slate-600">
              <BaseIcon name="cart" class="size-4" />
            </span>
          </div>
          <div class="mt-4">
            <p class="text-m font-medium text-slate-500">{{ t('members.visits') }}</p>
            <p class="mt-1 text-2xl font-bold tabular-nums text-slate-900">
              {{ member.visitCount }}
            </p>
          </div>
        </div>

        <div class="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-sm xl:col-span-2">
          <div class="flex items-center gap-2.5">
            <span class="grid size-8 place-items-center rounded-lg bg-red-50 text-red-600">
              <BaseIcon name="debt" class="size-4" />
            </span>
          </div>
          <div class="mt-4">
            <p class="text-m font-medium text-slate-500">{{ t('members.debtBalance') }}</p>
            <p
              class="mt-1 text-2xl font-bold tabular-nums"
              :class="money(member.debtBalance).gt(0) ? 'text-red-600' : 'text-slate-900'"
            >
              {{ format(member.debtBalance) }}
            </p>
          </div>
        </div>
      </div>

      <div class="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div
          class="flex gap-2 border-b border-slate-100 px-3 sm:gap-6 sm:px-5"
          role="tablist"
          :aria-label="t('members.historyTabsLabel')"
        >
          <button
            type="button"
            role="tab"
            :aria-selected="activeTab === 'sales'"
            class="-mb-px min-w-0 flex-1 border-b-2 py-3.5 text-xs transition-colors sm:flex-none sm:text-sm"
            :class="
              activeTab === 'sales'
                ? 'border-brand-600 font-semibold text-brand-600'
                : 'border-transparent font-medium text-slate-500 hover:text-slate-800'
            "
            @click="setTab('sales')"
          >
            {{ t('members.salesTab', { count: member.sales.length }) }}
          </button>
          <button
            type="button"
            role="tab"
            :aria-selected="activeTab === 'debts'"
            class="-mb-px min-w-0 flex-1 border-b-2 py-3.5 text-xs transition-colors sm:flex-none sm:text-sm"
            :class="
              activeTab === 'debts'
                ? 'border-brand-600 font-semibold text-brand-600'
                : 'border-transparent font-medium text-slate-500 hover:text-slate-800'
            "
            @click="setTab('debts')"
          >
            {{ t('members.debtsTab', { count: member.debtPayments.length }) }}
          </button>
        </div>

        <div class="flex flex-wrap items-center gap-3 p-4">
          <p class="text-sm text-slate-500">
            {{ t(activeTab === 'sales' ? 'members.salesCount' : 'members.debtsCount', activeTotal) }}
          </p>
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
            hide-label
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
            <span class="font-mono font-semibold text-slate-900">{{ row.receiptNo }}</span>
          </template>
          <template #cell-createdAt="{ row }">
            <span class="whitespace-nowrap text-slate-600">
              {{ formatDate(row.createdAt, 'datetime', settings.intlLocale) }}
            </span>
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
              :class="money(row.creditAmount).gt(0) ? 'font-medium text-amber-700' : 'text-slate-500'"
            >
              {{ format(row.creditAmount) }}
            </span>
          </template>
          <template #cell-status="{ row }">
            <span
              class="inline-flex min-h-7 items-center gap-1.5 rounded-full px-3 text-xs font-medium"
              :class="SALE_STATUS_STYLES[saleStatusOf(row)].pill"
            >
              <span
                class="size-1.5 rounded-full"
                :class="SALE_STATUS_STYLES[saleStatusOf(row)].dot"
              />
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

        <BasePagination
          class="border-t border-slate-100"
          :page="historyPage"
          :total-pages="activeTotalPages"
          :total="activeTotal"
          :limit="historyLimit"
          :limit-options="[5, 10, 20]"
          @update:page="historyPage = $event"
          @update:limit="setLimit"
        />
      </div>
    </template>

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
      <form class="space-y-4" @submit.prevent="submitDebtPayment">
        <div v-if="member" class="rounded-lg bg-slate-50 p-3 text-sm">
          <p class="font-semibold text-slate-900">{{ member.name }} · {{ member.code }}</p>
          <p class="mt-1 text-slate-600">
            {{ t('debts.balance') }}: <strong>{{ format(member.debtBalance) }}</strong>
          </p>
        </div>
        <label class="block text-sm font-medium text-slate-700">
          {{ t('debts.method') }}
          <select v-model="paymentForm.method" class="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3">
            <option value="CASH">{{ t('debts.methods.CASH') }}</option>
            <option value="KHQR">{{ t('debts.methods.KHQR') }}</option>
          </select>
        </label>
        <label class="block text-sm font-medium text-slate-700">
          {{ t('debts.currency') }}
          <select v-model="paymentForm.currency" class="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3" @change="paymentForm.amount = ''">
            <option value="USD">USD</option>
            <option value="KHR">KHR</option>
          </select>
        </label>
        <div class="relative">
          <label for="member-debt-payment-amount" class="block text-sm font-medium text-slate-700">
            {{ t('debts.amountToPay') }} <RequiredMark />
          </label>
          <input
            id="member-debt-payment-amount"
            v-model="paymentForm.amount"
            type="text"
            inputmode="decimal"
            pattern="[0-9]{1,12}([.][0-9]{1,2})?"
            maxlength="15"
            placeholder="0.00"
            required
            :disabled="paymentSaving"
            class="mt-1 min-h-13 w-full rounded-lg border border-slate-300 bg-white pr-24 pl-3 text-xl font-semibold text-slate-900 shadow-xs outline-none placeholder:text-slate-400 focus:border-brand-500 focus:ring-2 focus:ring-brand-100 disabled:bg-slate-100"
          />
          <BaseButton
            type="button"
            variant="ghost"
            class="absolute right-1 bottom-1 !text-sm"
            :disabled="paymentSaving || (paymentForm.currency === 'KHR' && !paymentExchangeRate)"
            @click="fillExactDebtPayment"
          >
            <span class="border-l border-slate-200 pl-3">{{ t('pos.exactAmount') }}</span>
          </BaseButton>
        </div>
        <BaseInput v-model="paymentForm.note" :label="t('debts.note')" optional :maxlength="500" />
        <p v-if="paymentError" role="alert" class="text-sm text-red-600">
          {{ t(paymentError, { status: paymentErrorStatus ?? '' }) }}
        </p>
        <div class="flex justify-end gap-2 border-t border-slate-200 pt-4">
          <BaseButton variant="secondary" :disabled="paymentSaving" @click="paymentOpen = false">
            {{ t('common.cancel') }}
          </BaseButton>
          <BaseButton type="submit" :loading="paymentSaving">{{ t('debts.confirmPayment') }}</BaseButton>
        </div>
      </form>
    </BaseModal>
    <DebtPaymentReceiptPrint
      v-if="paymentResult"
      :result="paymentResult"
      :cashier="auth.user?.full_name ?? ''"
    />
  </section>
</template>
