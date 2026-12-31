<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'

import BaseButton from '@/components/base/BaseButton.vue'
import BaseIcon from '@/components/base/BaseIcon.vue'
import TransferDetailPanel from '@/components/transfers/TransferDetailPanel.vue'
import TransferStatusBadge from '@/components/transfers/TransferStatusBadge.vue'
import { useTransferDetail } from '@/composables/useTransferDetail'
import { toApiError } from '@/services/api'
import { transferService } from '@/services/transferService'
import type { Transfer } from '@/types'
import { transferCode } from '@/utils/transferRules'

/**
 * One transfer on its own page (/transfers/:id, /pos/transfers/:id). The list opens received
 * transfers here; the others still open in the drawer. Shortages are written off on receipt,
 * so there is nothing to decide here.
 */
const { t } = useI18n()
const route = useRoute()
const { steps, exporting, exportPng } = useTransferDetail()

const isPos = computed(() => route.name === 'posTransferDetail')
const backTo = computed(() => ({ name: isPos.value ? 'posTransfers' : 'transfers' }))
const id = computed(() => String(route.params.id ?? ''))

const transfer = ref<Transfer | null>(null)
const loading = ref(false)
const openingSteps = computed(() =>
  transfer.value
    ? steps(transfer.value).filter((step) => !['sentBy', 'receivedBy'].includes(step.key))
    : [],
)
const errorKey = ref('')

async function load() {
  loading.value = true
  errorKey.value = ''
  try {
    transfer.value = await transferService.get(id.value)
  } catch (error: unknown) {
    const apiError = toApiError(error)
    transfer.value = null
    errorKey.value =
      apiError.status === 404 || apiError.status === 400
        ? 'transfers.detail.notFound'
        : apiError.isNetworkError
          ? 'errors.network'
          : 'transfers.detail.loadError'
  } finally {
    loading.value = false
  }
}
watch(id, () => void load(), { immediate: true })
</script>

<template>
  <!-- As on the table pages: the back link, then one white card that fills the screen. -->
  <section class="flex min-h-[36rem] flex-col gap-4 h-page">
    <RouterLink
      :to="backTo"
      class="inline-flex min-h-11 shrink-0 items-center gap-2 self-start rounded-lg px-2 text-sm font-medium text-slate-600 hover:text-slate-900"
    >
      <BaseIcon name="chevron-left" class="size-4" />
      {{ t('transfers.create.back') }}
    </RouterLink>

    <div
      v-if="errorKey"
      role="alert"
      class="flex flex-wrap items-center gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-red-700"
    >
      <span>{{ t(errorKey) }}</span>
      <BaseButton variant="secondary" @click="load">{{ t('common.retry') }}</BaseButton>
    </div>

    <div v-else-if="loading && !transfer" class="rounded-xl bg-white p-6 text-sm text-slate-500">
      {{ t('common.loading') }}
    </div>

    <div
      v-else-if="transfer"
      class="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl bg-white shadow-xs"
    >
      <div class="flex shrink-0 flex-wrap items-center justify-between gap-3 p-4">
        <div>
          <div class="flex flex-wrap items-center gap-3">
            <h1
              class="text-xl font-bold tracking-tight text-slate-900"
              data-testid="transfer-title"
            >
              {{ transferCode(transfer) }}
            </h1>
            <TransferStatusBadge
              :status="transfer.status"
              :icon="
                transfer.status === 'RECEIVED_SHORT' || transfer.status === 'RECEIVED_OVER'
                  ? 'cube'
                  : undefined
              "
            />
          </div>
          <!-- Who asked for it (and who cancelled): the cards below have the sender and receiver. -->
          <p v-for="step in openingSteps" :key="step.key" class="mt-1 text-sm text-slate-500">
            {{ step.text }}
          </p>
        </div>
        <BaseButton
          variant="outline"
          :disabled="exporting"
          data-testid="transfer-export-png"
          @click="exportPng(transfer)"
        >
          <BaseIcon name="photo" class="size-5" />
          {{ t('transfers.detail.exportPng') }}
        </BaseButton>
      </div>
      <TransferDetailPanel :transfer="transfer" class="min-h-0 flex-1 px-4 pb-4" />
    </div>
  </section>
</template>
