import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import MemberPicker from '@/components/members/MemberPicker.vue'
import { i18n } from '@/locales'
import { memberService } from '@/services/memberService'
import type { Member } from '@/types'

vi.mock('@/services/memberService', () => ({
  memberService: { list: vi.fn<(...args: unknown[]) => unknown>() },
}))

const member = (id: string, name: string, phone: string | null = null) =>
  ({ id, code: `M-${id}`, name, phone, level: null }) as unknown as Member

const page = (items: Member[]) => ({
  items,
  meta: { page: 1, limit: 10, total: items.length, totalPages: 1 },
})

let wrapper: ReturnType<typeof mountPicker>
function mountPicker() {
  const w = mount(MemberPicker, {
    props: {
      modelValue: null,
      'onUpdate:modelValue': (value: Member | null) => w.setProps({ modelValue: value }),
    },
    global: { plugins: [i18n] },
    attachTo: document.body,
  })
  return w
}

beforeEach(() => {
  i18n.global.locale.value = 'en'
  vi.useFakeTimers()
  vi.mocked(memberService.list).mockReset()
})
afterEach(() => {
  wrapper?.unmount()
  vi.useRealTimers()
})

const rows = () => wrapper.findAll('button[data-value]').map((b) => b.attributes('data-value'))

describe('MemberPicker', () => {
  it('opens a dropdown with a search box and the first members', async () => {
    vi.mocked(memberService.list).mockResolvedValue(
      page([member('1', 'Dara', '012'), member('2', 'Sokha')]),
    )
    wrapper = mountPicker()
    expect(wrapper.find('input[type="search"]').exists()).toBe(false)

    await wrapper.get('[data-testid="member-picker"]').trigger('click')
    await flushPromises()
    expect(memberService.list).toHaveBeenCalledWith({ page: 1, limit: 10 })
    expect(document.activeElement).toBe(wrapper.get('input[type="search"]').element)
    expect(rows()).toEqual(['1', '2'])
    expect(wrapper.text()).toContain('M-1 · 012')

    await wrapper.get('button[data-value="2"]').trigger('click')
    expect(wrapper.props('modelValue')).toMatchObject({ id: '2', name: 'Sokha' })
    expect(wrapper.find('input[type="search"]').exists()).toBe(false) // closed
  })

  it('searches as you type and picks the only result with Enter', async () => {
    vi.mocked(memberService.list).mockResolvedValue(page([]))
    wrapper = mountPicker()
    await wrapper.get('[data-testid="member-picker"]').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('No members found.')

    vi.mocked(memberService.list).mockResolvedValue(page([member('3', 'Vanna')]))
    const search = wrapper.get('input[type="search"]')
    await search.setValue('van')
    vi.advanceTimersByTime(250)
    await flushPromises()
    expect(memberService.list).toHaveBeenLastCalledWith({ search: 'van', page: 1, limit: 10 })
    await search.trigger('keydown', { key: 'Enter' })
    expect(wrapper.props('modelValue')).toMatchObject({ id: '3' })
  })

  it('closes on Escape and on a click outside', async () => {
    vi.mocked(memberService.list).mockResolvedValue(page([member('1', 'Dara')]))
    wrapper = mountPicker()
    await wrapper.get('[data-testid="member-picker"]').trigger('click')
    await flushPromises()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await wrapper.vm.$nextTick()
    expect(rows()).toEqual([])

    await wrapper.get('[data-testid="member-picker"]').trigger('click')
    await flushPromises()
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }))
    await wrapper.vm.$nextTick()
    expect(rows()).toEqual([])
  })
})
