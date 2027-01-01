<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

import BaseIcon from '@/components/base/BaseIcon.vue'
import type { IconName } from '@/components/base/icons'
import TransferStatusBadge from '@/components/transfers/TransferStatusBadge.vue'
import { useSettingsStore } from '@/stores/settingsStore'
import type { Transfer } from '@/types'
import { formatDate } from '@/utils/formatDate'
import { quantityGreaterThan } from '@/utils/quantity'
import { lineOver, transferCode } from '@/utils/transferRules'

/**
 * The head of a transfer's details: status, code and who asked for it, beside a left-to-right timeline
 * from the sender to the receiver (a cancelled one shows Cancelled between them). A step not reached yet is
 * grey; the last one turns red when something arrived short, amber when only extra did. The default
 * slot sits on the right. With `filterable`, the short / over line is a button that sets
 * `v-model:filter` (a second click goes back to all).
 */
const props = defineProps<{
  transfer: Transfer
  /** The element for the code: the page's heading, or plain text where a dialog has its own. */
  codeTag?: 'h1' | 'p'
  filterable?: boolean
}>()
const filter = defineModel<'all' | 'short' | 'over'>('filter', { default: 'all' })
const toggle = (key: 'short' | 'over') => (filter.value = filter.value === key ? 'all' : key)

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

/** "Requested by Administrator", or "Created by" for a direct send. */
const openedBy = computed(() => {
  const requested = props.transfer.lines.some((line) => line.qtyRequested !== null)
  return t(`transfers.detail.${requested ? 'requestedBy' : 'createdBy'}`, {
    name: props.transfer.createdByUser.fullName,
  })
})

type Tone = 'done' | 'pending' | 'short' | 'over' | 'cancelled'
const CIRCLE: Record<Tone, string> = {
  done: 'border-brand-600 text-brand-600',
  pending: 'border-slate-200 text-slate-300',
  short: 'border-red-700 text-red-700',
  over: 'border-amber-700 text-amber-700',
  cancelled: 'border-red-700 text-red-700',
}
const NOTE: Record<Tone, string> = {
  done: 'text-emerald-700',
  pending: 'text-slate-500',
  short: 'text-red-700',
  over: 'text-amber-700',
  cancelled: 'text-red-700',
}

interface Step {
  key: 'from' | 'cancelled' | 'to'
  icon: IconName
  name: string
  tone: Tone
  at: string
  by?: string
  /** What happened at the receiver; `filter` = the lines it is about. */
  notes?: { text: string; tone: Tone; filter?: 'short' | 'over' }[]
}

const steps = computed<Step[]>(() => {
  const { transfer } = props
  const received = Boolean(transfer.receivedByUser)
  return [
    {
      key: 'from',
      icon: 'map-pin',
      name: transfer.fromLocation.name,
      tone: 'done',
      at: when(transfer.sentAt ?? transfer.createdAt),
      by: transfer.sentByUser?.fullName,
    },
    ...(transfer.status === 'CANCELLED'
      ? [
          {
            key: 'cancelled' as const,
            icon: 'x-mark' as const,
            name: t('transfers.status.CANCELLED'),
            tone: 'cancelled' as const,
            at: when(transfer.cancelledAt),
            by: transfer.cancelledByUser?.fullName,
          },
        ]
      : []),
    {
      key: 'to',
      icon: short.value || over.value ? 'cube' : 'check',
      name: transfer.toLocation.name,
      tone: short.value ? 'short' : over.value ? 'over' : received ? 'done' : 'pending',
      at: when(transfer.receivedAt),
      by: transfer.receivedByUser?.fullName,
      notes: [
        ...(short.value
          ? [
              {
                text: t('transfers.detail.receivedShort', { count: short.value }, short.value),
                tone: 'short' as const,
                filter: 'short' as const,
              },
            ]
          : []),
        ...(over.value
          ? [
              {
                text: t('transfers.detail.receivedOver', { count: over.value }, over.value),
                tone: 'over' as const,
                filter: 'over' as const,
              },
            ]
          : []),
        ...(received && !short.value && !over.value
          ? [{ text: t('transfers.columns.received'), tone: 'done' as const }]
          : []),
      ],
    },
  ]
})
</script>

<template>
  <div class="flex shrink-0 flex-wrap items-start gap-x-16 gap-y-5">
    <div class="min-w-0 space-y-3">
      <TransferStatusBadge :status="transfer.status" />
      <component
        :is="codeTag ?? 'p'"
        class="text-3xl font-bold tracking-tight text-brand-600"
        data-testid="transfer-title"
      >
        {{ transferCode(transfer) }}
      </component>
      <p class="flex items-center gap-3 text-sm text-slate-600" data-testid="transfer-opened-by">
        <span class="grid size-9 shrink-0 place-items-center rounded-full bg-slate-100">
          <BaseIcon name="user" class="size-4 text-slate-500" />
        </span>
        {{ openedBy }}
      </p>
    </div>
    <ol class="flex min-w-[16rem] flex-1">
      <li
        v-for="(step, index) in steps"
        :key="step.key"
        class="relative flex min-w-0 flex-1 flex-col items-center gap-2 text-center"
        :data-testid="`route-${step.key}`"
      >
        <!-- The road to the next step: blue once it is reached. -->
        <span
          v-if="index < steps.length - 1"
          class="absolute top-[1.0625rem] left-1/2 h-0.5 w-full"
          :class="steps[index + 1]!.tone === 'pending' ? 'bg-slate-200' : 'bg-brand-600'"
          aria-hidden="true"
        />
        <span
          class="relative grid size-9 shrink-0 place-items-center rounded-full border-2 bg-white"
          :class="CIRCLE[step.tone]"
          aria-hidden="true"
        >
          <BaseIcon :name="step.icon" class="size-4" />
        </span>
        <div class="max-w-full min-w-0">
          <p class="font-bold" :class="step.tone === 'pending' ? 'text-slate-500' : 'text-slate-900'">
            {{ step.name }}
          </p>
          <template v-for="note in step.notes" :key="note.text">
            <button
              v-if="filterable && note.filter"
              type="button"
              class="min-h-11 rounded-lg px-2 text-sm font-bold underline underline-offset-4"
              :class="[
                NOTE[note.tone],
                filter === note.filter && (note.filter === 'short' ? 'bg-red-50' : 'bg-amber-50'),
              ]"
              :aria-pressed="filter === note.filter"
              :data-testid="`filter-${note.filter}`"
              @click="toggle(note.filter)"
            >
              {{ note.text }}
            </button>
            <p v-else class="text-sm font-bold" :class="NOTE[note.tone]">{{ note.text }}</p>
          </template>
          <!-- When and who on one line; the name drops below only where the column is too narrow. -->
          <p v-if="step.at" class="text-xs text-slate-500">
            <span class="whitespace-nowrap">{{ step.at }}</span>
            <span v-if="step.by" class="whitespace-nowrap"> · {{ step.by }}</span>
          </p>
        </div>
      </li>
    </ol>
    <div v-if="$slots.default" class="ml-auto"><slot /></div>
  </div>
</template>
