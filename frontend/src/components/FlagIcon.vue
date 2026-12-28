<script setup lang="ts">
import { useId } from 'vue'

import camFlag from '@/assets/images/cam_flag.svg'
import type { AppLocale } from '@/locales'

/**
 * A round flag for a language: Cambodia for `km` (`assets/images/cam_flag.svg`, traced from the
 * supplied picture), the United Kingdom for `en` (inline SVG). Both work offline and fill their
 * parent: put it in a sized, round box.
 */
defineProps<{ code: AppLocale }>()
const uid = useId()
</script>

<template>
  <img
    v-if="code === 'km'"
    :src="camFlag"
    alt=""
    class="size-full object-cover"
    aria-hidden="true"
  />
  <svg
    v-else
    viewBox="0 0 60 30"
    class="size-full"
    preserveAspectRatio="xMidYMid slice"
    aria-hidden="true"
  >
    <clipPath :id="`${uid}-s`"><path d="M0,0 v30 h60 v-30 z" /></clipPath>
    <clipPath :id="`${uid}-t`">
      <path d="M30,15 h30 v15 z v15 h-30 z h-30 v-15 z v-15 h30 z" />
    </clipPath>
    <g :clip-path="`url(#${uid}-s)`">
      <path d="M0,0 v30 h60 v-30 z" fill="#012169" />
      <path d="M0,0 L60,30 M60,0 L0,30" stroke="#fff" stroke-width="6" />
      <path
        d="M0,0 L60,30 M60,0 L0,30"
        :clip-path="`url(#${uid}-t)`"
        stroke="#C8102E"
        stroke-width="4"
      />
      <path d="M30,0 v30 M0,15 h60" stroke="#fff" stroke-width="10" />
      <path d="M30,0 v30 M0,15 h60" stroke="#C8102E" stroke-width="6" />
    </g>
  </svg>
</template>
