<script setup lang="ts">
import { useTemplateRef } from 'vue'
import { useI18n } from 'vue-i18n'

import BaseIcon from '@/components/base/BaseIcon.vue'
import { useModalLayer } from '@/composables/useModalLayer'

/**
 * Shows one image full screen on a dark backdrop, e.g. a product photo from its thumbnail.
 * Closes with the ✕ button, Escape, or a click anywhere outside the image.
 * Shares the modal stack with BaseModal, so Escape only closes the top one.
 */
const open = defineModel<boolean>('open', { default: false })
const props = defineProps<{
  src: string | null
  /** Already translated; read by screen readers only (nothing is shown under the image). */
  alt?: string
}>()

const { t } = useI18n()
const closeButton = useTemplateRef<HTMLButtonElement>('closeButton')
useModalLayer(open, closeButton)

function close() {
  open.value = false
}
</script>

<template>
  <Teleport to="body">
    <Transition name="image-viewer">
      <div
        v-if="open && props.src"
        role="dialog"
        aria-modal="true"
        :aria-label="alt || t('upload.preview')"
        class="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/90 p-4 sm:p-10"
        data-testid="image-viewer"
        @click.self="close"
      >
        <button
          ref="closeButton"
          type="button"
          class="absolute top-4 right-4 grid size-11 place-items-center rounded-full bg-white/10 text-white hover:bg-white/20"
          :aria-label="t('common.close')"
          @click="close"
        >
          <BaseIcon name="x-mark" class="size-6" />
        </button>
        <img
          :src="props.src"
          :alt="alt ?? ''"
          class="max-h-[85vh] max-w-full rounded-lg object-contain shadow-2xl"
        />
      </div>
    </Transition>
  </Teleport>
</template>

<style>
.image-viewer-enter-active,
.image-viewer-leave-active {
  transition: opacity 180ms ease;
}
.image-viewer-enter-from,
.image-viewer-leave-to {
  opacity: 0;
}
</style>
