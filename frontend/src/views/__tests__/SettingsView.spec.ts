import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { i18n } from '@/locales'
import { exchangeRateService } from '@/services/exchangeRateService'
import { memberService } from '@/services/memberService'
import { settingsService } from '@/services/settingsService'
import type { MemberLevel } from '@/types'
import SettingsView from '@/views/SettingsView.vue'

// The exchange-rate card has its own tests; here it just mustn't call the real API.
vi.mock('@/services/exchangeRateService', () => ({
  exchangeRateService: {
    current: vi.fn<typeof exchangeRateService.current>(async () => ({
      rate: '4073.0000',
      source: 'NBC',
      sourceRate: '4073.0000',
      effectiveFrom: '2026-12-11T01:30:00.000Z',
    })),
    syncNbc: vi.fn<typeof exchangeRateService.syncNbc>(),
  },
}))
vi.mock('@/services/memberService', () => ({
  memberService: {
    listLevels: vi.fn<typeof memberService.listLevels>(),
    updateLevel: vi.fn<typeof memberService.updateLevel>(),
  },
}))

vi.mock('@/services/settingsService', () => ({
  settingsService: {
    lowStockThreshold: vi.fn<typeof settingsService.lowStockThreshold>(),
    updateLowStockThreshold: vi.fn<typeof settingsService.updateLowStockThreshold>(),
  },
}))

const defaultLevels: MemberLevel[] = [
  { id: '1', name: 'Silver', minTotalSpend: '10000.00', sortOrder: 1 },
  { id: '2', name: 'Gold', minTotalSpend: '50000.00', sortOrder: 2 },
  { id: '3', name: 'Diamond', minTotalSpend: '100000.00', sortOrder: 3 },
]

describe('SettingsView', () => {
  let wrapper: ReturnType<typeof mount<typeof SettingsView>>

  async function mountView() {
    const pinia = createPinia()
    setActivePinia(pinia)
    wrapper = mount(SettingsView, {
      global: { plugins: [pinia, i18n] },
    })
    await flushPromises()
    return wrapper
  }

  beforeEach(() => {
    i18n.global.locale.value = 'en'
    vi.mocked(memberService.listLevels).mockResolvedValue(defaultLevels)
    vi.mocked(memberService.updateLevel).mockImplementation(async (id, body) => {
      const existing = defaultLevels.find((level) => level.id === id)!
      return { ...existing, minTotalSpend: body.minTotalSpend }
    })
    vi.mocked(settingsService.lowStockThreshold).mockResolvedValue({ threshold: '10' })
    vi.mocked(settingsService.updateLowStockThreshold).mockImplementation(async (threshold) => ({
      threshold,
    }))
  })

  // The settings forms, without the exchange-rate card's "Set rate" form.
  function pageForms() {
    return wrapper.findAll('form').filter((f) => f.attributes('data-testid') !== 'exchange-rate-manual')
  }

  afterEach(() => {
    wrapper?.unmount()
    vi.clearAllMocks()
  })

  it('loads and saves the low-stock threshold', async () => {
    await mountView()

    const thresholdForm = pageForms()[0]!
    const input = thresholdForm.find('input')
    expect((input.element as HTMLInputElement).value).toBe('10')

    await input.setValue('25')
    await thresholdForm.trigger('submit')
    await flushPromises()

    expect(settingsService.updateLowStockThreshold).toHaveBeenCalledWith('25')
  })

  it('loads Silver, Gold, and Diamond thresholds and prevents invalid tier order', async () => {
    await mountView()

    expect(memberService.listLevels).toHaveBeenCalledTimes(1)
    const forms = pageForms()
    const levelForm = forms[2]!
    const inputs = levelForm.findAll('input')
    expect(inputs).toHaveLength(3)
    expect((inputs[0]!.element as HTMLInputElement).value).toBe('10000.00')
    expect((inputs[1]!.element as HTMLInputElement).value).toBe('50000.00')
    expect((inputs[2]!.element as HTMLInputElement).value).toBe('100000.00')

    await inputs[1]!.setValue('10000.00')
    await levelForm.trigger('submit')
    await flushPromises()

    expect(memberService.updateLevel).not.toHaveBeenCalled()
    expect(levelForm.text()).toContain('Must be greater than Silver (10000.00).')
  })

  it('sequences updates cleanly when raising multiple thresholds at once', async () => {
    await mountView()

    const levelForm = pageForms()[2]!
    const inputs = levelForm.findAll('input')

    // Raise Silver above the old Gold threshold while raising Gold too:
    // Gold (increase, sortOrder 2) must update before Silver (increase, sortOrder 1).
    await inputs[0]!.setValue('60000')
    await inputs[1]!.setValue('80000')
    await levelForm.trigger('submit')
    await flushPromises()

    expect(vi.mocked(memberService.updateLevel).mock.calls).toEqual([
      ['2', { minTotalSpend: '80000.00' }],
      ['1', { minTotalSpend: '60000.00' }],
    ])
    expect(levelForm.text()).toContain('Member level thresholds updated.')
  })

  it('sequences decreases before increases without breaking intermediate order', async () => {
    await mountView()

    const levelForm = pageForms()[2]!
    const inputs = levelForm.findAll('input')

    await inputs[0]!.setValue('5000')
    await inputs[1]!.setValue('20000')
    await levelForm.trigger('submit')
    await flushPromises()

    expect(vi.mocked(memberService.updateLevel).mock.calls).toEqual([
      ['1', { minTotalSpend: '5000.00' }],
      ['2', { minTotalSpend: '20000.00' }],
    ])
  })

  it('renders translated Khmer and English labels instead of raw i18n keys', async () => {
    await mountView()
    expect(wrapper.text()).toContain('Member levels')
    expect(wrapper.text()).toContain('Silver minimum spend (USD)')
    expect(wrapper.text()).not.toContain('settings.memberLevels')

    i18n.global.locale.value = 'km'
    await flushPromises()

    expect(wrapper.text()).toContain('កម្រិតសមាជិក')
    expect(wrapper.text()).toContain('ចំណាយអប្បបរមាសម្រាប់ ប្រាក់ (USD)')
    expect(wrapper.text()).toContain('ចំណាយអប្បបរមាសម្រាប់ មាស (USD)')
    expect(wrapper.text()).toContain('ចំណាយអប្បបរមាសម្រាប់ ពេជ្រ (USD)')
    expect(wrapper.text()).not.toContain('settings.memberLevels')
  })
})
