import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it } from 'vitest'

import ReceiptPrint from '@/components/receipt/ReceiptPrint.vue'
import { i18n } from '@/locales'
import type { Receipt } from '@/types'

const RECEIPT: Receipt = {
  number: 'R-0001',
  issuedAt: '2026-12-11T07:32:00.000Z',
  shopName: 'Shop C',
  cashierName: 'Dara',
  lines: [{ name: 'Baby Fan', quantity: '1', unitPrice: '15.00', lineTotal: '15.00' }],
  subtotal: '15.00',
  discountPercent: '0',
  discountAmount: '0.00',
  total: '15.00',
  totalKhr: '61500',
  payments: [{ direction: 'IN', currency: 'USD', amount: '15.00' }],
  creditAmount: '0.00',
  isCredit: false,
}

function render(receipt: Receipt, locale: 'en' | 'km' = 'en') {
  i18n.global.locale.value = locale
  return mount(ReceiptPrint, {
    props: { receipt },
    global: {
      plugins: [i18n],
      stubs: { teleport: { template: '<div><slot /></div>' } },
    },
  })
}

describe('ReceiptPrint', () => {
  beforeEach(() => setActivePinia(createPinia()))

  it('names a buyer who is not a member as General (ទូទៅ)', () => {
    expect(render(RECEIPT).get('dl').text()).toContain('CustomerGeneral')
    expect(render(RECEIPT, 'km').get('dl').text()).toContain('អតិថិជនទូទៅ')
  })

  it('names the member when the sale has one', () => {
    const text = render({ ...RECEIPT, memberName: 'Sok Dara' }).get('dl').text()
    expect(text).toContain('MemberSok Dara')
    expect(text).not.toContain('General')
  })

  it('prints the thermal item columns and both currency totals', () => {
    const wrapper = render(RECEIPT)

    expect(wrapper.findAll('thead th').map(cell => cell.text())).toEqual(['#', 'Item', 'Qty', 'Amount'])
    expect(wrapper.text()).toContain('$15.00')
    expect(wrapper.text()).toContain('៛61,500')
    expect(wrapper.text()).toContain('Paid')
    expect(wrapper.find('.receipt-title').exists()).toBe(true)
  })

  it('prints change and outstanding credit from the sale', () => {
    const wrapper = render({
      ...RECEIPT,
      payments: [
        { direction: 'IN', currency: 'USD', amount: '20.00' },
        { direction: 'CHANGE', currency: 'USD', amount: '5.00' },
      ],
      creditAmount: '3.00',
      isCredit: true,
    })

    expect(wrapper.text()).toContain('Change$5.00')
    expect(wrapper.text()).toContain('Credit sale (unpaid)$3.00')
  })
})
