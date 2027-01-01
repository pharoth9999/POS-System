<script setup lang="ts">
import { actionTone, AUDIT_TONE_CLASS } from '@/utils/audit'

/** An audit action as a coloured pill: green adds, blue changes, red removes, amber passwords. */
defineProps<{ action: string; label: string }>()
</script>

<template>
  <span
    class="inline-flex min-h-7 items-center rounded-full px-3 text-xs font-medium"
    :class="AUDIT_TONE_CLASS[actionTone(action)]"
    data-testid="activity-action"
    >{{ label }}</span
  >
</template>
