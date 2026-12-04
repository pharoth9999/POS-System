<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'

import BaseButton from '@/components/base/BaseButton.vue'
import BaseIcon from '@/components/base/BaseIcon.vue'
import BaseModal from '@/components/base/BaseModal.vue'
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
import type {
  Location,
  PendingShortage,
  Role,
  TableColumn,
  Transfer,
  TransferListQuery,
} from '@/types'
import { formatDate } from '@/utils/formatDate'
import { formatQuantity } from '@/utils/quantity'
import { canDo, type TransferAction } from '@/utils/transferRules'

/**
 * Transfers WH_A → WH_B → SHOP_C (backend/docs/features/transfers.md).
 * Used in both layouts: the admin sees everything; the cashier (under /pos) sees transfers to
 * Shop C and can request, cancel and receive them.
 */
type Tab = 'open' | 'inTransit' | 'shortages' | 'history'
type TransferRow = Transfer & { route: string; items: number; actions: string }
type ShortageRow = PendingShortage & { name: string; actions: string }

const { t } = useI18n()
const auth = useAuthStore()
const route = useRoute()
const router = useRouter()
const settings = useSettingsStore()
const toast = useToast()
const pager = usePagination({ limit: 20 })

const role = computed<Role>(() => auth.user?.role ?? 'CASHIER')
const isAdmin = computed(() => role.value === 'ADMIN')
const TABS: readonly Tab[] = ['open', 'inTransit', 'shortages', 'history']
/** ?tab= opens a tab, e.g. after a new request the page returns to "open". */
const tab = ref<Tab>(TABS.find((name) => name === route.query.tab) ?? 'open')
const tabs = computed<Tab[]>(() =>
  isAdmin.value ? ['open', 'inTransit', 'shortages', 'history'] : ['open', 'inTransit', 'history'],
)
const locations = ref<Location[]>([])
const transfers = ref<Transfer[]>([])
const shortages = ref<PendingShortage[]>([])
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

const STATUS_BY_TAB: Partial<Record<Tab, TransferListQuery['status']>> = {
  open: 'REQUESTED',
  inTransit: 'IN_TRANSIT',
}

const shopC = computed(() => locations.value.find((location) => location.code === 'SHOP_C'))

async function load() {
  const current = ++sequence
  loading.value = true
  pageError.value = ''
  try {
    if (tab.value === 'shortages') {
      const page = await transferService.shortages(pager.query.value)
      if (current !== sequence) return
      shortages.value = page.items
      pager.setMeta(page.meta)
    } else {
      const page = await transferService.list({
        page: pager.page.value,
        limit: pager.limit.value,
        status: STATUS_BY_TAB[tab.value],
        // The cashier works for Shop C only.
        ...(!isAdmin.value && shopC.value ? { toLocationId: shopC.value.id } : {}),
      })
      if (current !== sequence) return
      transfers.value = page.items
      pager.setMeta(page.meta)
    }
  } catch (error: unknown) {
    if (current !== sequence) return
    pageError.value = t(toApiError(error).isNetworkError ? 'errors.network' : 'errors.unexpected')
  } finally {
    if (current === sequence) loading.value = false
  }
}

onMounted(async () => {
  try {
    locations.value = await locationService.list()
  } catch {
    // The list still loads; without locations the cashier filter is skipped.
  }
  await load()
})
watch(tab, () => {
  const wasFirst = pager.page.value === 1
  pager.resetToFirstPage()
  if (wasFirst) void load()
})
watch(pager.page, () => void load())

const transferRows = computed<TransferRow[]>(() =>
  transfers.value.map((transfer) => ({
    ...transfer,
    route: t('transfers.routeLabel', {
      from: transfer.fromLocation.name,
      to: transfer.toLocation.name,
    }),
    items: transfer.lines.length,
    actions: '',
  })),
)
const transferColumns = computed<TableColumn<TransferRow>[]>(() => [
  { key: 'id', label: t('transfers.columns.id'), class: 'w-20' },
  { key: 'route', label: t('transfers.columns.route') },
  { key: 'status', label: t('transfers.columns.status') },
  { key: 'items', label: t('transfers.columns.items'), align: 'right' },
  { key: 'createdAt', label: t('transfers.columns.created') },
  { key: 'actions', label: t('transfers.columns.actions'), align: 'right' },
])

const shortageRows = computed<ShortageRow[]>(() =>
  shortages.value.map((line) => ({ ...line, name: line.product.nameKm, actions: '' })),
)
const shortageColumns = computed<TableColumn<ShortageRow>[]>(() => [
  { key: 'transferId', label: t('transfers.columns.id'), class: 'w-20' },
  { key: 'name', label: t('transfers.columns.product') },
  { key: 'qtyShort', label: t('transfers.columns.short'), align: 'right' },
  { key: 'reason', label: t('transfers.columns.reason') },
  { key: 'actions', label: t('transfers.columns.actions'), align: 'right' },
])

const can = (action: TransferAction, transfer: Transfer) => canDo(role.value, action, transfer)
const when = (value: string) => formatDate(value, 'datetime', settings.intlLocale)

/** The request page: under /pos for the cashier layout, /transfers for the admin's. */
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
  selected.value = transfer
  receiveOpen.value = true
}

function ask(next: Confirm) {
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

function askResolve(line: PendingShortage, resolution: 'LOSS' | 'RETURNED') {
  const values = {
    qty: formatQuantity(line.qtyShort),
    product: line.product.nameKm,
    location: line.transfer.fromLocation.name,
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
  <section class="space-y-3">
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

    <div class="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <div role="tablist" class="flex gap-1 overflow-x-auto border-b border-slate-100 p-2">
        <button
          v-for="name in tabs"
          :key="name"
          type="button"
          role="tab"
          :aria-selected="tab === name"
          class="min-h-11 whitespace-nowrap rounded-lg px-4 text-sm font-semibold"
          :class="tab === name ? 'bg-brand-600 text-white' : 'text-slate-600 hover:bg-slate-100'"
          @click="tab = name"
        >
          {{ t(`transfers.tabs.${name}`) }}
        </button>
      </div>

      <p
        v-if="pageError"
        role="alert"
        class="m-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700"
      >
        {{ pageError }}
        <button type="button" class="ml-2 font-semibold underline" @click="load">
          {{ t('common.retry') }}
        </button>
      </p>

      <BaseTable
        v-if="tab === 'shortages'"
        :columns="shortageColumns"
        :rows="shortageRows"
        row-key="id"
        :loading="loading"
        :empty-text="t('transfers.empty.shortages')"
        max-height="max(18rem, calc(100dvh - 22rem))"
      >
        <template #cell-transferId="{ row }">#{{ row.transferId }}</template>
        <template #cell-name="{ row }">
          <p class="font-medium text-slate-800">{{ row.name }}</p>
          <p class="text-xs text-slate-500">
            {{
              t('transfers.routeLabel', {
                from: row.transfer.fromLocation.name,
                to: row.transfer.toLocation.name,
              })
            }}
          </p>
        </template>
        <template #cell-qtyShort="{ row }">
          <span class="font-semibold text-red-700">{{ formatQuantity(row.qtyShort) }}</span>
        </template>
        <template #cell-reason="{ row }">
          <p>{{ row.reason ? t(`transfers.reasons.${row.reason}`) : '–' }}</p>
          <p v-if="row.receiveNote" class="text-xs text-slate-500">{{ row.receiveNote }}</p>
        </template>
        <template #cell-actions="{ row }">
          <div class="flex justify-end gap-2">
            <BaseButton size="sm" variant="secondary" @click="askResolve(row, 'RETURNED')">
              {{ t('transfers.actions.returned') }}
            </BaseButton>
            <BaseButton size="sm" variant="danger" @click="askResolve(row, 'LOSS')">
              {{ t('transfers.actions.loss') }}
            </BaseButton>
          </div>
        </template>
      </BaseTable>

      <BaseTable
        v-else
        :columns="transferColumns"
        :rows="transferRows"
        row-key="id"
        :loading="loading"
        :empty-text="t(`transfers.empty.${tab}`)"
        max-height="max(18rem, calc(100dvh - 22rem))"
      >
        <template #cell-id="{ row }">#{{ row.id }}</template>
        <template #cell-route="{ row }">
          <span class="font-medium text-slate-800">{{ row.route }}</span>
        </template>
        <template #cell-status="{ row }"><TransferStatusBadge :status="row.status" /></template>
        <template #cell-items="{ row }">{{ t('transfers.itemsCount', row.items) }}</template>
        <template #cell-createdAt="{ row }">
          <p>{{ when(row.createdAt) }}</p>
          <p class="text-xs text-slate-500">{{ row.createdByUser.fullName }}</p>
        </template>
        <template #cell-actions="{ row }">
          <div class="flex flex-wrap justify-end gap-2">
            <BaseButton size="sm" variant="ghost" @click="showDetail(row)">
              {{ t('transfers.actions.view') }}
            </BaseButton>
            <BaseButton v-if="can('send', row)" size="sm" @click="askSend(row)">
              {{ t('transfers.actions.send') }}
            </BaseButton>
            <BaseButton v-if="can('receive', row)" size="sm" @click="startReceive(row)">
              {{ t('transfers.actions.receive') }}
            </BaseButton>
            <BaseButton
              v-if="can('cancel', row)"
              size="sm"
              variant="secondary"
              @click="askCancel(row)"
            >
              {{ t('transfers.actions.cancel') }}
            </BaseButton>
          </div>
        </template>
      </BaseTable>

      <div
        v-if="pager.totalPages.value > 1"
        class="flex items-center justify-between gap-3 border-t border-slate-100 p-3 text-sm"
      >
        <BaseButton
          size="sm"
          variant="secondary"
          :disabled="!pager.hasPrev.value"
          @click="pager.prev"
        >
          {{ t('common.previous') }}
        </BaseButton>
        <span class="text-slate-500">
          {{ t('common.pageOf', { page: pager.page.value, total: pager.totalPages.value }) }}
        </span>
        <BaseButton
          size="sm"
          variant="secondary"
          :disabled="!pager.hasNext.value"
          @click="pager.next"
        >
          {{ t('common.next') }}
        </BaseButton>
      </div>
    </div>

    <ReceiveTransferModal
      v-model:open="receiveOpen"
      :transfer="selected"
      @saved="onReceived"
      @conflict="onConflict"
    />
    <TransferDetailModal v-model:open="detailOpen" :transfer="selected" />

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
