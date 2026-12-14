import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'

import BaseSelect from '@/components/base/BaseSelect.vue'
import { i18n } from '@/locales'
import { memberService } from '@/services/memberService'
import { useAuthStore } from '@/stores/authStore'
import { Role, type MemberDetail } from '@/types'
import MemberDetailView from '@/views/MemberDetailView.vue'

vi.mock('@/services/memberService', () => ({
  memberService: {
    get: vi.fn<typeof memberService.get>(),
    update: vi.fn<typeof memberService.update>(),
  },
}))

const sampleDetail: MemberDetail = {
  id: '1',
  code: 'MBR-00012',
  name: 'Sok Channa',
  phone: '012 345 678',
  levelId: '2',
  level: { id: '2', name: 'Gold', minTotalSpend: '500.00', sortOrder: 2 },
  visitCount: 34,
  totalSpend: '1212.50',
  debtBalance: '80.00',
  createdBy: '1',
  createdAt: '2026-05-12T00:00:00.000Z',
  sales: [
    {
      id: '101',
      receiptNo: 'INV-2026-0891',
      total: '80.00',
      paidAmount: '0.00',
      creditAmount: '80.00',
      status: 'COMPLETED',
      createdAt: '2026-11-27T10:00:00.000Z',
    },
    {
      id: '102',
      receiptNo: 'INV-2026-0854',
      total: '46.25',
      paidAmount: '46.25',
      creditAmount: '0.00',
      status: 'COMPLETED',
      createdAt: '2026-11-19T10:00:00.000Z',
    },
  ],
  debtPayments: [
    {
      id: '201',
      method: 'KHQR',
      currency: 'USD',
      amount: '50.00',
      amountUsd: '50.00',
      note: 'Partial payment',
      createdAt: '2026-11-28T09:00:00.000Z',
    },
  ],
}

describe('MemberDetailView', () => {
  let wrapper: ReturnType<typeof mount<typeof MemberDetailView>>

  async function mountView(role: Role = Role.ADMIN) {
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
        { path: '/members', name: 'members', component: { template: '<div />' } },
        { path: '/members/:id', name: 'memberDetail', component: MemberDetailView },
        { path: '/pos/members', name: 'posMembers', component: { template: '<div />' } },
        { path: '/pos/members/:id', name: 'posMemberDetail', component: MemberDetailView },
      ],
    })
    await router.push('/members/1')
    await router.isReady()

    wrapper = mount(MemberDetailView, {
      global: { plugins: [pinia, i18n, router], stubs: { teleport: true } },
    })
    await flushPromises()
    return wrapper
  }

  beforeEach(() => {
    i18n.global.locale.value = 'en'
    vi.mocked(memberService.get).mockResolvedValue(sampleDetail)
  })

  afterEach(() => {
    wrapper?.unmount()
    vi.clearAllMocks()
  })

  it('displays summary cards, switches history tabs, and filters sales by receipt and status', async () => {
    await mountView(Role.CASHIER)

    expect(wrapper.text()).toContain('Sok Channa')
    expect(wrapper.text()).toContain('MBR-00012')
    expect(wrapper.text()).toContain('34')
    expect(wrapper.text()).toContain('INV-2026-0891')
    expect(wrapper.text()).toContain('INV-2026-0854')
    expect(wrapper.findAll('button').some((b) => b.text() === 'Edit')).toBe(false)

    // Filter by status = CREDIT
    const statusSelect = wrapper.findComponent(BaseSelect)
    await statusSelect.setValue('CREDIT')
    await flushPromises()
    expect(wrapper.text()).toContain('INV-2026-0891')
    expect(wrapper.text()).not.toContain('INV-2026-0854')

    // Switch to Debt payments tab
    const tabs = wrapper.findAll('[role="tab"]')
    await tabs[1]!.trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('KHQR')
    expect(wrapper.text()).toContain('Partial payment')
  })

  it('lets an ADMIN edit member name and phone from the detail header', async () => {
    await mountView(Role.ADMIN)

    const editButton = wrapper.findAll('button').find((b) => b.text() === 'Edit')
    expect(editButton).toBeDefined()
    await editButton!.trigger('click')
    await flushPromises()

    vi.mocked(memberService.update).mockResolvedValue({
      ...sampleDetail,
      name: 'Sok Channa Updated',
    })
    vi.mocked(memberService.get).mockResolvedValueOnce({
      ...sampleDetail,
      name: 'Sok Channa Updated',
    })

    const modalInputs = wrapper.findAll('form input')
    await modalInputs[0]!.setValue('Sok Channa Updated')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(memberService.update).toHaveBeenCalledWith('1', {
      name: 'Sok Channa Updated',
      phone: '012 345 678',
    })
    expect(wrapper.text()).toContain('Sok Channa Updated')
  })
})
