<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

import BaseButton from '@/components/base/BaseButton.vue'
import BaseModal from '@/components/base/BaseModal.vue'
import BaseTable from '@/components/base/BaseTable.vue'
import TransferStatusBadge from '@/components/transfers/TransferStatusBadge.vue'
import { useSettingsStore } from '@/stores/settingsStore'
import type { TableColumn, Transfer, TransferLine } from '@/types'
import { formatDate } from '@/utils/formatDate'
import { formatQuantity } from '@/utils/quantity'

/** Read-only view of one transfer: who did each step, and requested / sent / received per line. */
const open = defineModel<boolean>('open', { default: false })
const props = defineProps<{
  transfer: Transfer | null
  /** Admin only: show Return to sender / Write off on short lines still waiting for a decision. */
  canResolve?: boolean
}>()
const emit = defineEmits<{ resolve: [line: TransferLine, resolution: 'LOSS' | 'RETURNED'] }>()

const { t } = useI18n()
const settings = useSettingsStore()

type Row = TransferLine & { name: string }
const rows = computed<Row[]>(() =>
  (props.transfer?.lines ?? []).map((line) => ({ ...line, name: line.product.nameKm })),
)
const columns = computed<TableColumn<Row>[]>(() => [
  { key: 'name', label: t('transfers.columns.product') },
  { key: 'qtyRequested', label: t('transfers.columns.requested'), align: 'right' },
  { key: 'qtySent', label: t('transfers.columns.sent'), align: 'right' },
  { key: 'qtyReceived', label: t('transfers.columns.received'), align: 'right' },
  { key: 'qtyShort', label: t('transfers.columns.short'), align: 'right' },
  { key: 'reason', label: t('transfers.columns.reason') },
])

const steps = computed(() => {
  const transfer = props.transfer
  if (!transfer) return []
  const when = (value: string | null) =>
    value ? formatDate(value, 'datetime', settings.intlLocale) : ''
  return [
    {
      key: transfer.lines.some((l) => l.qtyRequested !== null) ? 'requestedBy' : 'createdBy',
      user: transfer.createdByUser,
      at: when(transfer.createdAt),
    },
    { key: 'sentBy', user: transfer.sentByUser, at: when(transfer.sentAt) },
    { key: 'receivedBy', user: transfer.receivedByUser, at: when(transfer.receivedAt) },
    { key: 'cancelledBy', user: transfer.cancelledByUser, at: when(transfer.cancelledAt) },
  ].filter((step) => step.user)
})
</script>

<template>
  <BaseModal
    v-model:open="open"
    :title="t('transfers.detail.title', { id: transfer?.id ?? '' })"
    size="lg"
  >
    <template v-if="transfer" #title-extra>
      <TransferStatusBadge :status="transfer.status" />
    </template>
    <div v-if="transfer" class="space-y-4">
      <div>
        <span class="font-medium text-slate-800">
          {{
            t('transfers.routeLabel', {
              from: transfer.fromLocation.name,
              to: transfer.toLocation.name,
            })
          }}
        </span>
      </div>
      <ul class="space-y-1 text-sm text-slate-600">
        <li v-for="step in steps" :key="step.key">
          {{ t(`transfers.detail.${step.key}`, { name: step.user!.fullName }) }} · {{ step.at }}
        </li>
      </ul>
      <p v-if="transfer.note" class="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700">
        {{ transfer.note }}
      </p>
      <BaseTable :columns="columns" :rows="rows" row-key="id">
        <template #cell-name="{ row }">
          <p class="font-medium text-slate-800">{{ row.name }}</p>
          <p class="text-xs text-slate-500">{{ row.product.code }}</p>
        </template>
        <template #cell-qtyRequested="{ row }">{{ formatQuantity(row.qtyRequested) }}</template>
        <template #cell-qtySent="{ row }">{{ formatQuantity(row.qtySent) }}</template>
        <template #cell-qtyReceived="{ row }">{{ formatQuantity(row.qtyReceived) }}</template>
        <template #cell-qtyShort="{ row }">
          <span :class="row.reason && 'font-semibold text-red-700'">{{
            formatQuantity(row.qtyShort)
          }}</span>
        </template>
        <template #cell-reason="{ row }">
          <template v-if="row.reason">
            <p>{{ t(`transfers.reasons.${row.reason}`) }}</p>
            <p v-if="row.receiveNote" class="text-xs text-slate-500">{{ row.receiveNote }}</p>
            <p v-if="row.resolution" class="text-xs font-medium text-slate-700">
              {{ t(`transfers.resolutions.${row.resolution}`) }}
            </p>
            <div
              v-if="canResolve && row.resolution === 'PENDING'"
              class="mt-2 flex flex-wrap gap-2"
            >
              <BaseButton size="sm" variant="secondary" @click="emit('resolve', row, 'RETURNED')">
                {{ t('transfers.actions.returned') }}
              </BaseButton>
              <BaseButton size="sm" variant="danger" @click="emit('resolve', row, 'LOSS')">
                {{ t('transfers.actions.loss') }}
              </BaseButton>
            </div>
          </template>
          <template v-else>–</template>
        </template>
      </BaseTable>
    </div>
    <template v-if="$slots.actions" #footer>
      <slot name="actions" />
    </template>
  </BaseModal>
</template>
