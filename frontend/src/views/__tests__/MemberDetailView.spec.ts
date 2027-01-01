import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'

import BaseSelect from '@/components/base/BaseSelect.vue'
import { i18n } from '@/locales'
import { debtService } from '@/services/debtService'
import { memberService } from '@/services/memberService'
import { useAuthStore } from '@/stores/authStore'
import { Role, type MemberDetail } from '@/types'
import { printReceipt } from '@/utils/print'
import MemberDetailView from '@/views/MemberDetailView.vue'

vi.mock('@/services/debtService', () => ({
  debtService: { pay: vi.fn<(...args: unknown[]) => unknown>() },
}))
vi.mock('@/utils/print', () => ({ printReceipt: vi.fn<typeof printReceipt>() }))

vi.mock('@/services/memberService', () => ({
  memberService: {
    get: vi.fn<typeof memberService.get>(),
    update: vi.fn<typeof memberService.update>(),
    listLevels: vi.fn<typeof memberService.listLevels>(),
  },
}))
vi.mock('@/services/exchangeRateService', () => ({
  exchangeRateService: { current: vi.fn<() => Promise<{ rate: string }>>(async () => ({ rate: '4073' })) },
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
      global: {
        plugins: [pinia, i18n, router],
        stubs: { teleport: true, DebtPaymentReceiptPrint: true },
      },
    })
    await flushPromises()
    return wrapper
  }

  beforeEach(() => {
    i18n.global.locale.value = 'en'
    vi.mocked(memberService.get).mockResolvedValue(sampleDetail)
    vi.mocked(memberService.listLevels).mockResolvedValue([
      { id: '2', name: 'Gold', minTotalSpend: '500.00', sortOrder: 2 },
      { id: '3', name: 'Diamond', minTotalSpend: '2000.00', sortOrder: 3 },
    ])
  })

  afterEach(() => {
    wrapper?.unmount()
    vi.clearAllMocks()
  })

  it('moves along the row of figure cards with the arrows (phone)', async () => {
    await mountView()
    const previous = wrapper.get('button[aria-label="Previous"]')
    const next = wrapper.get('button[aria-label="Next"]')
    expect(previous.attributes('disabled')).toBeDefined()
    await next.trigger('click')
    await next.trigger('click')
    // The third card is the last.
    expect(next.attributes('disabled')).toBeDefined()
    expect(previous.attributes('disabled')).toBeUndefined()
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

  it('explains each figure, and offers Pay debt only when something is owed', async () => {
    await mountView(Role.CASHIER)
    const card = (name: string) => wrapper.get(`[data-testid="member-${name}"]`)
    expect(card('spend').text()).toContain('$787.50 more to reach Diamond')
    expect(card('visits').text()).toContain('Last purchase 27/11/2026')
    expect(card('debt').text()).toContain('325,840 ៛')
    expect(card('debt').text()).toContain('from 1 receipt')
    expect(card('debt').find('button').text()).toBe('Pay debt')
    wrapper.unmount()

    vi.mocked(memberService.get).mockResolvedValue({
      ...sampleDetail,
      totalSpend: '2500.00',
      level: { id: '3', name: 'Diamond', minTotalSpend: '2000.00', sortOrder: 3 },
      debtBalance: '0.00',
    })
    await mountView(Role.CASHIER)
    expect(card('spend').text()).toBe('Total spend$2,500.00')
    expect(card('debt').text()).toContain('Nothing owed')
    expect(card('debt').find('button').exists()).toBe(false)
  })

  it('picks the payment method and currency with buttons', async () => {
    await mountView(Role.CASHIER)
    await wrapper.get('[data-testid="member-debt"] button').trigger('click')
    await flushPromises()
    const choices = (name: string) => wrapper.get(`[role="group"][aria-label="${name}"]`)
    const pressed = (name: string) => choices(name).get('[aria-pressed="true"]').text()
    expect(pressed('Payment method')).toBe('Cash')
    expect(pressed('Payment currency')).toContain('USD')

    const amount = wrapper.get('#debt-payment-amount')
    await amount.setValue('10')
    await choices('Payment method').findAll('button')[1]!.trigger('click')
    await choices('Payment currency').findAll('button')[1]!.trigger('click')
    expect(pressed('Payment method')).toBe('KHQR')
    expect(pressed('Payment currency')).toContain('KHR')
    expect((amount.element as HTMLInputElement).value).toBe('')
    expect(wrapper.find('form select').exists()).toBe(false)
  })

  it('fills a quick amount and saves with or without printing', async () => {
    vi.mocked(debtService.pay).mockResolvedValue({} as never)
    await mountView(Role.CASHIER)
    const open = async () => {
      await wrapper.get('[data-testid="member-debt"] button').trigger('click')
      await flushPromises()
    }
    const press = async (label: string) => {
      await wrapper
        .findAll('form button')
        .find((button) => button.text() === label)!
        .trigger('click')
      await flushPromises()
    }

    await open()
    expect(wrapper.get('[data-testid="payment-total"]').text()).toContain('$80.00')
    const quick = wrapper.findAll('[data-testid="quick-amount"]')
    expect(quick.map((button) => button.text())).toEqual(['$10.00', '$20.00', '$50.00', '$80.00'])
    await press('$50.00')
    await press('Save without printing')
    expect(debtService.pay).toHaveBeenLastCalledWith('1', {
      method: 'CASH',
      currency: 'USD',
      amount: '50',
      note: undefined,
    })
    expect(printReceipt).not.toHaveBeenCalled()

    await open()
    await press('$80.00')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(printReceipt).toHaveBeenCalledWith('80mm')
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
