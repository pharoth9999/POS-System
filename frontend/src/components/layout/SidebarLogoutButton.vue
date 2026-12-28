<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'

import LogoutConfirm from '@/components/auth/LogoutConfirm.vue'
import BaseIcon from '@/components/base/BaseIcon.vue'

/** The "Log out" item at the bottom of a sidebar; it asks first (LogoutConfirm). */
defineProps<{ collapsed?: boolean }>()

const { t } = useI18n()
const open = ref(false)
</script>

<template>
  <button
    type="button"
    class="flex min-h-11 w-full items-center rounded-lg px-3 font-semibold text-red-600 hover:bg-red-50"
    :class="collapsed && 'lg:justify-center'"
    :title="collapsed ? t('auth.logout') : undefined"
    @click="open = true"
  >
    <BaseIcon name="logout" class="mr-3 size-5 shrink-0" :class="collapsed && 'lg:mr-0'" />
    <span :class="collapsed && 'lg:sr-only'">{{ t('auth.logout') }}</span>
  </button>
  <LogoutConfirm v-model:open="open" />
</template>
