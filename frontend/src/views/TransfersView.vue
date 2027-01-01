<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'

import AlertBanner from '@/components/base/AlertBanner.vue'
import ArrowText from '@/components/base/ArrowText.vue'
import BaseButton from '@/components/base/BaseButton.vue'
import BaseIcon from '@/components/base/BaseIcon.vue'
import BaseIconButton from '@/components/base/BaseIconButton.vue'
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
  type TransferListQuery,
} from '@/types'
import { formatDate } from '@/utils/formatDate'
import { formatQuantity, quantityGreaterThan } from '@/utils/quantity'
import {
  canDo,
  routesFor,
  transferCode,
  transferTotals,
  isReceived,
  type TransferAction,
} from '@/utils/transferRules'

/**
 * Transfers WH_A → WH_B → SHOP_C (backend/docs/features/transfers.md), in the shared table
 * design: count, route / status filters and search on top, rows that scroll, the pager below.
 * A row's code opens its details, where the actions are (send, receive, cancel).
 * Used in both layouts: the admin sees everything; the cashier,
 * under /pos, sees transfers to Shop C and can request, cancel and receive them.
 */
type TransferRow = Transfer & {
  code: string
  routeLabel: string
  items: number
  sent: string
  received: string
  missing: string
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

/** Every transfer still on the way (the cashier's: to Shop C), whatever the filters show. */
const inTransitCount = ref(0)
async function countInTransit() {
  const shopC = byCode.value.get('SHOP_C')
  try {
    const page = await transferService.list({
      page: 1,
      limit: 1,
      status: TransferStatus.IN_TRANSIT,
      ...(!isAdmin.value && shopC ? { toLocationId: shopC.id } : {}),
    })
    inTransitCount.value = page.meta.total
  } catch {
    // The banner is extra; load() reports a failing API.
  }
}

/** Is the list showing exactly what the banner counts? */
const inTransitOnly = computed(
  () => status.value === TransferStatus.IN_TRANSIT && !routeFilter.value && !search.value,
)
function toggleInTransitOnly() {
  const show = !inTransitOnly.value
  // Clear the other filters, so the table lists everything the banner counted.
  clearTimeout(searchTimer)
  search.value = ''
  pager.search.value = ''
  routeFilter.value = ''
  status.value = show ? TransferStatus.IN_TRANSIT : ''
}

async function load() {
  void countInTransit()
  const current = ++sequence
  loading.value = true
  pageError.value = ''
  try {
    const page = await transferService.list(listQuery.value)
    if (current !== sequence) return
    transfers.value = page.items
    pager.setMeta(page.meta)
    // Keep an open detail in step after an action.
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
      code: transferCode(transfer),
      routeLabel: t('transfers.routeLabel', {
        from: transfer.fromLocation.name,
        to: transfer.toLocation.name,
      }),
      items: transfer.lines.length,
      sent: totals.sent,
      received: totals.received ?? '',
      missing: totals.short,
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
  { key: 'missing', label: t('transfers.columns.missing') },
  { key: 'status', label: t('transfers.columns.status'), align: 'center' },
  { key: 'open', label: '', align: 'right', class: 'w-14' },
])

const can = (action: TransferAction, transfer: Transfer) => canDo(role.value, action, transfer)
const isShort = (row: TransferRow) => quantityGreaterThan(row.missing, '0')

function openForm(mode: 'request' | 'sendDirect') {
  void router.push({
    name: route.name === 'posTransfers' ? 'posTransferNew' : 'transferNew',
    ...(mode === 'sendDirect' ? { query: { mode: 'send' } } : {}),
  })
}

function onReceived(transfer: Transfer) {
  const done: Partial<Record<TransferStatus, string>> = {
    RECEIVED_SHORT: 'transfers.toast.receivedShort',
    RECEIVED_OVER: 'transfers.toast.receivedOver',
  }
  toast.success(t(done[transfer.status] ?? 'transfers.toast.received'))
  void load()
}

function onConflict() {
  toast.error(t('transfers.errors.conflict'))
  void load()
}

/** A received transfer opens on its own page; the others (still to act on) in the drawer. */
function showDetail(transfer: Transfer) {
  if (isReceived(transfer)) {
    void router.push({
      name: route.name === 'posTransfers' ? 'posTransferDetail' : 'transferDetail',
      params: { id: transfer.id },
    })
    return
  }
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
  <section class="flex min-h-[36rem] flex-col gap-4 h-page">
    <p v-if="pageError" role="alert" class="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
      {{ pageError }}
      <button type="button" class="ml-2 font-semibold underline" @click="load">
        {{ t('common.retry') }}
      </button>
    </p>

    <div class="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl bg-white shadow-xs">
      <div class="flex shrink-0 flex-wrap items-center justify-between gap-2 p-4">
        <p class="text-sm text-slate-500">
          {{ t('common.total') }} •
          {{ t('transfers.list.total', { count: pager.total.value }, pager.total.value) }}
        </p>
        <div class="ml-auto flex flex-wrap justify-end gap-2">
          <BaseButton v-if="isAdmin" variant="outline" @click="openForm('sendDirect')">
            {{ t('transfers.sendDirect') }}
          </BaseButton>
          <BaseButton @click="openForm('request')">
            <BaseIcon name="add" class="size-5 sm:size-4" />
            <span class="sr-only sm:not-sr-only">{{ t('transfers.requestStock') }}</span>
          </BaseButton>
        </div>
      </div>
      <AlertBanner
        v-if="inTransitCount > 0"
        icon="transfer"
        tone="brand"
        :message="t('transfers.list.inTransitBanner', { count: inTransitCount }, inTransitCount)"
        :action="t(inTransitOnly ? 'common.showAll' : 'common.showThem')"
        :pressed="inTransitOnly"
        data-testid="in-transit-banner"
        @click="toggleInTransitOnly"
      />

      <div class="flex shrink-0 flex-wrap items-center justify-end gap-3 p-4">
        <BaseSearchInput
          v-model="search"
          :label="t('transfers.list.search')"
          :placeholder="t('transfers.list.searchPlaceholder')"
          class="w-full sm:w-80"
        />
        <div class="hidden flex-1 sm:block"></div>
        <BaseSelect
          v-model="routeFilter"
          :label="t('transfers.columns.route')"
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
          class="sm:!w-40"
        >
          <option value="">{{ t('transfers.list.allStatuses') }}</option>
          <option v-for="value in STATUSES" :key="value" :value="value">
            {{ t(`transfers.status.${value}`) }}
          </option>
        </BaseSelect>
      </div>
      <div
        class="mx-4 mb-4 flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-slate-300"
      >
        <p
          v-if="!loading && !transferRows.length"
          class="flex min-h-40 flex-1 items-center justify-center px-4 py-8 text-center text-sm text-slate-500"
        >
          {{
            search || status || routeFilter
              ? t('transfers.list.emptyFiltered')
              : t('transfers.empty.history')
          }}
        </p>
        <BaseTable
          v-else
          min-width="52rem"
          tabindex="0"
          role="region"
          :aria-label="t('nav.transfers')"
          :columns="transferColumns"
          :rows="transferRows"
          row-key="id"
          :row-class="() => 'hover:bg-brand-50'"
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
            <button
              type="button"
              class="-ml-2 min-h-11 rounded-lg px-2 font-semibold whitespace-nowrap text-brand-700"
              :aria-label="t('transfers.list.open', { code: row.code })"
              @click="showDetail(row)"
            >
              {{ row.code }}
            </button>
          </template>
          <template #cell-routeLabel="{ row }">
            <span class="text-md font-semibold whitespace-nowrap text-slate-700">
              <ArrowText :text="row.routeLabel" />
            </span>
          </template>
          <template #cell-createdAt="{ row }">
            <p class="whitespace-nowrap text-slate-700">
              {{ formatDate(row.createdAt, 'date', settings.intlLocale) }}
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
            <span
              v-else
              class="font-semibold"
              :class="
                isShort(row)
                  ? 'text-slate-700'
                  : row.status === 'RECEIVED_OVER'
                    ? 'text-amber-700'
                    : 'text-emerald-700'
              "
            >
              {{ formatQuantity(row.received) }}
            </span>
          </template>
          <template #cell-missing="{ row }">
            <span v-if="isShort(row)" class="font-semibold text-red-600">
              {{ formatQuantity(row.missing) }}
            </span>
            <span v-else class="text-slate-400">—</span>
          </template>
          <template #cell-status="{ row }">
            <TransferStatusBadge :status="row.status" />
          </template>
          <template #cell-open="{ row }">
            <!-- On its way and this user can confirm it: receive. The code still opens the details. -->
            <BaseIconButton
              v-if="row.status === 'IN_TRANSIT' && can('receive', row)"
              icon="cubeCheck"
              icon-class="size-6"
              :label="t('transfers.actions.receive')"
              :name="row.code"
              data-testid="transfer-receive"
              @click="startReceive(row)"
            />
            <BaseIconButton
              v-else
              icon="eye"
              icon-class="size-5"
              :label="t('transfers.actions.view')"
              :name="row.code"
              data-testid="transfer-view"
              @click="showDetail(row)"
            />
          </template>
        </BaseTable>
      </div>

      <BasePagination
        class="shrink-0"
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
    <TransferDetailModal v-model:open="detailOpen" :transfer="selected">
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
