<script setup lang="ts">
/**
 * One grey pulsing block that stands in for content still loading. Size and shape it with classes
 * (`class="h-4 w-32"`). Put blocks inside a `SkeletonGroup`, which tells screen readers.
 */
</script>

<template>
  <span class="block rounded-lg bg-slate-200/70 motion-safe:animate-pulse" aria-hidden="true" />
</template>
