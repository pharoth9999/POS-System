<script setup lang="ts">
import BaseButton from '@/components/base/BaseButton.vue'
import BaseIcon from '@/components/base/BaseIcon.vue'

/** The "+ Add …" button of a page. A phone shows only the +; the label still names it. */
defineProps<{
  /** Already translated. */
  label: string
}>()
</script>

<template>
  <BaseButton>
    <BaseIcon name="add" class="size-5 sm:size-4" />
    <span class="sr-only sm:not-sr-only">{{ label }}</span>
  </BaseButton>
</template>
