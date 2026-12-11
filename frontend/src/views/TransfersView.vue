<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'

import BaseButton from '@/components/base/BaseButton.vue'
import BaseIcon from '@/components/base/BaseIcon.vue'
import BaseModal from '@/components/base/BaseModal.vue'
import BasePagination from '@/components/base/BasePagination.vue'
import BaseSearchInput from '@/components/base/BaseSearchInput.vue'
import BaseSelect from '@/components/base/BaseSelect.vue'
import BaseTable from '@/components/base/BaseTable.vue'
import ReceiveTransferModal from '@/components/transfers/ReceiveTransferModal.vue'
import TransferDetailModal from '@/components/transfers/TransferDetailModal.vue'
import TransferStatusBadge from '@/components/transfers/TransferStatusBadge.vue'
import { usePagination } from '@/composables/usePagination'
import { useToast } from '@/composables/useToast'
import { toApiError } from '@/services/api'
import { locationService } from '@/services/locationService'
import { transferService } from '@/services/transferService'
import { useAuthStore } from '@/stores/authStore'
import { useSettingsStore } from '@/stores/settingsStore'
import {
  TransferStatus,
  type Location,
  type Role,
  type TableColumn,
  type Transfer,
  type TransferLine,
  type TransferListQuery,
} from '@/types'
import { formatDate } from '@/utils/formatDate'
import { formatQuantity, quantityGreaterThan } from '@/utils/quantity'
import {
  canDo,
  isWarehouseRoute,
  routesFor,
  transferCode,
  transferTotals,
  type TransferAction,
} from '@/utils/transferRules'

/**
 * Transfers WH_A → WH_B → SHOP_C (backend/docs/features/transfers.md), in the shared table
 * design: count, route / status filters and search on top, rows that scroll, the pager below.
 * A row's › opens its details, where the actions are (send, receive, cancel, and for the admin,
 * resolving short lines). Used in both layouts: the admin sees everything; the cashier,
 * under /pos, sees transfers to Shop C and can request, cancel and receive them.
 */
type TransferRow = Transfer & {
  code: string
  routeLabel: string
  items: number
  sent: string
  received: string
  open: string
}

const { t } = useI18n()
const auth = useAuthStore()
const route = useRoute()
const router = useRouter()
const settings = useSettingsStore()
const toast = useToast()
const pager = usePagination({ limit: 10 })

const role = computed<Role>(() => auth.user?.role ?? 'CASHIER')
const isAdmin = computed(() => role.value === 'ADMIN')
/**
 * The status filter. No Requested: since 2026-12-11 a request ships at once (In transit).
 * Older requests still waiting show their Requested badge and Send / Cancel under All.
 */
const STATUSES = Object.values(TransferStatus).filter((value) => value !== TransferStatus.REQUESTED)
/** ?status=IN_TRANSIT opens the list filtered, e.g. after a new request. */
const status = ref<string>(STATUSES.find((value) => value === route.query.status) ?? '')
/** '' = every route, else "WH_A>WH_B". */
const routeFilter = ref('')
const search = ref('')
const locations = ref<Location[]>([])
const transfers = ref<Transfer[]>([])
const loading = ref(false)
const pageError = ref('')
let sequence = 0

const receiveOpen = ref(false)
const detailOpen = ref(false)
const selected = ref<Transfer | null>(null)

interface Confirm {
  title: string
  body: string
  label: string
  variant: 'primary' | 'danger'
  run: () => Promise<unknown>
  done: string
}
const confirm = ref<Confirm | null>(null)
const confirmOpen = ref(false)
const confirming = ref(false)

const byCode = computed(() => new Map(locations.value.map((l) => [l.code, l])))
/** The admin can filter both routes; the cashier only has WH_B → SHOP_C. */
const routeOptions = computed(() =>
  routesFor(role.value, 'request').map((option) => ({
    value: `${option.from}>${option.to}`,
    label: t('transfers.routeLabel', {
      from: byCode.value.get(option.from)?.name ?? option.from,
      to: byCode.value.get(option.to)?.name ?? option.to,
    }),
    from: byCode.value.get(option.from)?.id,
    to: byCode.value.get(option.to)?.id,
  })),
)

const listQuery = computed<TransferListQuery>(() => {
  const chosen = routeOptions.value.find((option) => option.value === routeFilter.value)
  // The cashier works for Shop C only.
  const shopC = byCode.value.get('SHOP_C')
  return {
    page: pager.page.value,
    limit: pager.limit.value,
    ...(pager.search.value ? { search: pager.search.value } : {}),
    ...(status.value ? { status: status.value as TransferListQuery['status'] } : {}),
    ...(chosen?.from && chosen.to ? { fromLocationId: chosen.from, toLocationId: chosen.to } : {}),
    ...(!isAdmin.value && shopC ? { toLocationId: shopC.id } : {}),
  }
})

async function load() {
  const current = ++sequence
  loading.value = true
  pageError.value = ''
  try {
    const page = await transferService.list(listQuery.value)
    if (current !== sequence) return
    transfers.value = page.items
    pager.setMeta(page.meta)
    // Keep an open detail in step after an action (e.g. a resolved short line).
    if (selected.value)
      selected.value = page.items.find((item) => item.id === selected.value!.id) ?? selected.value
  } catch (error: unknown) {
    if (current !== sequence) return
    pageError.value = t(toApiError(error).isNetworkError ? 'errors.network' : 'errors.unexpected')
  } finally {
    if (current === sequence) loading.value = false
  }
}

let searchTimer: ReturnType<typeof setTimeout> | undefined
watch(search, (value) => {
  clearTimeout(searchTimer)
  searchTimer = setTimeout(() => {
    pager.resetToFirstPage()
    pager.search.value = value.trim()
  }, 300)
})
watch([status, routeFilter], pager.resetToFirstPage, { flush: 'sync' })
onMounted(async () => {
  try {
    locations.value = await locationService.list()
  } catch {
    // The list still loads; without locations the route filter is empty.
  }
  watch(listQuery, () => void load(), { immediate: true })
})

const transferRows = computed<TransferRow[]>(() =>
  transfers.value.map((transfer) => {
    const totals = transferTotals(transfer)
    return {
      ...transfer,
      code: transferCode(transfer.id),
      routeLabel: t('transfers.routeLabel', {
        from: transfer.fromLocation.name,
        to: transfer.toLocation.name,
      }),
      items: transfer.lines.length,
      sent: totals.sent,
      received: totals.received ?? '',
      open: '',
    }
  }),
)
const transferColumns = computed<TableColumn<TransferRow>[]>(() => [
  { key: 'code', label: t('transfers.columns.code') },
  { key: 'routeLabel', label: t('transfers.columns.route') },
  { key: 'createdAt', label: t('transfers.columns.date') },
  { key: 'items', label: t('transfers.columns.items') },
  { key: 'sent', label: t('transfers.columns.sent') },
  { key: 'received', label: t('transfers.columns.received') },
  { key: 'status', label: t('transfers.columns.status'), align: 'center' },
  { key: 'open', label: '', align: 'right', class: 'w-14' },
])

const can = (action: TransferAction, transfer: Transfer) => canDo(role.value, action, transfer)
const shortBy = (row: TransferRow) => transferTotals(row).short
const isShort = (row: TransferRow) => quantityGreaterThan(shortBy(row), '0')

function openForm(mode: 'request' | 'sendDirect') {
  void router.push({
    name: route.name === 'posTransfers' ? 'posTransferNew' : 'transferNew',
    ...(mode === 'sendDirect' ? { query: { mode: 'send' } } : {}),
  })
}

function onReceived(transfer: Transfer) {
  toast.success(
    t(
      transfer.status === 'RECEIVED_SHORT'
        ? 'transfers.toast.receivedShort'
        : 'transfers.toast.received',
    ),
  )
  void load()
}

function onConflict() {
  toast.error(t('transfers.errors.conflict'))
  void load()
}

function showDetail(transfer: Transfer) {
  selected.value = transfer
  detailOpen.value = true
}

function startReceive(transfer: Transfer) {
  detailOpen.value = false
  selected.value = transfer
  receiveOpen.value = true
}

function ask(next: Confirm) {
  detailOpen.value = false
  confirm.value = next
  confirmOpen.value = true
}

function askSend(transfer: Transfer) {
  ask({
    title: t('transfers.confirm.sendTitle'),
    body: t('transfers.confirm.sendBody', { from: transfer.fromLocation.name }),
    label: t('transfers.actions.send'),
    variant: 'primary',
    run: () => transferService.send(transfer.id),
    done: t('transfers.toast.sent'),
  })
}

function askCancel(transfer: Transfer) {
  ask({
    title: t('transfers.confirm.cancelTitle'),
    body: t('transfers.confirm.cancelBody'),
    label: t('transfers.actions.cancel'),
    variant: 'danger',
    run: () => transferService.cancel(transfer.id),
    done: t('transfers.toast.cancelled'),
  })
}

function askResolve(transfer: Transfer, line: TransferLine, resolution: 'LOSS' | 'RETURNED') {
  const values = {
    qty: formatQuantity(line.qtyShort),
    product: line.product.nameKm,
    location: transfer.fromLocation.name,
  }
  ask({
    title: t(
      resolution === 'LOSS' ? 'transfers.confirm.lossTitle' : 'transfers.confirm.returnTitle',
    ),
    body: t(
      resolution === 'LOSS' ? 'transfers.confirm.lossBody' : 'transfers.confirm.returnBody',
      values,
    ),
    label: t(resolution === 'LOSS' ? 'transfers.actions.loss' : 'transfers.actions.returned'),
    variant: resolution === 'LOSS' ? 'danger' : 'primary',
    run: () => transferService.resolve(line.id, { resolution }),
    done: t('transfers.toast.resolved'),
  })
}

async function runConfirm() {
  if (!confirm.value) return
  confirming.value = true
  try {
    await confirm.value.run()
    toast.success(confirm.value.done)
  } catch (error: unknown) {
    const apiError = toApiError(error)
    toast.error(
      t(
        apiError.status === 409
          ? 'transfers.errors.conflict'
          : apiError.status === 403
            ? 'transfers.errors.forbidden'
            : apiError.isNetworkError
              ? 'errors.network'
              : 'errors.unexpected',
      ),
    )
  } finally {
    confirming.value = false
    confirmOpen.value = false
    void load()
  }
}
</script>

<template>
  <!--
    Fills the screen below the admin top bar (4.25rem + 1px border) minus the page padding
    (1 / 1.5 / 2rem per side): the card reaches the bottom and only the rows scroll. On a short
    screen it keeps 36rem and the page scrolls instead.
  -->
  <section
    class="flex min-h-[36rem] flex-col gap-4 h-page"
  >
    <div class="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 class="text-2xl font-bold tracking-tight text-slate-900">{{ t('nav.transfers') }}</h1>
        <p class="mt-1 text-sm text-slate-500">{{ t('transfers.description') }}</p>
      </div>
      <div class="flex flex-wrap gap-2">
        <BaseButton v-if="isAdmin" variant="secondary" @click="openForm('sendDirect')">
          {{ t('transfers.sendDirect') }}
        </BaseButton>
        <BaseButton @click="openForm('request')">
          <BaseIcon name="add" class="size-4" />
          {{ t('transfers.requestStock') }}
        </BaseButton>
      </div>
    </div>

    <p v-if="pageError" role="alert" class="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
      {{ pageError }}
      <button type="button" class="ml-2 font-semibold underline" @click="load">
        {{ t('common.retry') }}
      </button>
    </p>

    <div
      class="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm"
    >
      <div class="flex shrink-0 flex-wrap items-center gap-3 border-b border-slate-100 p-3">
        <p
          class="text-sm text-slate-500"
        >
          {{ t('transfers.list.total', { count: pager.total.value }, pager.total.value) }}
        </p>
        <div class="hidden flex-1 sm:block" />
        <BaseSearchInput
          v-model="search"
          :label="t('transfers.list.search')"
          :placeholder="t('transfers.list.searchPlaceholder')"
          class="w-full sm:w-80"
        />
        <BaseSelect
          v-model="routeFilter"
          :label="t('transfers.columns.route')"
          hide-label
          class="sm:!w-39"
        >
          <option value="">{{ t('transfers.list.allRoutes') }}</option>
          <option v-for="option in routeOptions" :key="option.value" :value="option.value">
            {{ option.label }}
          </option>
        </BaseSelect>
        <BaseSelect
          v-model="status"
          :label="t('transfers.columns.status')"
          hide-label
          class="sm:!w-40"
        >
          <option value="">{{ t('transfers.list.allStatuses') }}</option>
          <option v-for="value in STATUSES" :key="value" :value="value">
            {{ t(`transfers.status.${value}`) }}
          </option>
        </BaseSelect>
      </div>

      <BaseTable
        :columns="transferColumns"
        :rows="transferRows"
        row-key="id"
        :loading="loading"
        flush
        :empty-text="
          search || status || routeFilter
            ? t('transfers.list.emptyFiltered')
            : t('transfers.empty.history')
        "
        fill
      >
        <template #cell-code="{ row }">
          <span class="font-semibold whitespace-nowrap text-slate-900">{{ row.code }}</span>
        </template>
        <template #cell-routeLabel="{ row }">
          <span
            class="inline-flex min-h-7 items-center rounded-md px-3 text-xs font-medium whitespace-nowrap"
            :class="
              isWarehouseRoute(row) ? 'bg-brand-50 text-brand-700' : 'bg-slate-100 text-slate-600'
            "
          >
            {{ row.routeLabel }}
          </span>
        </template>
        <template #cell-createdAt="{ row }">
          <p class="whitespace-nowrap text-slate-700">
            {{ formatDate(row.createdAt, 'date', settings.intlLocale) }}
          </p>
          <p class="text-xs text-slate-400">
            {{ formatDate(row.createdAt, 'time', settings.intlLocale) }}
          </p>
        </template>
        <template #cell-items="{ row }">
          <span class="text-slate-700">{{ row.items }}</span>
        </template>
        <template #cell-sent="{ row }">
          <span class="font-medium text-slate-800">{{ formatQuantity(row.sent) }}</span>
        </template>
        <template #cell-received="{ row }">
          <span v-if="!row.received" class="text-slate-400">—</span>
          <span v-else-if="isShort(row)" class="font-semibold text-orange-600">
            {{ formatQuantity(row.received) }} (−{{ formatQuantity(shortBy(row)) }})
          </span>
          <span v-else class="font-semibold text-emerald-700">{{
            formatQuantity(row.received)
          }}</span>
        </template>
        <template #cell-status="{ row }">
          <TransferStatusBadge :status="row.status" />
        </template>
        <template #cell-open="{ row }">
          <BaseButton
            variant="ghost"
            size="sm"
            class="!px-2"
            :aria-label="t('transfers.list.open', { code: row.code })"
            :title="t('transfers.actions.view')"
            @click="showDetail(row)"
          >
            <BaseIcon name="chevron-right" class="size-5 text-slate-500" />
          </BaseButton>
        </template>
      </BaseTable>

      <BasePagination
        class="shrink-0 border-t border-slate-100"
        :page="pager.page.value"
        :total-pages="pager.totalPages.value"
        :total="pager.total.value"
        :limit="pager.limit.value"
        :disabled="loading"
        @update:page="pager.goTo"
        @update:limit="pager.setLimit"
      />
    </div>

    <ReceiveTransferModal
      v-model:open="receiveOpen"
      :transfer="selected"
      @saved="onReceived"
      @conflict="onConflict"
    />
    <TransferDetailModal
      v-model:open="detailOpen"
      :transfer="selected"
      :can-resolve="isAdmin"
      @resolve="(line, resolution) => selected && askResolve(selected, line, resolution)"
    >
      <template
        v-if="
          selected && (can('send', selected) || can('receive', selected) || can('cancel', selected))
        "
        #actions
      >
        <BaseButton
          v-if="selected && can('cancel', selected)"
          variant="secondary"
          @click="askCancel(selected)"
        >
          {{ t('transfers.actions.cancel') }}
        </BaseButton>
        <BaseButton v-if="selected && can('send', selected)" @click="askSend(selected)">
          {{ t('transfers.actions.send') }}
        </BaseButton>
        <BaseButton v-if="selected && can('receive', selected)" @click="startReceive(selected)">
          {{ t('transfers.actions.receive') }}
        </BaseButton>
      </template>
    </TransferDetailModal>

    <BaseModal v-model:open="confirmOpen" :title="confirm?.title ?? ''" size="sm">
      <p class="text-slate-700">{{ confirm?.body }}</p>
      <template #footer="{ close }">
        <BaseButton variant="secondary" @click="close">{{
          t('transfers.confirm.back')
        }}</BaseButton>
        <BaseButton
          :variant="confirm?.variant ?? 'primary'"
          :loading="confirming"
          @click="runConfirm"
        >
          {{ confirm?.label }}
        </BaseButton>
      </template>
    </BaseModal>
  </section>
</template>
