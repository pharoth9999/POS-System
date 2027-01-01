import { nextTick, onBeforeUnmount, type Ref, watch } from 'vue'

/**
 * The open layers, newest last. With a modal on top of another (e.g. "Add category" over the
 * product drawer), only the top one reacts to Escape, and the page stays locked until the last
 * one closes.
 */
const layers: symbol[] = []

/**
 * What every full-screen layer (BaseModal, BaseImageViewer) does while `open`: Escape closes the
 * top one, the page behind doesn't scroll, and focus moves to `focusTarget` and back on close.
 */
export function useModalLayer(
  open: Ref<boolean>,
  focusTarget: Readonly<Ref<HTMLElement | null>>,
) {
  const self = Symbol('modal-layer')
  let previouslyFocused: HTMLElement | null = null

  function onKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape' && layers.at(-1) === self) open.value = false
  }

  function release() {
    document.removeEventListener('keydown', onKeydown)
    const index = layers.indexOf(self)
    if (index >= 0) layers.splice(index, 1)
    if (!layers.length) document.body.style.overflow = ''
  }

  watch(open, async (isOpen) => {
    if (!isOpen) {
      release()
      previouslyFocused?.focus()
      return
    }
    previouslyFocused = document.activeElement as HTMLElement | null
    layers.push(self)
    document.addEventListener('keydown', onKeydown)
    document.body.style.overflow = 'hidden'
    await nextTick()
    focusTarget.value?.focus()
  })
  onBeforeUnmount(release)
}
