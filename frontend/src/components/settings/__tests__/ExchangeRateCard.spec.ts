import { flushPromises, mount } from '@vue/test-utils'
import { AxiosError, AxiosHeaders } from 'axios'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import ExchangeRateCard from '@/components/settings/ExchangeRateCard.vue'
import { useToast } from '@/composables/useToast'
import { i18n } from '@/locales'
import { exchangeRateService } from '@/services/exchangeRateService'

vi.mock('@/services/exchangeRateService', () => ({
  exchangeRateService: {
    current: vi.fn<typeof exchangeRateService.current>(),
    syncNbc: vi.fn<typeof exchangeRateService.syncNbc>(),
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

  it('shows the rate in use and where it came from', async () => {
    const wrapper = await mountCard()
    expect(wrapper.get('[data-testid="exchange-rate-value"]').text()).toBe('1 $ = 4,100 ៛')
    expect(wrapper.get('[data-testid="exchange-rate-source"]').text()).toBe('Set by hand')
  })

  it('updates from NBC now and shows the exact NBC rate', async () => {
    vi.mocked(exchangeRateService.syncNbc).mockResolvedValue({ status: 'saved', nbcDate: '2026-12-11', current: NBC })
    const wrapper = await mountCard()
    await wrapper.get('[data-testid="exchange-rate-sync"]').trigger('click')
    await flushPromises()
    expect(wrapper.get('[data-testid="exchange-rate-value"]').text()).toBe('1 $ = 4,073 ៛')
    expect(wrapper.get('[data-testid="exchange-rate-source"]').text()).toBe('National Bank of Cambodia')
    expect(useToast().toasts.value.at(-1)?.message).toBe('Rate updated to 4,073 ៛ (NBC 2026-12-11).')
  })

  it('keeps the current rate and says so when NBC is down (502)', async () => {
    const config = { headers: new AxiosHeaders() }
    vi.mocked(exchangeRateService.syncNbc).mockRejectedValue(
      new AxiosError('Bad Gateway', 'ERR_BAD_RESPONSE', config, null, {
        status: 502,
        statusText: 'Bad Gateway',
        data: {},
        headers: {},
        config,
      }),
    )
    const wrapper = await mountCard()
    await wrapper.get('[data-testid="exchange-rate-sync"]').trigger('click')
    await flushPromises()
    expect(wrapper.get('[data-testid="exchange-rate-value"]').text()).toBe('1 $ = 4,100 ៛')
    expect(useToast().toasts.value.at(-1)?.message).toContain("Couldn't reach the NBC rate")
  })
})
