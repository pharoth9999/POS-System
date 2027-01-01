<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

import BaseButton from '@/components/base/BaseButton.vue'
import BaseIcon from '@/components/base/BaseIcon.vue'
import BaseModal from '@/components/base/BaseModal.vue'
import TransferLineList from '@/components/transfers/TransferLineList.vue'
import TransferStatusBadge from '@/components/transfers/TransferStatusBadge.vue'
import TransferSummary from '@/components/transfers/TransferSummary.vue'
import { useTransferDetail } from '@/composables/useTransferDetail'
import type { Transfer } from '@/types'
import { sumQuantities } from '@/utils/quantity'

import { transferCode } from '@/utils/transferRules'

/**
 * One transfer in a dialog (not yet received; received ones open TransferDetailView), laid out like
 * the send confirmation: route, total and who did what on the left, the products, Save as image and
 * the action slot on the right.
 */
const open = defineModel<boolean>('open', { default: false })
const props = defineProps<{ transfer: Transfer | null }>()

const { t } = useI18n()
const { steps, lineAmounts, exporting, exportPng } = useTransferDetail()
const amounts = computed(() => (props.transfer ? lineAmounts(props.transfer) : []))
const lines = computed(() =>
  (props.transfer?.lines ?? []).map((line, index) => ({
    id: line.id,
    name: line.product.nameKm,
    code: line.product.code,
    quantity: amounts.value[index]!,
    product: { ...line.product, miniPerUnit: line.miniPerUnit },
  })),
)
</script>

<template>
  <BaseModal v-model:open="open" :title="transfer ? transferCode(transfer) : ''" size="lg">
    <template v-if="transfer" #aside>
      <TransferStatusBadge :status="transfer.status" class="-mt-2 self-start" />
      <TransferSummary
        :from="transfer.fromLocation"
        :to="transfer.toLocation"
        :units="sumQuantities(amounts)"
      />
      <p
        v-if="transfer.note"
        class="rounded-lg bg-white px-3 py-2 text-sm break-words text-slate-700"
      >
        {{ transfer.note }}
      </p>
      <ul class="space-y-2 text-sm leading-relaxed text-slate-600">
        <li v-for="step in steps(transfer)" :key="step.key">{{ step.text }}</li>
      </ul>
    </template>
    <template v-if="transfer" #heading>
      {{ t('transfers.create.productCount', { count: lines.length }, lines.length) }}
    </template>
    <TransferLineList v-if="transfer" :lines="lines" />
    <template v-if="transfer" #footer>
      <div class="flex w-full flex-wrap items-center justify-end gap-3">
        <BaseButton
          variant="outline"
          :disabled="exporting"
          data-testid="transfer-export-png"
          @click="exportPng(transfer)"
        >
          <BaseIcon name="photo" class="size-5" />
          {{ t('transfers.detail.exportPng') }}
        </BaseButton>
        <div v-if="$slots.actions" class="flex flex-wrap gap-3">
          <slot name="actions" />
        </div>
      </div>
    </template>
  </BaseModal>
</template>
