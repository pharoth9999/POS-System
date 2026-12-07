import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { useToast } from '@/composables/useToast'

describe('useToast', () => {
  const toast = useToast()
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => {
    for (const item of toast.toasts.value) toast.dismiss(item.id)
    vi.useRealTimers()
  })

  it('closes success after 3.5 s and errors after 6 s', () => {
    toast.success('Saved')
    toast.error('Failed')
    expect(toast.toasts.value.map((t) => t.durationMs)).toEqual([3500, 6000])
    vi.advanceTimersByTime(3500)
    expect(toast.toasts.value.map((t) => t.message)).toEqual(['Failed'])
    vi.advanceTimersByTime(2500)
    expect(toast.toasts.value).toEqual([])
  })

  it('pauses while hovered and resumes with the time that was left', () => {
    const id = toast.success('Receipt confirmed.')
    vi.advanceTimersByTime(2000)
    toast.pause(id)
    vi.advanceTimersByTime(10_000)
    expect(toast.toasts.value).toHaveLength(1) // paused: still there
    toast.resume(id)
    vi.advanceTimersByTime(1400)
    expect(toast.toasts.value).toHaveLength(1)
    vi.advanceTimersByTime(100) // 2000 + 1500 = 3500
    expect(toast.toasts.value).toEqual([])
  })

  it('keeps a toast with duration 0 until it is closed', () => {
    const id = toast.info('Stays', 0)
    vi.advanceTimersByTime(60_000)
    expect(toast.toasts.value).toHaveLength(1)
    toast.dismiss(id)
    expect(toast.toasts.value).toEqual([])
  })
})
