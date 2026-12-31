<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

import BaseIcon from '@/components/base/BaseIcon.vue'
import { useSettingsStore } from '@/stores/settingsStore'
import type { Transfer } from '@/types'
import { formatDate } from '@/utils/formatDate'
import { placeIcon } from '@/utils/placeIcon'
import { quantityGreaterThan } from '@/utils/quantity'
import { lineOver } from '@/utils/transferRules'

/**
 * From → To on the transfer page: a card per place with what happened there, who and when, and a
 * truck between them. The To card turns red when something arrived short, amber when only extra did.
 */
const props = defineProps<{ transfer: Transfer }>()

const { t } = useI18n()
const settings = useSettingsStore()
const when = (value: string | null) =>
  value ? formatDate(value, 'datetime', settings.intlLocale) : ''

/** Products that arrived short. */
const short = computed(() => props.transfer.lines.filter((line) => line.reason).length)
/** Products of which more arrived than was sent. */
const over = computed(
  () => props.transfer.lines.filter((line) => quantityGreaterThan(lineOver(line), '0')).length,
)

const cards = computed(() => {
  const { transfer } = props
  const status = t(`transfers.status.${transfer.status}`)
  const plain = { box: 'bg-brand-50', tile: 'bg-brand-600', text: 'text-brand-600' }
  const toTone = short.value
    ? { box: 'bg-red-50', tile: 'bg-red-700', text: 'text-red-700' }
    : over.value
      ? { box: 'bg-amber-50', tile: 'bg-amber-700', text: 'text-amber-700' }
      : transfer.receivedByUser
        ? { box: 'bg-emerald-50', tile: 'bg-emerald-700', text: 'text-emerald-700' }
        : { box: 'bg-slate-100', tile: 'bg-slate-500', text: 'text-slate-600' }
  return [
    {
      key: 'from',
      label: t('transfers.create.confirmFrom'),
      name: transfer.fromLocation.name,
      icon: placeIcon(transfer.fromLocation.code),
      tone: plain,
      state: transfer.sentByUser ? t('transfers.columns.sent') : status,
      user: transfer.sentByUser,
      at: when(transfer.sentAt),
    },
    {
      key: 'to',
      label: t('transfers.create.confirmTo'),
      name: transfer.toLocation.name,
      icon: short.value || over.value ? ('cube' as const) : placeIcon(transfer.toLocation.code),
      tone: toTone,
      state: short.value
        ? t('transfers.detail.receivedShort', { count: short.value }, short.value)
        : over.value
          ? t('transfers.detail.receivedOver', { count: over.value }, over.value)
          : transfer.receivedByUser
            ? t('transfers.columns.received')
            : status,
      user: transfer.receivedByUser,
      at: when(transfer.receivedAt),
    },
  ]
})
</script>

<template>
  <div class="grid shrink-0 items-center gap-3 sm:grid-cols-[1fr_minmax(4rem,1fr)_1fr]">
    <template v-for="(card, index) in cards" :key="card.key">
      <!-- The road between the two places. -->
      <div v-if="index" class="hidden items-center gap-3 sm:flex" aria-hidden="true">
        <span class="flex-1 border-t-2 border-dashed border-slate-300" />
        <BaseIcon name="transfer" class="size-6 text-brand-600" />
        <span class="flex-1 border-t-2 border-dashed border-slate-300" />
      </div>
      <dl
        class="flex h-full min-w-0 gap-4 rounded-xl p-4"
        :class="card.tone.box"
        :data-testid="`route-${card.key}`"
      >
        <span
          class="grid size-11 shrink-0 place-items-center rounded-xl text-white"
          :class="card.tone.tile"
          aria-hidden="true"
        >
          <BaseIcon :name="card.icon" class="size-5" />
        </span>
        <div class="min-w-0">
          <dt class="text-sm text-slate-500">{{ card.label }}</dt>
          <dd class="font-bold text-slate-900">{{ card.name }}</dd>
          <dd class="text-sm font-bold" :class="card.tone.text">{{ card.state }}</dd>
          <template v-if="card.user">
            <dd class="text-sm text-slate-600">{{ card.user.fullName }}</dd>
            <dd class="text-sm text-slate-600">{{ card.at }}</dd>
          </template>
        </div>
      </dl>
    </template>
  </div>
</template>
