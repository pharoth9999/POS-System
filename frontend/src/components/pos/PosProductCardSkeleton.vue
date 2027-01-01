<script setup lang="ts">
import BaseSkeleton from '@/components/base/BaseSkeleton.vue'

/** The shape of `PosProductCard` while the products load. Keep the two the same size. */
</script>

<template>
  <div class="flex min-w-0 flex-col overflow-hidden rounded-xl bg-white shadow-sm">
    <BaseSkeleton class="h-28 w-full shrink-0 !rounded-none sm:h-48" />
    <div class="p-2.5 sm:p-3">
      <BaseSkeleton class="my-1 h-4 w-4/5" />
      <BaseSkeleton class="mt-2 h-3 w-1/2" />
      <div class="flex items-end justify-between gap-2 pt-3 sm:pt-5">
        <div class="min-w-0 flex-1 space-y-2">
          <BaseSkeleton class="h-5 w-3/5" />
          <BaseSkeleton class="h-3 w-2/5" />
        </div>
        <BaseSkeleton class="size-9 shrink-0 !rounded-xl sm:size-11" />
      </div>
    </div>
  </div>
</template>
