<script setup lang="ts">
import BaseSkeleton from '@/components/base/BaseSkeleton.vue'
import SkeletonGroup from '@/components/base/SkeletonGroup.vue'

/** The loading state of a phone's card list (Members, Users, Activity). */
withDefaults(defineProps<{ count?: number }>(), { count: 5 })
</script>

<template>
  <SkeletonGroup class="space-y-3">
    <div
      v-for="n in count"
      :key="n"
      class="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-4"
    >
      <BaseSkeleton class="size-10 shrink-0 !rounded-full" />
      <div class="min-w-0 flex-1 space-y-2">
        <BaseSkeleton class="h-4 w-2/3" />
        <BaseSkeleton class="h-3 w-2/5" />
      </div>
    </div>
  </SkeletonGroup>
</template>
