import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { describe, expect, it } from 'vitest'

import LanguageSwitcher from '@/components/LanguageSwitcher.vue'
import { i18n } from '@/locales'
import { useSettingsStore } from '@/stores/settingsStore'

describe('LanguageSwitcher', () => {
  it('shows one flag and switches to the other language on click', async () => {
    setActivePinia(createPinia())
    const settings = useSettingsStore()
    settings.setLocale('en')
    const wrapper = mount(LanguageSwitcher, { global: { plugins: [i18n] } })

    expect(wrapper.findAll('button')).toHaveLength(1)
    expect(wrapper.findAll('svg')).toHaveLength(1)
    expect(wrapper.get('button').attributes('lang')).toBe('en')

    await wrapper.get('button').trigger('click')
    expect(settings.locale).toBe('km')
    expect(wrapper.get('button').attributes('lang')).toBe('km')

    await wrapper.get('button').trigger('click')
    expect(settings.locale).toBe('en')
  })
})
