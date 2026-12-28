<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

import { useAuthStore } from '@/stores/authStore'

/**
 * The signed-in user as in the Figma header: a grey rounded box with a round avatar (the first
 * letter, there are no profile photos), the name in bold and the role in grey underneath.
 * Put it inside a link or button.
 */
const { t } = useI18n()
const auth = useAuthStore()
const name = computed(() => auth.user?.full_name || auth.user?.username || '')
</script>

<template>
  <span class="flex items-center gap-2 rounded-xl hover:bg-brand-50 border border-[#F7F9FA] hover:border-brand-600 py-1.5 pr-4 pl-1.5 text-left">
    <span
      class="grid size-10 shrink-0 place-items-center rounded-full bg-brand-100 text-md font-semibold text-brand-700"
      aria-hidden="true"
      >{{ name.slice(0, 1).toUpperCase() }}</span
    >
    <span class="hidden min-w-0 sm:block">
      <span class="block max-w-40 truncate text-sm leading-5 font-bold text-slate-900">{{
        name
      }}</span>
      <span class="block truncate text-xs leading-4 text-slate-500">{{
        auth.user ? t(`roles.${auth.user.role}`) : ''
      }}</span>
    </span>
  </span>
</template>
