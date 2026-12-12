<script setup lang="ts">
// Icons: Font Awesome Free 7.3.1 by @fontawesome, https://fontawesome.com
// License: https://fontawesome.com/license/free (Icons: CC BY 4.0). Copyright 2026 Fonticons, Inc.
//
// Inline SVG so the icon takes the text colour (fill="currentColor"): colour and size it with
// Tailwind classes on the component, e.g. <BaseIcon name="stock" class="size-5 text-white" />.
// To add an icon, copy its viewBox and path "d" from fontawesome.com into ICONS.
import { computed } from 'vue'

import { ICONS, type IconName } from './icons'

const props = defineProps<{ name: IconName }>()
/** Only icons that need it (cut-out symbols) set a fill rule; the rest use the SVG default. */
const fillRule = computed(() => {
  const entry: readonly string[] = ICONS[props.name]
  return entry[2] as 'evenodd' | undefined
})
</script>

<template>
  <svg
    xmlns="http://www.w3.org/2000/svg"
    :viewBox="ICONS[props.name][0]"
    fill="currentColor"
    aria-hidden="true"
    focusable="false"
  >
    <path :d="ICONS[props.name][1]" :fill-rule="fillRule" :clip-rule="fillRule" />
  </svg>
</template>
