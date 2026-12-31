<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import BaseButton from '@/components/base/BaseButton.vue'
import BaseIcon from '@/components/base/BaseIcon.vue'
import BaseImageViewer from '@/components/base/BaseImageViewer.vue'
import BaseTable from '@/components/base/BaseTable.vue'
import TransferRouteCards from '@/components/transfers/TransferRouteCards.vue'
import { useTransferDetail } from '@/composables/useTransferDetail'
import type { TableColumn, Transfer, TransferLine } from '@/types'
import { formatQuantity, quantityGreaterThan } from '@/utils/quantity'
import { lineOver } from '@/utils/transferRules'

/**
 * One transfer, read only: the From / To cards, the note and the product lines. The body of
 * the transfer page (received transfers).
 */
const props = defineProps<{ transfer: Transfer }>()

const { t } = useI18n()
const { unit } = useTransferDetail()

type Row = TransferLine & { name: string }
const isOver = (line: TransferLine) => quantityGreaterThan(lineOver(line), '0')
/** The filter above the table: every product, or only those that arrived short or over. */
type Filter = 'all' | 'short' | 'over'
const MATCHES: Record<Filter, (line: TransferLine) => boolean> = {
  all: () => true,
  short: (line) => line.reason !== null,
  over: isOver,
}
const filter = ref<Filter>('all')
const rows = computed<Row[]>(() =>
  props.transfer.lines
    .filter(MATCHES[filter.value])
    .map((line) => ({ ...line, name: line.product.nameKm })),
)
/** Short and Over show only when there are such lines; without either there is no filter. */
const filters = computed(() =>
  [
    { key: 'all' as const, label: t('transfers.detail.allProducts') },
    { key: 'short' as const, label: t('transfers.columns.short') },
    { key: 'over' as const, label: t('transfers.detail.over') },
  ]
    .map((option) => ({
      ...option,
      count: props.transfer.lines.filter(MATCHES[option.key]).length,
    }))
    .filter((option) => option.key === 'all' || option.count),
)
const rowClass = (row: Row) =>
  row.reason ? 'bg-red-50/50' : isOver(row) ? 'bg-amber-50/50' : undefined
/**
 * Until the receiver confirms, only the product and how many were asked for matter (a request ships
 * at once, so sent = requested); a direct send shows Sent instead. After receipt, every column.
 */
const columns = computed<TableColumn<Row>[]>(() => {
  const lines = props.transfer.lines
  const product = { key: 'name', label: t('transfers.columns.product') } as const
  if (!lines.some((line) => line.qtyReceived !== null)) {
    return lines.some((line) => line.qtyRequested !== null)
      ? [product, { key: 'qtyRequested', label: t('transfers.columns.requested'), align: 'right' }]
      : [product, { key: 'qtySent', label: t('transfers.columns.sent'), align: 'right' }]
  }
  return [
    product,
    { key: 'qtyRequested', label: t('transfers.columns.requested'), align: 'right' },
    { key: 'qtySent', label: t('transfers.columns.sent'), align: 'right' },
    { key: 'qtyReceived', label: t('transfers.columns.received'), align: 'right' },
    { key: 'qtyShort', label: t('transfers.columns.short'), align: 'right' },
  ]
})

/** The product whose image is open full screen. */
const viewing = ref<Row | null>(null)
const viewerOpen = computed({
  get: () => viewing.value !== null,
  set: (value: boolean) => {
    if (!value) viewing.value = null
  },
})
</script>

<template>
  <div class="flex min-w-0 flex-col gap-4 break-words">
    <TransferRouteCards :transfer="transfer" />
    <p v-if="transfer.note" class="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700">
      {{ transfer.note }}
    </p>
    <div
      v-if="filters.length > 1"
      class="flex shrink-0 justify-end gap-2"
      data-testid="line-filter"
    >
      <BaseButton
        v-for="option in filters"
        :key="option.key"
        size="sm"
        :variant="filter === option.key ? 'primary' : 'secondary'"
        :aria-pressed="filter === option.key"
        @click="filter = option.key"
      >
        {{ option.label }} <span class="tabular-nums">{{ option.count }}</span>
      </BaseButton>
    </div>
    <BaseTable
      fill
      :columns="columns"
      :rows="rows"
      row-key="id"
      min-width="34rem"
      tabindex="0"
      role="region"
      :aria-label="t('transfers.columns.product')"
      :row-class="rowClass"
    >
      <template #cell-name="{ row }">
        <div class="flex items-center gap-3">
          <button
            v-if="row.product.imageUrl || row.product.thumbnailUrl"
            type="button"
            class="relative grid size-12 shrink-0 place-items-center self-start overflow-hidden rounded-lg border border-slate-200 bg-white"
            :aria-label="t('products.image.view', { name: row.name })"
            @click="viewing = row"
          >
            <img
              :src="row.product.thumbnailUrl ?? row.product.imageUrl ?? ''"
              alt=""
              loading="lazy"
              class="size-full object-contain"
              data-testid="detail-line-image"
            />
          </button>
          <span
            v-else
            class="grid size-12 shrink-0 place-items-center self-start rounded-lg border border-slate-200 bg-slate-50"
          >
            <BaseIcon name="photo" class="size-5 text-slate-300" />
          </span>
          <div class="min-w-0">
            <p class="font-semibold text-slate-900" data-testid="detail-line-name">
              {{ row.name }}
            </p>
            <p class="text-slate-500" data-testid="detail-line-code">{{ row.product.code }}</p>
            <!-- Why it arrived short, with what the receiver wrote. -->
            <p v-if="row.reason" class="mt-1 text-red-700" data-testid="detail-line-reason">
              <span class="font-semibold">{{ t(`transfers.reasons.${row.reason}`) }}</span
              ><template v-if="row.receiveNote">: {{ row.receiveNote }}</template>
            </p>
            <p
              v-else-if="isOver(row)"
              class="mt-1 font-semibold text-amber-700"
              data-testid="detail-line-over"
            >
              {{ t('transfers.receive.extra', { qty: formatQuantity(lineOver(row)) }) }}
            </p>
          </div>
        </div>
      </template>
      <template #cell-qtyRequested="{ row }">
        <span class="font-semibold">{{ formatQuantity(row.qtyRequested) }}</span
        ><span v-if="row.qtyRequested !== null" class="text-slate-500">{{ ` ${unit(row)}` }}</span>
      </template>
      <template #cell-qtySent="{ row }">
        <span class="font-semibold">{{ formatQuantity(row.qtySent) }}</span
        ><span v-if="row.qtySent !== null" class="text-slate-500">{{ ` ${unit(row)}` }}</span>
      </template>
      <template #cell-qtyReceived="{ row }">
        <span class="font-semibold">{{ formatQuantity(row.qtyReceived) }}</span
        ><span v-if="row.qtyReceived !== null" class="text-slate-500">{{ ` ${unit(row)}` }}</span>
      </template>
      <template #cell-qtyShort="{ row }">
        <template v-if="row.reason">
          <span class="font-semibold text-red-700">{{ formatQuantity(row.qtyShort) }}</span
          ><span class="text-red-700">{{ ` ${unit(row)}` }}</span>
        </template>
        <!-- An extra is a negative shortage in the database: nothing is short. -->
        <span v-else class="text-slate-500">{{
          isOver(row) ? '0' : formatQuantity(row.qtyShort)
        }}</span>
      </template>
    </BaseTable>
    <BaseImageViewer
      v-model:open="viewerOpen"
      :src="viewing?.product.imageUrl ?? viewing?.product.thumbnailUrl ?? null"
      :alt="viewing?.name"
    />
  </div>
</template>
