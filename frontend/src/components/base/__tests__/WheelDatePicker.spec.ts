import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { i18n } from '@/locales'
import WheelDatePicker from '@/components/base/WheelDatePicker.vue'

function mountPicker(modelValue: string, max?: string) {
  return mount(WheelDatePicker, {
    props: { modelValue, label: 'From', max },
    global: { plugins: [i18n], stubs: { teleport: true } },
  })
}

const wheel = (wrapper: ReturnType<typeof mountPicker>, name: string) =>
  wrapper.get(`[role="listbox"][aria-label="${name}"]`)
const option = (wrapper: ReturnType<typeof mountPicker>, name: string, text: string) =>
  wheel(wrapper, name)
    .findAll('[role="option"]')
    .find((o) => o.text() === text)!

describe('WheelDatePicker', () => {
  it('shows the date as "1 Dec 2026" and opens day / month / year wheels in a dialog', async () => {
    i18n.global.locale.value = 'en'
    const wrapper = mountPicker('2026-12-01')
    expect(wrapper.get('[data-testid="wheel-date-trigger"]').text()).toBe('1 Dec 2026')
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false)

    await wrapper.get('[data-testid="wheel-date-trigger"]').trigger('click')
    expect(wrapper.get('[role="dialog"]').text()).toContain('From')
    expect(wrapper.findAll('[role="listbox"]').map((l) => l.attributes('aria-label'))).toEqual([
      'Day',
      'Month',
      'Year',
    ])
    expect(wheel(wrapper, 'Day').get('[aria-selected="true"]').text()).toBe('1')
    expect(wheel(wrapper, 'Month').get('[aria-selected="true"]').text()).toBe('Dec')
    expect(wheel(wrapper, 'Year').get('[aria-selected="true"]').text()).toBe('2026')
  })

  it('picks with a click or the arrow keys and saves on Done only', async () => {
    i18n.global.locale.value = 'en'
    const wrapper = mountPicker('2026-12-01')
    await wrapper.get('[data-testid="wheel-date-trigger"]').trigger('click')
    await option(wrapper, 'Day', '15').trigger('click')
    await option(wrapper, 'Month', 'Mar').trigger('click')
    await wheel(wrapper, 'Year').trigger('keydown', { key: 'ArrowUp' })
    // Nothing changes until Done.
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()

    await wrapper.get('[data-testid="wheel-date-done"]').trigger('click')
    await flushPromises()
    expect(wrapper.emitted('update:modelValue')).toEqual([['2025-03-15']])
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false)
  })

  it('keeps the day inside a shorter month and the date at or before max', async () => {
    i18n.global.locale.value = 'en'
    const wrapper = mountPicker('2026-01-31', '2026-12-28')
    await wrapper.get('[data-testid="wheel-date-trigger"]').trigger('click')
    await option(wrapper, 'Month', 'Feb').trigger('click')
    const dayLabels = new Set(
      wheel(wrapper, 'Day')
        .findAll('[role="option"]')
        .map((o) => o.text()),
    )
    expect(dayLabels.size).toBe(28)
    expect(wheel(wrapper, 'Day').get('[aria-selected="true"]').text()).toBe('28')
    await wrapper.get('[data-testid="wheel-date-done"]').trigger('click')
    expect(wrapper.emitted('update:modelValue')!.at(-1)).toEqual(['2026-02-28'])

    // Past max (today): Done gives max.
    await wrapper.get('[data-testid="wheel-date-trigger"]').trigger('click')
    await option(wrapper, 'Month', 'Dec').trigger('click')
    await wheel(wrapper, 'Day').trigger('keydown', { key: 'End' })
    await wrapper.get('[data-testid="wheel-date-done"]').trigger('click')
    expect(wrapper.emitted('update:modelValue')!.at(-1)).toEqual(['2026-12-28'])
  })

  it('has no end on the day and month wheels: Dec → Jan and 1 → 31', async () => {
    i18n.global.locale.value = 'en'
    const wrapper = mountPicker('2025-12-01')
    await wrapper.get('[data-testid="wheel-date-trigger"]').trigger('click')
    await wheel(wrapper, 'Month').trigger('keydown', { key: 'ArrowDown' })
    expect(wheel(wrapper, 'Month').get('[aria-selected="true"]').text()).toBe('Jan')
    await wheel(wrapper, 'Day').trigger('keydown', { key: 'ArrowUp' })
    expect(wheel(wrapper, 'Day').get('[aria-selected="true"]').text()).toBe('31')
    // Only one row is chosen, though the rows repeat.
    expect(wheel(wrapper, 'Day').findAll('[aria-selected="true"]')).toHaveLength(1)
    // The year wheel still stops at its first year.
    await wheel(wrapper, 'Year').trigger('keydown', { key: 'Home' })
    await wheel(wrapper, 'Year').trigger('keydown', { key: 'ArrowUp' })
    expect(wheel(wrapper, 'Year').get('[aria-selected="true"]').text()).toBe('2020')
    await wrapper.get('[data-testid="wheel-date-done"]').trigger('click')
    expect(wrapper.emitted('update:modelValue')).toEqual([['2020-01-31']])
  })

  it('shows Khmer month names in Khmer', async () => {
    i18n.global.locale.value = 'km'
    const wrapper = mountPicker('2026-12-01')
    expect(wrapper.get('[data-testid="wheel-date-trigger"]').text()).toBe('1 ធ្នូ 2026')
    i18n.global.locale.value = 'en'
  })
})
