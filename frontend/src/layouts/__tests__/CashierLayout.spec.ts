import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'

import CashierLayout from '@/layouts/CashierLayout.vue'
import { i18n } from '@/locales'
import { useAuthStore } from '@/stores/authStore'
import type { AuthUser } from '@/types'

const page = { template: '<div />' }

async function mountAt(path: string, role: 'ADMIN' | 'CASHIER' = 'CASHIER') {
  const pinia = createPinia()
  setActivePinia(pinia)
  useAuthStore().user = { id: '1', username: 'u', role } as AuthUser
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', name: 'dashboard', component: page },
      {
        path: '/pos',
        component: CashierLayout,
        children: [
          { path: '', name: 'pos', component: page },
          { path: 'sales', name: 'posSales', component: page },
          { path: 'stock', name: 'posStock', component: page },
          { path: 'transfers', name: 'posTransfers', component: page },
          {
            path: 'transfers/new',
            name: 'posTransferNew',
            component: page,
            meta: { nav: 'posTransfers' },
          },
          { path: 'members', name: 'posMembers', component: page },
          { path: 'settings', name: 'posSettings', component: page },
        ],
      },
    ],
  })
  await router.push(path)
  await router.isReady()
  i18n.global.locale.value = 'en'
  const wrapper = mount(
    { template: '<RouterView />' },
    {
      global: {
        plugins: [router, i18n, pinia],
        stubs: { LanguageSwitcher: true, UserMenu: true },
      },
    },
  )
  return wrapper
}

type Wrapper = Awaited<ReturnType<typeof mountAt>>
const navLinks = (wrapper: Wrapper) => wrapper.findAll('nav a')
const link = (wrapper: Wrapper, label: string) => navLinks(wrapper).find((a) => a.text() === label)

describe('CashierLayout sidebar', () => {
  beforeEach(() => localStorage.clear())

  it('shows the cashier links with icons and highlights the current page', async () => {
    const wrapper = await mountAt('/pos')

    expect(navLinks(wrapper).map((a) => a.text())).toEqual([
      'Sell',
      'Sales history',
      'Stock',
      'Transfers',
      'Members',
      'Settings',
    ])
    expect(navLinks(wrapper).every((a) => a.find('svg').exists())).toBe(true)
    expect(link(wrapper, 'Sell')?.classes()).toContain('!bg-brand-50')
    expect(link(wrapper, 'Transfers')?.classes()).not.toContain('!bg-brand-50')
    expect(wrapper.get('header h1').text()).toBe('Sell')
    expect(wrapper.get('header').text()).toContain('Sell')
  })

  it('links to Settings and highlights it when open', async () => {
    const wrapper = await mountAt('/pos/settings')
    expect(link(wrapper, 'Settings')?.attributes('href')).toBe('/pos/settings')
    expect(link(wrapper, 'Settings')?.classes()).toContain('!bg-brand-50')
    expect(wrapper.get('header').text()).toContain('Settings')
  })

  it('keeps Transfers highlighted on the request page', async () => {
    const wrapper = await mountAt('/pos/transfers/new')

    expect(link(wrapper, 'Transfers')?.classes()).toContain('!bg-brand-50')
    expect(link(wrapper, 'Sell')?.classes()).not.toContain('!bg-brand-50')
    expect(wrapper.get('header').text()).toContain('Transfers')
  })

  it('shows the Back office button only to an admin', async () => {
    const cashier = await mountAt('/pos')
    expect(cashier.text()).not.toContain('Back office')
    cashier.unmount()

    const admin = await mountAt('/pos', 'ADMIN')
    expect(admin.text()).toContain('Back office')
  })

  it('gives a cashier the account menu, like an admin', async () => {
    const cashier = await mountAt('/pos')
    expect(cashier.find('header user-menu-stub').exists()).toBe(true)
    cashier.unmount()

    const admin = await mountAt('/pos', 'ADMIN')
    expect(admin.find('header user-menu-stub').exists()).toBe(true)
  })

  it('has Log out at the bottom of the sidebar', async () => {
    const wrapper = await mountAt('/pos')
    const buttons = wrapper.get('[data-testid="sidebar"]').findAll('button')
    expect(buttons.some((b) => b.text() === 'Log out')).toBe(true)
  })

  it('closes to icons only and shares the choice with the back office', async () => {
    const wrapper = await mountAt('/pos')

    await wrapper.get('[data-testid="sidebar-toggle"]').trigger('click')

    expect(wrapper.get('[data-testid="sidebar"]').attributes('data-collapsed')).toBe('true')
    expect(link(wrapper, 'Members')?.attributes('title')).toBe('Members')
    expect(link(wrapper, 'Members')?.get('span').classes()).toContain('lg:sr-only')
    expect(localStorage.getItem('pos.sidebarCollapsed')).toBe('true')
  })
})
