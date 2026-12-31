<script setup lang="ts">
/** Text with every "→" drawn as the arrow icon, e.g. a transfer route "Warehouse A → Shop C". */
import { computed } from 'vue'

import BaseIcon from './BaseIcon.vue'

const props = defineProps<{ text: string }>()
const parts = computed(() => props.text.split('→').map((part) => part.trim()))
</script>

<template>
  <template v-for="(part, index) in parts" :key="index">
    <!-- Still read out as an arrow by screen readers. -->
    <BaseIcon
      v-if="index"
      name="arrow-right"
      class="mx-2 inline size-3.5 align-[-0.125em]"
      role="img"
      aria-label="→"
      aria-hidden="false"
    />{{ part }}
  </template>
</template>
