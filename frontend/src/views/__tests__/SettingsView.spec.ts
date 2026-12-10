import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { i18n } from '@/locales'
import { settingsService } from '@/services/settingsService'
import SettingsView from '@/views/SettingsView.vue'

const toast = {
  success: vi.fn<(message: string, durationMs?: number) => number>(),
  error: vi.fn<(message: string, durationMs?: number) => number>(),
}

vi.mock('@/services/settingsService', () => ({
  settingsService: {
    lowStockThreshold: vi.fn<typeof settingsService.lowStockThreshold>(),
    updateLowStockThreshold: vi.fn<typeof settingsService.updateLowStockThreshold>(),
  },
}))
vi.mock('@/composables/useToast', () => ({ useToast: () => toast }))

describe('SettingsView low-stock threshold', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    setActivePinia(createPinia())
    i18n.global.locale.value = 'en'
    vi.mocked(settingsService.lowStockThreshold).mockResolvedValue({ threshold: '10' })
    vi.mocked(settingsService.updateLowStockThreshold).mockImplementation(async (threshold) => ({ threshold }))
  })

  it('loads the configured threshold and saves the edited value', async () => {
    const wrapper = mount(SettingsView, { global: { plugins: [i18n], stubs: { ChangePasswordForm: true } } })
    await flushPromises()
    const input = wrapper.get('input')
    expect((input.element as HTMLInputElement).value).toBe('10')

    await input.setValue('25.5')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(settingsService.updateLowStockThreshold).toHaveBeenCalledWith('25.5')
    expect(toast.success).toHaveBeenCalledOnce()
  })
})
