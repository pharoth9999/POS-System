<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import BaseIcon from '@/components/base/BaseIcon.vue'
import BaseImageViewer from '@/components/base/BaseImageViewer.vue'
import BaseTable from '@/components/base/BaseTable.vue'
import { useTransferDetail } from '@/composables/useTransferDetail'
import type { TableColumn, Transfer, TransferLine } from '@/types'
import { formatQuantity } from '@/utils/quantity'

/**
 * One transfer, read only: route, who did each step, the note and the product lines. Used by the
 * transfer drawer and the transfer page (received transfers).
 */
const props = defineProps<{ transfer: Transfer }>()

const { t } = useI18n()
const { steps, unit } = useTransferDetail()

type Row = TransferLine & { name: string }
const rows = computed<Row[]>(() =>
  props.transfer.lines.map((line) => ({ ...line, name: line.product.nameKm })),
)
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

/** A short line opens under itself (click its product) to show the reason, note and decision. */
const open = ref(new Set<string>())
function toggle(line: TransferLine) {
  const next = new Set(open.value)
  if (next.has(line.id)) next.delete(line.id)
  else next.add(line.id)
  open.value = next
}
const isOpen = (line: Row) => Boolean(line.reason) && open.value.has(line.id)
/** The product whose image is open full screen. */
const viewing = ref<Row | null>(null)
const viewerOpen = computed({
  get: () => viewing.value !== null,
  set: (value: boolean) => {
    if (!value) viewing.value = null
  },
})
const hasShortLines = computed(() => props.transfer.lines.some((line) => line.reason))
</script>

<template>
  <div class="min-w-0 space-y-4 break-words">
    <p class="font-medium text-slate-800">
      {{
        t('transfers.routeLabel', {
          from: transfer.fromLocation.name,
          to: transfer.toLocation.name,
        })
      }}
    </p>
    <ul class="space-y-1 text-sm text-slate-600">
      <li v-for="step in steps(transfer)" :key="step.key">{{ step.text }}</li>
    </ul>
    <p v-if="transfer.note" class="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700">
      {{ transfer.note }}
    </p>
    <BaseTable
      :columns="columns"
      :rows="rows"
      row-key="id"
      min-width="34rem"
      tabindex="0"
      role="region"
      :aria-label="t('transfers.columns.product')"
      :is-expanded="isOpen"
    >
      <template #cell-name="{ row }">
        <button
          v-if="row.reason"
          type="button"
          class="-mx-1 inline-flex min-h-11 items-center gap-2 rounded-md px-1 text-left text-red-700 font-semibold"
          :aria-expanded="open.has(row.id)"
          data-testid="detail-line-toggle"
          @click="toggle(row)"
        >
          <BaseIcon
            name="chevron-right"
            class="size-4 shrink-0 text-slate-500 transition-transform"
            :class="open.has(row.id) && 'rotate-90'"
            data-testid="detail-line-arrow"
          />
          <span
            class="relative grid size-10 shrink-0 place-items-center overflow-hidden rounded-lg border border-slate-200 bg-slate-50"
          >
            <img
              v-if="row.product.thumbnailUrl"
              :src="row.product.thumbnailUrl"
              alt=""
              loading="lazy"
              class="size-full object-contain"
              data-testid="detail-line-image"
            />
            <BaseIcon v-else name="photo" class="size-5 text-slate-300" />
          </span>
          <span data-testid="detail-line-name">
            <span class="font-medium">{{ row.name }}</span> • {{ row.product.code }}
          </span>
        </button>
        <!-- min-h-11 like the short lines' button, so every row has the same height. -->
        <p v-else class="flex min-h-11 items-center gap-2 text-slate-800 font-semibold">
          <!-- Keeps the names in line with the short lines' arrows. -->
          <span v-if="hasShortLines" class="size-4 shrink-0" aria-hidden="true" />
          <button
            v-if="row.product.imageUrl || row.product.thumbnailUrl"
            type="button"
            class="relative grid size-10 shrink-0 place-items-center overflow-hidden rounded-lg border border-slate-200 bg-slate-50"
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
            class="grid size-10 shrink-0 place-items-center overflow-hidden rounded-lg border border-slate-200 bg-slate-50"
          >
            <BaseIcon name="photo" class="size-5 text-slate-300" />
          </span>
          <span data-testid="detail-line-name">
            <span class="font-medium">{{ row.name }}</span> • {{ row.product.code }}
          </span>
        </p>
      </template>
      <template #cell-qtyRequested="{ row }">
        {{ formatQuantity(row.qtyRequested) }}
        <span v-if="row.qtyRequested !== null" class="text-xs text-slate-500">{{ unit(row) }}</span>
      </template>
      <template #cell-qtySent="{ row }">
        {{ formatQuantity(row.qtySent) }}
        <span v-if="row.qtySent !== null" class="text-xs text-slate-500">{{ unit(row) }}</span>
      </template>
      <template #cell-qtyReceived="{ row }">{{ formatQuantity(row.qtyReceived) }}</template>
      <template #cell-qtyShort="{ row }">
        <span :class="row.reason && 'font-semibold text-red-700'">{{
          formatQuantity(row.qtyShort)
        }}</span>
      </template>
      <template #expanded="{ row }">
        <div class="space-y-1 text-sm" data-testid="detail-line-reason">
          <p class="font-medium text-slate-700">{{ t('transfers.columns.reason') }}</p>
          <p class="text-slate-800">
            {{ t(`transfers.reasons.${row.reason}`)
            }}<template v-if="row.receiveNote"> : {{ row.receiveNote }}</template>
          </p>
        </div>
      </template>
    </BaseTable>
    <BaseImageViewer
      v-model:open="viewerOpen"
      :src="viewing?.product.imageUrl ?? viewing?.product.thumbnailUrl ?? null"
      :alt="viewing?.name"
    />
  </div>
</template>
