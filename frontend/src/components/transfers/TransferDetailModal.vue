<script setup lang="ts">
import { useI18n } from 'vue-i18n'

import BaseButton from '@/components/base/BaseButton.vue'
import BaseIcon from '@/components/base/BaseIcon.vue'
import BaseModal from '@/components/base/BaseModal.vue'
import TransferDetailPanel from '@/components/transfers/TransferDetailPanel.vue'
import TransferStatusBadge from '@/components/transfers/TransferStatusBadge.vue'
import { useTransferDetail } from '@/composables/useTransferDetail'
import type { Transfer } from '@/types'

/**
 * One transfer in a dialog (not yet received; received ones open TransferDetailView): the details,
 * Save as image, and the action slot.
 */
const open = defineModel<boolean>('open', { default: false })
defineProps<{ transfer: Transfer | null }>()

const { t } = useI18n()
const { exporting, exportPng } = useTransferDetail()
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
    <TransferDetailPanel v-if="transfer" :transfer="transfer" />
    <template v-if="transfer" #footer>
      <div class="flex w-full flex-wrap items-center justify-between gap-3">
        <BaseButton
          variant="secondary"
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
