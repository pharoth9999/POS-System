<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'

import BaseButton from '@/components/base/BaseButton.vue'
import BaseIcon from '@/components/base/BaseIcon.vue'
import BaseSkeleton from '@/components/base/BaseSkeleton.vue'
import SkeletonGroup from '@/components/base/SkeletonGroup.vue'
import TransferDetailPanel from '@/components/transfers/TransferDetailPanel.vue'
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

    <SkeletonGroup
      v-else-if="loading && !transfer"
      class="min-h-0 flex-1 space-y-4 overflow-hidden rounded-xl bg-white p-4 shadow-xs"
    >
      <BaseSkeleton class="h-7 w-48 max-w-full" />
      <BaseSkeleton class="h-28" />
      <BaseSkeleton v-for="n in 5" :key="n" class="h-14" />
    </SkeletonGroup>

    <div
      v-else-if="transfer"
      class="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl bg-white shadow-xs"
    >
      <TransferDetailPanel :transfer="transfer" class="min-h-0 flex-1 p-4">
        <BaseButton
          variant="outline"
          :disabled="exporting"
          data-testid="transfer-export-png"
          @click="exportPng(transfer)"
        >
          <BaseIcon name="photo" class="size-5" />
          {{ t('transfers.detail.exportPng') }}
        </BaseButton>
      </TransferDetailPanel>
    </div>
  </section>
</template>
