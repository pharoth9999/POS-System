<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

import BaseButton from '@/components/base/BaseButton.vue'
import BaseIcon from '@/components/base/BaseIcon.vue'
import BaseModal from '@/components/base/BaseModal.vue'
import TransferLineList from '@/components/transfers/TransferLineList.vue'
import TransferOverview from '@/components/transfers/TransferOverview.vue'
import { useTransferDetail } from '@/composables/useTransferDetail'
import type { Transfer } from '@/types'
import { formatQuantity, sumQuantities } from '@/utils/quantity'

import { transferCode } from '@/utils/transferRules'

/**
 * One transfer in a dialog (not yet received; received ones open TransferDetailView), laid out like
 * the send confirmation: the overview with its timeline and the total on the left, the products,
 * Save as image and the action slot on the right.
 */
const open = defineModel<boolean>('open', { default: false })
const props = defineProps<{ transfer: Transfer | null }>()

const { t } = useI18n()
const { lineAmounts, exporting, exportPng } = useTransferDetail()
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
  <BaseModal
    v-model:open="open"
    :title="transfer ? transferCode(transfer) : ''"
    size="lg"
    hide-aside-title
  >
    <template v-if="transfer" #aside>
      <TransferOverview :transfer="transfer" />
      <p
        v-if="transfer.note"
        class="rounded-lg bg-white px-3 py-2 text-sm break-words text-slate-700"
      >
        {{ transfer.note }}
      </p>
      <div class="border-t border-brand-600/20 pt-5">
        <p class="text-sm text-slate-500">{{ t('transfers.create.confirmTotal') }}</p>
        <p class="text-3xl font-bold text-brand-600 tabular-nums">
          {{ t('transfers.create.units', { units: formatQuantity(sumQuantities(amounts)) }) }}
        </p>
      </div>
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
