<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import BaseButton from '@/components/base/BaseButton.vue'
import BaseIcon from '@/components/base/BaseIcon.vue'
import BaseModal from '@/components/base/BaseModal.vue'
import WheelColumn from '@/components/base/WheelColumn.vue'
import { MONTH_KEYS, monthKey } from '@/utils/dashboard'

/**
 * A date field (`v-model` = YYYY-MM-DD) that shows "28 Dec 2026" and opens an iPhone-style
 * picker in the middle of the screen: day, month and year wheels, Cancel / Done. Done keeps
 * the date between `min` and `max` (both YYYY-MM-DD, optional). Month names come from the
 * locale files (`dashboard.month.*`): Chrome has no Khmer Intl data. Day and month wheels
 * loop (31 → 1, Dec → Jan) like the iPhone; the year wheel has ends.
 */
const props = withDefaults(defineProps<{ label: string; min?: string; max?: string }>(), {
  min: '2020-01-01',
  max: undefined,
})
// Two roots (field + modal): attributes such as data-testid go on the field.
defineOptions({ inheritAttrs: false })
const model = defineModel<string>({ required: true })
const { t } = useI18n()

const open = ref(false)
const day = ref(1)
const month = ref(1) // 1–12
const year = ref(2026)

const display = (iso: string) =>
  iso
    ? `${Number(iso.slice(8, 10))} ${t(`dashboard.month.${monthKey(iso)}`)} ${iso.slice(0, 4)}`
    : '—'
const pad = (n: number) => String(n).padStart(2, '0')
const daysIn = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate()

const lastYear = computed(() =>
  props.max ? Number(props.max.slice(0, 4)) : new Date().getFullYear() + 1,
)
const years = computed(() => {
  const first = Number(props.min.slice(0, 4))
  return Array.from({ length: lastYear.value - first + 1 }, (_, i) => ({
    value: first + i,
    label: String(first + i),
  }))
})
const months = computed(() =>
  MONTH_KEYS.map((key, i) => ({ value: i + 1, label: t(`dashboard.month.${key}`) })),
)
const days = computed(() =>
  Array.from({ length: daysIn(year.value, month.value) }, (_, i) => ({
    value: i + 1,
    label: String(i + 1),
  })),
)
// 31 March → February: keep the day inside the month.
const dayInMonth = computed({
  get: () => Math.min(day.value, days.value.length),
  set: (value: number) => (day.value = value),
})

function show() {
  const start = model.value || props.max || new Date().toISOString().slice(0, 10)
  year.value = Number(start.slice(0, 4))
  month.value = Number(start.slice(5, 7))
  day.value = Number(start.slice(8, 10))
  open.value = true
}
function done() {
  let picked = `${year.value}-${pad(month.value)}-${pad(dayInMonth.value)}`
  if (props.min && picked < props.min) picked = props.min
  if (props.max && picked > props.max) picked = props.max
  model.value = picked
  open.value = false
}
</script>

<template>
  <button
    v-bind="$attrs"
    type="button"
    class="flex min-h-11 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 hover:border-brand-600 focus-visible:border-brand-600 focus-visible:ring-2 focus-visible:ring-brand-50 focus-visible:outline-none"
    :aria-label="`${label}: ${display(model)}`"
    aria-haspopup="dialog"
    data-testid="wheel-date-trigger"
    @click="show"
  >
    <BaseIcon name="calendar" class="size-4 text-slate-500" />
    <span class="tabular-nums">{{ display(model) }}</span>
  </button>
  <BaseModal v-model:open="open" :title="label" size="sm">
    <div class="flex gap-2" data-testid="wheel-date-picker">
      <WheelColumn v-model="dayInMonth" loop :items="days" :label="t('datePicker.day')" />
      <WheelColumn v-model="month" loop :items="months" :label="t('datePicker.month')" />
      <WheelColumn v-model="year" :items="years" :label="t('datePicker.year')" />
    </div>
    <template #footer>
      <BaseButton variant="secondary" @click="open = false">{{ t('common.cancel') }}</BaseButton>
      <BaseButton data-testid="wheel-date-done" @click="done">{{
        t('datePicker.done')
      }}</BaseButton>
    </template>
  </BaseModal>
</template>
