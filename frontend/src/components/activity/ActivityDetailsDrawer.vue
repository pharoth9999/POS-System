<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

import ActivityActionBadge from '@/components/activity/ActivityActionBadge.vue'
import BaseModal from '@/components/base/BaseModal.vue'
import BaseTable from '@/components/base/BaseTable.vue'
import type { AuditText } from '@/composables/useAuditText'
import { useSettingsStore } from '@/stores/settingsStore'
import type { AuditEntry, TableColumn } from '@/types'
import { fieldChanges, type FieldChange } from '@/utils/audit'
import { formatDate } from '@/utils/formatDate'

/** One audit entry in a right drawer: who, when, and every recorded field before and after. */
const entry = defineModel<AuditEntry | null>('entry', { required: true })
const props = defineProps<{ text: AuditText }>()

const { t } = useI18n()
const settings = useSettingsStore()
const open = computed({
  get: () => entry.value !== null,
  set: (value: boolean) => {
    if (!value) entry.value = null
  },
})

const fields = computed(() => (entry.value ? fieldChanges(entry.value) : []))
/** Before and After side by side only when some field was recorded on both sides. */
const compared = computed(() => fields.value.some((f) => f.before !== undefined))
const columns = computed<TableColumn<FieldChange>[]>(() => [
  { key: 'key', label: t('activity.field') },
  ...(compared.value ? [{ key: 'before' as const, label: t('activity.before') }] : []),
  { key: 'after', label: t(compared.value ? 'activity.after' : 'activity.recorded') },
])
const value = (field: FieldChange, side: 'before' | 'after') =>
  props.text.valueText(field.key, field[side], entry.value?.[side])
</script>

<template>
  <BaseModal v-model:open="open" placement="right" :title="t('activity.detailsTitle')">
    <div v-if="entry" class="space-y-5" data-testid="activity-details">
      <div class="space-y-2">
        <ActivityActionBadge :action="entry.action" :label="text.actionLabel(entry)" />
        <p class="text-xl font-bold break-words text-slate-900">{{ text.recordName(entry) }}</p>
        <p class="text-sm text-slate-500">{{ text.recordNote(entry) }}</p>
      </div>

      <dl class="grid grid-cols-2 gap-3 rounded-xl bg-brand-50 p-4 text-sm">
        <div>
          <dt class="text-slate-600">{{ t('activity.person') }}</dt>
          <dd class="font-semibold text-slate-900">{{ text.personName(entry) }}</dd>
          <dd v-if="entry.actor" class="text-xs text-slate-600">
            {{ t(`roles.${entry.actor.role}`) }}
          </dd>
        </div>
        <div>
          <dt class="text-slate-600">{{ t('activity.date') }}</dt>
          <dd class="font-semibold text-slate-900">
            {{ formatDate(entry.createdAt, 'date', settings.intlLocale) }}
          </dd>
          <dd class="text-xs text-slate-600">
            {{ formatDate(entry.createdAt, 'time', settings.intlLocale) }}
          </dd>
        </div>
      </dl>

      <BaseTable v-if="fields.length" :columns="columns" :rows="fields" row-key="key">
        <template #cell-key="{ row }">
          <span class="text-slate-700">{{ text.fieldLabel(row.key) }}</span>
        </template>
        <template #cell-before="{ row }">
          <span class="break-words text-slate-500">{{ value(row, 'before') }}</span>
        </template>
        <template #cell-after="{ row }">
          <span
            class="break-words"
            :class="
              row.changed || !compared ? 'font-semibold text-slate-900' : 'text-slate-500'
            "
            :data-changed="row.changed || undefined"
            >{{ value(row, 'after') }}</span
          >
        </template>
      </BaseTable>
      <p v-else class="text-sm text-slate-500">{{ t('activity.noDetails') }}</p>
    </div>
  </BaseModal>
</template>
