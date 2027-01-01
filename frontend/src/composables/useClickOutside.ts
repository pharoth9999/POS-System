import { onBeforeUnmount, watch } from 'vue'

/** Calls `onOutside` for a press outside all of `elements`, only while `active()` is true. */
export function useClickOutside(
  active: () => boolean,
  elements: () => (Element | null | undefined)[],
  onOutside: () => void,
) {
  function onPointerdown(event: PointerEvent) {
    const { target } = event
    if (target instanceof Node && !elements().some((element) => element?.contains(target)))
      onOutside()
  }
  const stop = () => document.removeEventListener('pointerdown', onPointerdown, true)

  watch(
    active,
    (on) => {
      if (on) document.addEventListener('pointerdown', onPointerdown, true)
      else stop()
    },
    { immediate: true },
  )
  onBeforeUnmount(stop)
}
