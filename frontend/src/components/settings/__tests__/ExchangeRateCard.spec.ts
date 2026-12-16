import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import ExchangeRateCard from '@/components/settings/ExchangeRateCard.vue'
import { useToast } from '@/composables/useToast'
import { i18n } from '@/locales'
import { exchangeRateService } from '@/services/exchangeRateService'

vi.mock('@/services/exchangeRateService', () => ({
  exchangeRateService: {
    current: vi.fn<typeof exchangeRateService.current>(),
    set: vi.fn<typeof exchangeRateService.set>(),
  },
}))

const MANUAL = { rate: '4100.0000', source: 'MANUAL' as const, sourceRate: null, effectiveFrom: '2026-12-01T00:00:00.000Z' }
const NBC = { rate: '4073.0000', source: 'NBC' as const, sourceRate: '4073.0000', effectiveFrom: '2026-12-11T01:30:00.000Z' }

async function mountCard() {
  i18n.global.locale.value = 'en'
  const wrapper = mount(ExchangeRateCard, { global: { plugins: [i18n] } })
  await flushPromises()
  return wrapper
}

describe('ExchangeRateCard', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    vi.mocked(exchangeRateService.current).mockResolvedValue(MANUAL)
  })

  it('shows the rate in use', async () => {
    const wrapper = await mountCard()
    expect(wrapper.get('[data-testid="exchange-rate-value"]').text()).toBe('1 $ = 4,100 ៛')
  })

  it('validates and saves a manually entered rate', async () => {
    vi.mocked(exchangeRateService.current).mockResolvedValue(NBC)
    vi.mocked(exchangeRateService.set).mockResolvedValue({
      rate: '4071.0000',
      source: 'MANUAL',
      sourceRate: null,
      effectiveFrom: '2026-12-12T02:00:00.000Z',
    })
    const wrapper = await mountCard()
    const input = wrapper.get('[data-testid="exchange-rate-manual"] input')
    const form = wrapper.get('[data-testid="exchange-rate-manual"]')

    await input.setValue('407') // a slipped digit
    await form.trigger('submit')
    expect(exchangeRateService.set).not.toHaveBeenCalled()
    expect(form.text()).toContain('Enter a rate between 1,000 and 10,000')

    await input.setValue('4071')
    await form.trigger('submit')
    await flushPromises()
    expect(exchangeRateService.set).toHaveBeenCalledWith('4071')
    expect(wrapper.get('[data-testid="exchange-rate-value"]').text()).toBe('1 $ = 4,071 ៛')
    expect(useToast().toasts.value.at(-1)?.message).toBe('Rate set to 4,071 ៛.')
    expect((input.element as HTMLInputElement).value).toBe('')
  })

  it('keeps manual entry available if the current rate fails to load', async () => {
    vi.mocked(exchangeRateService.current).mockRejectedValueOnce(new Error('No rate'))
    const wrapper = await mountCard()

    expect(wrapper.find('[role="alert"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="exchange-rate-manual"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="exchange-rate-sync"]').exists()).toBe(false)
  })
})
