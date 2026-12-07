<script setup lang="ts">
import { useI18n } from 'vue-i18n'

import BaseIcon from '@/components/base/BaseIcon.vue'
import type { IconName } from '@/components/base/icons'
import { useToast } from '@/composables/useToast'

const { toasts, dismiss, pause, resume } = useToast()
const { t } = useI18n()

const STYLES = {
  success: 'bg-emerald-600 text-white',
  error: 'bg-red-600 text-white',
  info: 'bg-slate-800 text-white',
}
const ICONS: Record<keyof typeof STYLES, IconName> = {
  success: 'check-circle',
  error: 'exclamation-circle',
  info: 'information-circle',
}
</script>

<template>
  <div
    class="pointer-events-none fixed inset-x-0 top-4 z-[70] flex flex-col items-center gap-2 px-4 sm:items-end"
    aria-live="polite"
  >
    <!--
      Top right (top centre on phones), above the top bar, modals (z-50) and dropdowns (z-60).
      Hover or keyboard focus pauses the countdown (and its bar); leaving resumes it.
    -->
    <div
      v-for="toast in toasts"
      :key="toast.id"
      :role="toast.type === 'error' ? 'alert' : 'status'"
      class="group pointer-events-auto relative flex w-full max-w-sm items-start gap-3 overflow-hidden rounded-lg px-4 py-3 shadow-lg"
      :class="STYLES[toast.type]"
      @mouseenter="pause(toast.id)"
      @mouseleave="resume(toast.id)"
      @focusin="pause(toast.id)"
      @focusout="resume(toast.id)"
    >
      <BaseIcon :name="ICONS[toast.type]" class="mt-0.5 size-5 shrink-0 opacity-90" />
      <p class="flex-1 text-sm leading-relaxed">{{ toast.message }}</p>
      <button
        type="button"
        class="-m-1 grid place-items-center rounded p-1 opacity-80 hover:opacity-100"
        :aria-label="t('common.close')"
        @click="dismiss(toast.id)"
      >
        <BaseIcon name="x-mark" class="size-4" />
      </button>
      <!-- Time left: shrinks to nothing when the toast closes. -->
      <span
        v-if="toast.durationMs > 0"
        data-testid="toast-progress"
        class="toast-progress absolute inset-x-0 bottom-0 h-1 origin-left bg-white/50 group-hover:[animation-play-state:paused] group-focus-within:[animation-play-state:paused]"
        :style="{ animationDuration: `${toast.durationMs}ms` }"
        aria-hidden="true"
      />
    </div>
  </div>
</template>

<style scoped>
.toast-progress {
  animation-name: toast-progress;
  animation-timing-function: linear;
  animation-fill-mode: forwards;
}

@keyframes toast-progress {
  from {
    transform: scaleX(1);
  }
  to {
    transform: scaleX(0);
  }
}
</style>
