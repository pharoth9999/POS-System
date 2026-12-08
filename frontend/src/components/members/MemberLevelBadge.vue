<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

import type { MemberLevel } from '@/types'

const props = defineProps<{ level: MemberLevel | null }>()

const { t, te } = useI18n()

const label = computed(() => {
  if (!props.level) return t('members.noLevel')
  const key = `members.levels.${props.level.name}`
  return te(key) ? t(key) : props.level.name
})
</script>

<template>
  <span
    class="inline-flex min-h-7 items-center justify-center whitespace-nowrap rounded-md border border-slate-300 bg-white px-3 text-xs font-medium text-black"
  >
    {{ label }}
  </span>
</template>
