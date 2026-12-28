<script setup lang="ts">
import { nextTick, onBeforeUnmount, useId, useTemplateRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import BaseIcon from '@/components/base/BaseIcon.vue'
import { openModals } from '@/components/base/modalStack'

const open = defineModel<boolean>('open', { default: false })

const props = withDefaults(
  defineProps<{
    title: string
    size?: 'sm' | 'md' | 'lg'
    placement?: 'center' | 'right'
    /** White header and footer for a self-contained dialog. */
    plain?: boolean
    /** Close when clicking the backdrop. Turn off for forms with unsaved input. */
    closeOnBackdrop?: boolean
  }>(),
  { size: 'md', placement: 'center', closeOnBackdrop: true },
)

const { t } = useI18n()
const titleId = useId()
const panel = useTemplateRef<HTMLDivElement>('panel')
let previouslyFocused: HTMLElement | null = null
const self = Symbol('modal')

const WIDTHS = { sm: 'max-w-sm', md: 'max-w-lg', lg: 'max-w-3xl' }

function close() {
  open.value = false
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && openModals.at(-1) === self) close()
}

function release() {
  const index = openModals.indexOf(self)
  if (index >= 0) openModals.splice(index, 1)
  if (!openModals.length) document.body.style.overflow = ''
}

watch(open, async (isOpen) => {
  if (isOpen) {
    previouslyFocused = document.activeElement as HTMLElement | null
    openModals.push(self)
    document.addEventListener('keydown', onKeydown)
    document.body.style.overflow = 'hidden'
    await nextTick()
    panel.value?.focus()
  } else {
    document.removeEventListener('keydown', onKeydown)
    release()
    previouslyFocused?.focus()
  }
})

onBeforeUnmount(() => {
  document.removeEventListener('keydown', onKeydown)
  release()
})
</script>

<template>
  <Teleport to="body">
    <!--
      A single Transition wraps the whole modal. The backdrop and panel animate through nested
      CSS selectors below (Vue's nested transitions pattern). The duration tells Vue how long to
      keep the modal mounted while closing, because the root element has no transition itself.
    -->
    <Transition name="modal-root" :duration="props.placement === 'right' ? 280 : 200">
      <div
        v-if="open"
        class="fixed inset-0 z-50 flex"
        :class="props.placement === 'right' ? 'justify-end' : 'items-center justify-center p-4'"
      >
        <div
          class="modal-backdrop absolute inset-0 bg-slate-900/50"
          aria-hidden="true"
          @click="props.closeOnBackdrop && close()"
        />
        <div
          ref="panel"
          role="dialog"
          aria-modal="true"
          :aria-labelledby="titleId"
          tabindex="-1"
          class="relative flex max-h-full w-full flex-col overflow-hidden bg-white shadow-xl outline-none"
          :class="
            props.placement === 'right'
              ? 'drawer-panel h-full max-w-xl rounded-l-xl'
              : ['modal-panel rounded-xl', WIDTHS[size], plain && 'rounded-2xl sm:max-w-[35rem]']
          "
        >
          <header
            class="flex items-center justify-between gap-4 px-5 py-4 border-b border-slate-200"
            :class="plain ? 'pb-1 sm:px-7' : 'border-b border-slate-200'"
          >
            <div class="flex min-w-0 flex-wrap items-center gap-3">
              <h2 :id="titleId" class="text-lg font-semibold">{{ title }}</h2>
              <!-- Optional: a badge or tag right after the title, e.g. a status. -->
              <slot name="title-extra" />
            </div>
            <button
              type="button"
              class="grid size-9 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-700"
              :aria-label="t('common.close')"
              @click="close"
            >
              <BaseIcon name="x-mark" class="size-5" />
            </button>
          </header>
          <div class="overflow-y-auto px-5 py-4" :class="[props.placement === 'right' && 'flex-1', plain && 'sm:px-7']">
            <slot />
          </div>
          <footer
            v-if="$slots.footer"
            class="flex flex-wrap justify-end py-3"
            :class="plain ? 'items-center gap-3 bg-white px-5 sm:px-7 sm:pb-5' : 'gap-2 border-t border-slate-200 bg-slate-50 px-3 sm:px-5'"
          >
            <slot name="footer" :close="close" />
          </footer>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style>
.modal-root-enter-active .modal-backdrop,
.modal-root-leave-active .modal-backdrop {
  transition: opacity 200ms ease;
}
.modal-root-enter-from .modal-backdrop,
.modal-root-leave-to .modal-backdrop {
  opacity: 0;
}
.modal-root-enter-active .drawer-panel,
.modal-root-leave-active .drawer-panel {
  transition: transform 280ms ease;
}
.modal-root-enter-from .drawer-panel,
.modal-root-leave-to .drawer-panel {
  transform: translateX(100%);
}
.modal-root-enter-active .modal-panel,
.modal-root-leave-active .modal-panel {
  transition:
    opacity 180ms ease,
    transform 180ms ease;
}
.modal-root-enter-from .modal-panel,
.modal-root-leave-to .modal-panel {
  opacity: 0;
  transform: scale(0.98);
}
</style>
