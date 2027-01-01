<script setup lang="ts">
import { useI18n } from 'vue-i18n'

import BaseIcon from '@/components/base/BaseIcon.vue'
import type { Location, QuantityString } from '@/types'
import { placeIcon } from '@/utils/placeIcon'
import { formatQuantity } from '@/utils/quantity'

/**
 * From → To with place icons, then the total units: the left column (`#aside`) of the send
 * confirmation.
 */
type Place = Pick<Location, 'code' | 'name'>
defineProps<{ from?: Place; to?: Place; units: QuantityString }>()

const { t } = useI18n()

const icon = (place?: Place) => placeIcon(place?.code)
</script>

<template>
  <!-- A row on a phone (the dialog is stacked there), a column beside the list on wider screens. -->
  <dl class="flex items-center gap-2 sm:block">
    <div class="flex items-center gap-3">
      <span class="grid size-11 shrink-0 place-items-center rounded-full bg-white">
        <BaseIcon :name="icon(from)" class="size-5 text-brand-600" />
      </span>
      <div class="min-w-0">
        <dt class="text-sm text-slate-500">{{ t('transfers.create.confirmFrom') }}</dt>
        <dd class="font-semibold">{{ from?.name }}</dd>
      </div>
    </div>
    <!-- The line from the sender to the receiver (under the icons' centres in a column). -->
    <div
      class="min-w-4 flex-1 border-t-2 border-dashed border-brand-600/40 sm:ml-[1.3125rem] sm:h-5 sm:w-0 sm:min-w-0 sm:border-t-0 sm:border-l-2"
    />
    <div class="flex items-center gap-3">
      <span class="grid size-11 shrink-0 place-items-center rounded-full bg-white">
        <BaseIcon :name="icon(to)" class="size-5 text-brand-600" />
      </span>
      <div class="min-w-0">
        <dt class="text-sm text-slate-500">{{ t('transfers.create.confirmTo') }}</dt>
        <dd class="font-semibold">{{ to?.name }}</dd>
      </div>
    </div>
  </dl>

  <div class="border-t border-brand-600/20 pt-5">
    <p class="text-sm text-slate-500">{{ t('transfers.create.confirmTotal') }}</p>
    <p class="text-3xl font-bold text-brand-600 tabular-nums">
      {{ t('transfers.create.units', { units: formatQuantity(units) }) }}
    </p>
  </div>
</template>
