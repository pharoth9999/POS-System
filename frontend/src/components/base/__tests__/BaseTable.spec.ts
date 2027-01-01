import { mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it } from 'vitest'

import BaseTable from '@/components/base/BaseTable.vue'
import { i18n } from '@/locales'

const columns = [
  { key: 'name' as const, label: 'Name' },
  { key: 'price' as const, label: 'Price', align: 'right' as const },
]
const row = (id: string) => ({ id, name: `Product ${id}`, price: '1.00' })
const mountTable = (props: { rows: ReturnType<typeof row>[]; loading?: boolean }) =>
  mount(BaseTable<ReturnType<typeof row>>, {
    props: { columns, rowKey: 'id', ...props },
    global: { plugins: [i18n] },
  })
const skeletonRows = '[data-testid="skeleton-row"]'

describe('BaseTable', () => {
  beforeEach(() => {
    i18n.global.locale.value = 'en'
  })

  it('shows skeleton rows on the first load, not the empty text, and says so once', () => {
    const table = mountTable({ rows: [], loading: true })
    expect(table.findAll(skeletonRows)).toHaveLength(8)
    expect(table.get(skeletonRows).findAll('td')).toHaveLength(2)
    expect(table.text()).not.toContain('No data')
    expect(table.findAll('[role="status"]').map((status) => status.text())).toEqual(['Loading…'])
  })

  it('keeps the number of rows while another page loads', async () => {
    const table = mountTable({ rows: [row('1'), row('2'), row('3')], loading: true })
    expect(table.findAll(skeletonRows)).toHaveLength(3)

    await table.setProps({ loading: false })
    expect(table.find(skeletonRows).exists()).toBe(false)
    expect(table.text()).toContain('Product 3')
  })

  it('shows the empty text only once loaded', () => {
    expect(mountTable({ rows: [] }).text()).toContain('No data')
  })
})
