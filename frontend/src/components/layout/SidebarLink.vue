<script setup lang="ts">
import type { RouteLocationRaw } from 'vue-router'

import BaseIcon from '@/components/base/BaseIcon.vue'
import type { IconName } from '@/components/base/icons'

/**
 * One AppSidebar item: icon + label, blue when `active`. When `collapsed` (desktop) only the
 * icon shows; the label stays for screen readers and as the hover title.
 */
const props = defineProps<{
  to: RouteLocationRaw
  icon: IconName
  label: string
  active?: boolean
  collapsed?: boolean
}>()
</script>

<template>
  <RouterLink
    :to="props.to"
    class="flex min-h-11 items-center rounded-lg px-3 font-semibold text-slate-600 hover:bg-slate-50 hover:text-brand-700"
    :class="[
      props.active && '!bg-brand-50 !text-brand-700',
      props.collapsed && 'lg:justify-center',
    ]"
    :title="props.collapsed ? props.label : undefined"
  >
    <BaseIcon
      :name="props.icon"
      class="mr-3 size-5 shrink-0"
      :class="props.collapsed && 'lg:mr-0'"
    />
    <span :class="props.collapsed && 'lg:sr-only'">{{ props.label }}</span>
  </RouterLink>
</template>
