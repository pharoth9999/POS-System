<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

import type { MemberLevel } from '@/types'

const props = defineProps<{ level: MemberLevel | null }>()

const { t, te } = useI18n()

const LEVEL_TONES: Record<string, string> = {
  Silver: 'bg-slate-100 text-slate-700',
  Gold: 'bg-amber-50 text-amber-700',
  Diamond: 'bg-[#B9F2FF] text-cyan-700',
}

const badgeClass = computed(() =>
  props.level
    ? (LEVEL_TONES[props.level.name] ?? 'bg-slate-100 text-slate-700')
    : 'bg-gray-100 text-gray-700',
)

const label = computed(() => {
  if (!props.level) return t('members.noLevel')
  const key = `members.levels.${props.level.name}`
  return te(key) ? t(key) : props.level.name
})
</script>

<template>
  <span
    class="inline-flex min-h-7 min-w-24 items-center justify-center whitespace-nowrap rounded-full px-3 text-xs font-medium"
    :class="badgeClass"
  >
    {{ label }}
  </span>
</template>
