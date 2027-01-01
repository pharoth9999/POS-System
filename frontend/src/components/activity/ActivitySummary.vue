<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

import ArrowText from '@/components/base/ArrowText.vue'
import type { AuditText } from '@/composables/useAuditText'
import type { AuditEntry } from '@/types'
import { auditSummary } from '@/utils/audit'

/** What an entry changed, in one line: "Sell price: $5.00 → $6.00 +1 more", or a few facts. */
const props = defineProps<{ entry: AuditEntry; text: AuditText }>()
const { t } = useI18n()

const summary = computed(() => auditSummary(props.entry))
/** A price needs its label; a place, a reason or "3 products" explains itself. */
const LABELLED = new Set(['sellPrice'])
const facts = computed(() =>
  summary.value?.kind === 'facts'
    ? summary.value.facts
        .map(({ key, value }) => {
          const shown = props.text.valueText(key, value, props.entry.after ?? props.entry.before)
          return LABELLED.has(key) ? `${props.text.fieldLabel(key)}: ${shown}` : shown
        })
        .join(' · ')
    : '',
)
</script>

<template>
  <span v-if="summary?.kind === 'change'" class="text-slate-700" data-testid="activity-summary">
    <span class="text-slate-500">{{ text.fieldLabel(summary.change.key) }}:</span>
    {{ text.valueText(summary.change.key, summary.change.before, entry.before) }}
    <ArrowText text="→" />
    <strong class="font-semibold text-slate-900">{{
      text.valueText(summary.change.key, summary.change.after, entry.after)
    }}</strong>
    <span v-if="summary.more" class="ml-1 text-xs text-slate-500">{{
      t('activity.more', { count: summary.more })
    }}</span>
  </span>
  <span v-else-if="facts" class="text-slate-700" data-testid="activity-summary">{{ facts }}</span>
  <span v-else class="text-slate-500">—</span>
</template>
