<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

import type { MemberLevel } from '@/types'

const props = defineProps<{ level: MemberLevel | null }>()

const { t, te } = useI18n()

const LEVEL_STYLES: Record<string, string> = {
  Silver: 'border-slate-300 bg-slate-100 text-slate-700',
  Gold: 'border-amber-300 bg-amber-50 text-amber-800',
  Diamond: 'border-sky-300 bg-sky-50 text-sky-700',
}

const badgeClass = computed(() =>
  props.level
    ? (LEVEL_STYLES[props.level.name] ?? 'border-slate-300 bg-white text-slate-700')
    : 'border-slate-200 bg-white text-slate-600',
)

const label = computed(() => {
  if (!props.level) return t('members.noLevel')
  const key = `members.levels.${props.level.name}`
  return te(key) ? t(key) : props.level.name
})
</script>

<template>
  <span
    class="inline-flex min-h-7 items-center justify-center whitespace-nowrap rounded-md border px-3 text-xs font-medium"
    :class="badgeClass"
  >
    {{ label }}
  </span>
</template>
