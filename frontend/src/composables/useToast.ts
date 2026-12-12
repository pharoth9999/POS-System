import { readonly, ref } from 'vue'

export type ToastType = 'success' | 'error' | 'info'

export interface Toast {
  id: number
  type: ToastType
  message: string
  /** How long it stays, in ms. 0 = until closed. The progress bar uses it. */
  durationMs: number
}

// One shared list for the whole app. <ToastContainer> in App.vue renders it.
const toasts = ref<Toast[]>([])
let nextId = 1

/** Each auto-closing toast's timer; `remaining` lets a paused toast resume where it stopped. */
const timers = new Map<
  number,
  { handle: ReturnType<typeof setTimeout> | undefined; remaining: number; startedAt: number }
>()

function dismiss(id: number) {
  const timer = timers.get(id)
  if (timer?.handle) clearTimeout(timer.handle)
  timers.delete(id)
  toasts.value = toasts.value.filter((toast) => toast.id !== id)
}

function start(id: number, ms: number) {
  timers.set(id, {
    handle: setTimeout(() => dismiss(id), ms),
    remaining: ms,
    startedAt: Date.now(),
  })
}

/** Stops the countdown, e.g. while the pointer is over the toast. */
function pause(id: number) {
  const timer = timers.get(id)
  if (!timer?.handle) return
  clearTimeout(timer.handle)
  timer.handle = undefined
  timer.remaining -= Date.now() - timer.startedAt
}

/** Continues a paused countdown with the time that was left. */
function resume(id: number) {
  const timer = timers.get(id)
  if (!timer || timer.handle) return
  timer.startedAt = Date.now()
  timer.handle = setTimeout(() => dismiss(id), Math.max(timer.remaining, 0))
}

function show(type: ToastType, message: string, durationMs = type === 'error' ? 6000 : 3500) {
  const id = nextId++
  toasts.value = [...toasts.value, { id, type, message, durationMs }]
  if (durationMs > 0) start(id, durationMs)
  return id
}

/**
 * Short messages: `useToast().success(t('...'))`. Pass already-translated text.
 * Success and info close after 3.5 s, errors after 6 s (or pass a duration; 0 = until closed).
 * Hovering or focusing a toast pauses its countdown.
 */
export function useToast() {
  return {
    toasts: readonly(toasts),
    success: (message: string, durationMs?: number) => show('success', message, durationMs),
    error: (message: string, durationMs?: number) => show('error', message, durationMs),
    info: (message: string, durationMs?: number) => show('info', message, durationMs),
    dismiss,
    pause,
    resume,
  }
}
