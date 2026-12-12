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

/**
 * One transfer on its own page (/transfers/:id, /pos/transfers/:id). The list opens received
 * transfers here; the others still open in the drawer. Shortages are written off on receipt,
 * so there is nothing to decide here.
 */
const { t } = useI18n()
const route = useRoute()
const { exporting, exportPng } = useTransferDetail()

const isPos = computed(() => route.name === 'posTransferDetail')
const backTo = computed(() => ({ name: isPos.value ? 'posTransfers' : 'transfers' }))
const id = computed(() => String(route.params.id ?? ''))

const transfer = ref<Transfer | null>(null)
const loading = ref(false)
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
  <section class="space-y-4">
    <RouterLink
      :to="backTo"
      class="inline-flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm font-medium text-slate-600 hover:text-slate-900"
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

    <div
      v-else-if="loading && !transfer"
      class="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500"
    >
      {{ t('common.loading') }}
    </div>

    <template v-else-if="transfer">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="flex flex-wrap items-center gap-3">
          <h1 class="text-2xl font-bold tracking-tight text-slate-900" data-testid="transfer-title">
            {{ t('transfers.detail.title', { id: transfer.id }) }}
          </h1>
          <TransferStatusBadge :status="transfer.status" />
        </div>
        <BaseButton
          variant="secondary"
          :disabled="exporting"
          data-testid="transfer-export-png"
          @click="exportPng(transfer)"
        >
          <BaseIcon name="photo" class="size-5" />
          {{ t('transfers.detail.exportPng') }}
        </BaseButton>
      </div>
      <div class="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <TransferDetailPanel :transfer="transfer" />
      </div>
    </template>

  </section>
</template>
