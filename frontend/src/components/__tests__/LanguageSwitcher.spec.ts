import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { describe, expect, it } from 'vitest'

import LanguageSwitcher from '@/components/LanguageSwitcher.vue'
import { i18n } from '@/locales'
import { useSettingsStore } from '@/stores/settingsStore'

describe('LanguageSwitcher', () => {
  it('shows KH and EN and switches to the one clicked', async () => {
    setActivePinia(createPinia())
    const settings = useSettingsStore()
    settings.setLocale('en')
    const wrapper = mount(LanguageSwitcher, { global: { plugins: [i18n] } })
    const [km, en] = wrapper.findAll('button')

    expect(wrapper.findAll('button').map((b) => b.text())).toEqual(['KH', 'EN'])
    expect(en!.attributes('aria-pressed')).toBe('true')

    await km!.trigger('click')
    expect(settings.locale).toBe('km')
    expect(km!.attributes('aria-pressed')).toBe('true')
    expect(en!.attributes('aria-pressed')).toBe('false')

    await en!.trigger('click')
    expect(settings.locale).toBe('en')
  })
})
