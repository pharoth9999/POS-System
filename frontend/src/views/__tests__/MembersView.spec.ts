import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'

import { i18n } from '@/locales'
import { memberService } from '@/services/memberService'
import { useAuthStore } from '@/stores/authStore'
import { Role, type Member } from '@/types'
import MembersView from '@/views/MembersView.vue'

vi.mock('@/services/memberService', () => ({
  memberService: {
    list: vi.fn<typeof memberService.list>(),
    get: vi.fn<typeof memberService.get>(),
    create: vi.fn<typeof memberService.create>(),
    update: vi.fn<typeof memberService.update>(),
    remove: vi.fn<typeof memberService.remove>(),
  },
}))

const sampleMember: Member = {
  id: '1',
  code: 'MBR-00001',
  name: 'Sok Dara',
  phone: '012345678',
  levelId: '1',
  level: { id: '1', name: 'Silver', minTotalSpend: '10000.00', sortOrder: 1 },
  visitCount: 3,
  totalSpend: '12500.00',
  debtBalance: '0.00',
  createdBy: '1',
  createdAt: '2026-12-08T00:00:00.000Z',
}

describe('MembersView', () => {
  let wrapper: ReturnType<typeof mount<typeof MembersView>>

  async function mountView(role: Role, path = '/members') {
    const pinia = createPinia()
    setActivePinia(pinia)
    const auth = useAuthStore()
    auth.user = {
      id: '1',
      username: role === Role.ADMIN ? 'admin' : 'cashier',
      full_name: role,
      role,
    }
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/members', name: 'members', component: MembersView },
        { path: '/members/:id', name: 'memberDetail', component: { template: '<div />' } },
        { path: '/pos/members', name: 'posMembers', component: MembersView },
        { path: '/pos/members/:id', name: 'posMemberDetail', component: { template: '<div />' } },
      ],
    })
    await router.push(path)
    await router.isReady()

    wrapper = mount(MembersView, {
      global: { plugins: [pinia, i18n, router], stubs: { teleport: true } },
    })
    await flushPromises()
    return wrapper
  }

  beforeEach(() => {
    i18n.global.locale.value = 'en'
    vi.mocked(memberService.list).mockResolvedValue({
      items: [sampleMember],
      meta: { page: 1, limit: 10, total: 1, totalPages: 1 },
    })
  })

  afterEach(() => {
    wrapper?.unmount()
    vi.clearAllMocks()
  })

  it('fills the screen like the products table: the card stretches and only the rows scroll', async () => {
    await mountView(Role.ADMIN)
    expect(wrapper.get('section').classes()).toEqual(
      expect.arrayContaining(['flex', 'flex-col', 'h-page']),
    )
    const scroller = wrapper.get('table').element.parentElement!
    expect(scroller.className).toContain('flex-1')
    expect(scroller.className).toContain('overflow-auto')
  })

  it('loads and displays members, level badge, and allows a cashier to add a member', async () => {
    await mountView(Role.CASHIER, '/pos/members')

    expect(wrapper.text()).not.toContain('MBR-00001')
    expect(wrapper.text()).toContain('Sok Dara')
    expect(wrapper.text()).toContain('Silver')

    const addMemberButton = () =>
      wrapper.findAll('button').find((button) => button.text().includes(i18n.global.t('members.add')))!

    vi.mocked(memberService.create).mockResolvedValue({
      ...sampleMember,
      id: '2',
      code: 'MBR-00002',
      name: 'Chan Sophea',
      phone: '015998877',
      levelId: null,
      level: null,
    })

    await addMemberButton().trigger('click')
    const inputs = wrapper.findAll('input')
    await inputs[1]!.setValue('  Chan Sophea  ')
    await inputs[2]!.setValue('015998877')

    // Closing by clicking outside keeps the draft when reopened.
    await wrapper.get('.modal-backdrop').trigger('click')
    expect(wrapper.find('form').exists()).toBe(false)

    await addMemberButton().trigger('click')
    const reopenedInputs = wrapper.findAll('input')
    expect((reopenedInputs[1]!.element as HTMLInputElement).value).toBe('  Chan Sophea  ')
    expect((reopenedInputs[2]!.element as HTMLInputElement).value).toBe('015998877')
    expect(wrapper.get('form').text()).toContain('Clear all')
    expect(wrapper.get('form').text()).not.toContain('Cancel')

    await wrapper.get('form').trigger('submit')
    expect(memberService.create).not.toHaveBeenCalled()

    const yesButton = wrapper
      .findAll('[role="dialog"] button')
      .find((btn) => btn.text().trim() === 'Yes')!
    await yesButton.trigger('click')
    await flushPromises()

    expect(memberService.create).toHaveBeenCalledWith({
      name: 'Chan Sophea',
      phone: '015998877',
    })

    // After saving, reopening Add starts with an empty form.
    await addMemberButton().trigger('click')
    const afterSaveInputs = wrapper.findAll('input')
    expect((afterSaveInputs[1]!.element as HTMLInputElement).value).toBe('')
    expect((afterSaveInputs[2]!.element as HTMLInputElement).value).toBe('')
  })

  it('hides admin-only edit/delete actions from cashiers and blocks delete when member has debt', async () => {
    await mountView(Role.CASHIER, '/pos/members')
    // A cashier can only view: the eye or the name opens the details.
    const row = wrapper.get('tbody tr')
    expect(row.findAll('button').map((b) => b.attributes('aria-label'))).toEqual([
      'View details: Sok Dara',
    ])
    expect(row.get('a').attributes('href')).toBe('/pos/members/1')
    expect(row.get('a').text()).toContain('Sok Dara')

    wrapper.unmount()

    vi.mocked(memberService.list).mockResolvedValue({
      items: [
        { ...sampleMember, id: '2', name: 'Has Debt', debtBalance: '25.00' },
        { ...sampleMember, id: '3', name: 'No Debt', debtBalance: '0.00' },
      ],
      meta: { page: 1, limit: 10, total: 2, totalPages: 1 },
    })
    vi.mocked(memberService.remove).mockResolvedValue()

    await mountView(Role.ADMIN, '/members')
    const tableRows = wrapper.findAll('tbody tr')
    expect(tableRows[0]!.findAll('button').map((b) => b.attributes('aria-label'))).toEqual([
      'View details: Has Debt',
      'Edit: Has Debt',
      'Delete: Has Debt',
    ])

    const disabledDelete = tableRows[0]!.get('button[aria-label="Delete: Has Debt"]')
    expect(disabledDelete.attributes('disabled')).toBeDefined()
    expect(wrapper.get(`[id="${disabledDelete.attributes('aria-describedby')}"]`).text()).toBe('Cannot delete a member with unpaid debt.')

    const enabledDelete = tableRows[1]!.get('button[aria-label="Delete: No Debt"]')
    expect(enabledDelete.attributes('disabled')).toBeUndefined()
    await enabledDelete.trigger('click')

    const confirmBtn = wrapper
      .findAll('[role="dialog"] button')
      .find((btn) => btn.text().trim() === 'Delete member')!
    await confirmBtn.trigger('click')
    await flushPromises()

    expect(memberService.remove).toHaveBeenCalledWith('3')
  })

  it('sorts via the toolbar BaseSelect and translates Silver/Gold/Diamond in Khmer', async () => {
    vi.mocked(memberService.list).mockResolvedValue({
      items: [
        { ...sampleMember, id: '1', name: 'Bora', debtBalance: '10.00', level: { id: '1', name: 'Silver', minTotalSpend: '10000.00', sortOrder: 1 } },
        { ...sampleMember, id: '2', name: 'Ananda', debtBalance: '50.00', level: { id: '2', name: 'Gold', minTotalSpend: '50000.00', sortOrder: 2 } },
      ],
      meta: { page: 1, limit: 10, total: 2, totalPages: 1 },
    })

    await mountView(Role.ADMIN, '/members')
    await wrapper.get('[role="combobox"]').trigger('click')
    await wrapper.get('[role="option"][data-value="debtDesc"]').trigger('click')
    const sortedRows = wrapper.findAll('tbody tr')
    expect(sortedRows[0]!.text()).toContain('Ananda')
    expect(sortedRows[1]!.text()).toContain('Bora')

    i18n.global.locale.value = 'km'
    await flushPromises()
    expect(wrapper.text()).toContain('មាស')
    expect(wrapper.text()).toContain('ប្រាក់')
  })

  it('keeps a phone card\'s actions in a ⋮ menu', async () => {
    vi.mocked(memberService.list).mockResolvedValue({
      items: [{ ...sampleMember, id: '2', name: 'Has Debt', debtBalance: '25.00' }],
      meta: { page: 1, limit: 10, total: 1, totalPages: 1 },
    })
    await mountView(Role.ADMIN, '/members')
    await wrapper.get('button[aria-label="Actions for Has Debt"]').trigger('click')
    await flushPromises()
    const items = wrapper.findAll('[role="menuitem"]')
    expect(items.map((item) => item.attributes('data-action'))).toEqual(['view', 'edit', 'delete'])
    expect(items[2]!.attributes('disabled')).toBeDefined()
    expect(items[2]!.text()).toContain('Cannot delete a member with unpaid debt.')
    wrapper.unmount()
  })
})
