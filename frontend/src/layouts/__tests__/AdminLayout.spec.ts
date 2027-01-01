import { mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { beforeEach, describe, expect, it } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'

import AdminLayout from '@/layouts/AdminLayout.vue'
import { i18n } from '@/locales'

const PAGES = [
  'dashboard',
  'salesHistory',
  'reports',
  'products',
  'categories',
  'units',
  'suppliers',
  'stock',
  'transfers',
  'members',
  'users',
  'activity',
  'settings',
  'pos',
]

async function mountAt(path: string) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      {
        path: '/',
        component: AdminLayout,
        children: PAGES.map((name) => ({ path: name, name, component: { template: '<div />' } })),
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
        plugins: [router, i18n, createPinia()],
        stubs: { LanguageSwitcher: true, UserMenu: true },
      },
    },
  )
  return { wrapper, router }
}

const groupButton = (wrapper: Awaited<ReturnType<typeof mountAt>>['wrapper']) =>
  wrapper.get('button[aria-controls="nav-group-catalog"]')
const groupList = (wrapper: Awaited<ReturnType<typeof mountAt>>['wrapper']) =>
  wrapper.get('#nav-group-catalog')
/** v-show hides with an inline style (isVisible() is unreliable when not attached to the document). */
const listShown = (wrapper: Awaited<ReturnType<typeof mountAt>>['wrapper']) =>
  !groupList(wrapper).attributes('style')?.includes('display: none')

describe('AdminLayout sidebar', () => {
  it('puts products, categories and units under a closed Catalog group', async () => {
    const { wrapper } = await mountAt('/dashboard')

    expect(groupButton(wrapper).text()).toBe('Catalog')
    expect(groupButton(wrapper).attributes('aria-expanded')).toBe('false')
    expect(listShown(wrapper)).toBe(false)
    expect(
      groupList(wrapper)
        .findAll('a')
        .map((a) => a.text()),
    ).toEqual(['Products', 'Categories', 'Units', 'Suppliers'])
  })

  it('has an Activity item under Users that highlights on its page', async () => {
    const { wrapper } = await mountAt('/activity')
    const labels = wrapper.findAll('nav a').map((a) => a.text())
    expect(labels.indexOf('Activity')).toBe(labels.indexOf('Users') + 1)
    const link = wrapper.findAll('nav a').find((a) => a.text() === 'Activity')!
    expect(link.attributes('aria-current')).toBe('page')
  })

  it('has a Sales history item under Dashboard that highlights on its page', async () => {
    const { wrapper } = await mountAt('/salesHistory')
    const labels = wrapper.findAll('nav a').map((a) => a.text())
    expect(labels.indexOf('Sales history')).toBe(labels.indexOf('Dashboard') + 1)
    const link = wrapper.findAll('nav a').find((a) => a.text() === 'Sales history')!
    expect(link.attributes('aria-current')).toBe('page')
  })

  it('has no Reports item: reports open from the Dashboard', async () => {
    const { wrapper } = await mountAt('/dashboard')
    const labels = wrapper.get('[data-testid="sidebar"]').findAll('a').map((a) => a.text())
    expect(labels).toContain('Dashboard')
    expect(labels).not.toContain('Reports')
  })

  it('opens and closes the group on click', async () => {
    const { wrapper } = await mountAt('/dashboard')

    await groupButton(wrapper).trigger('click')
    expect(groupButton(wrapper).attributes('aria-expanded')).toBe('true')
    expect(listShown(wrapper)).toBe(true)

    await groupButton(wrapper).trigger('click')
    expect(listShown(wrapper)).toBe(false)
  })

  it('starts open on a catalog page and highlights that page', async () => {
    const { wrapper } = await mountAt('/units')

    expect(groupButton(wrapper).attributes('aria-expanded')).toBe('true')
    const units = groupList(wrapper)
      .findAll('a')
      .find((a) => a.text() === 'Units')
    expect(units?.classes()).toContain('!bg-brand-50')
    expect(wrapper.text()).toContain('Units')
  })

  it('opens the group when you navigate into it', async () => {
    const { wrapper, router } = await mountAt('/stock')
    expect(groupButton(wrapper).attributes('aria-expanded')).toBe('false')

    await router.push('/categories')
    await wrapper.vm.$nextTick()
    expect(groupButton(wrapper).attributes('aria-expanded')).toBe('true')
  })
})

describe('AdminLayout collapsed sidebar', () => {
  beforeEach(() => localStorage.clear())

  const sidebar = (wrapper: Awaited<ReturnType<typeof mountAt>>['wrapper']) =>
    wrapper.get('[data-testid="sidebar"]')
  const toggle = (wrapper: Awaited<ReturnType<typeof mountAt>>['wrapper']) =>
    wrapper.get('[data-testid="sidebar-toggle"]')

  it('closes to icons only, keeps the names for screen readers and hover, and opens again', async () => {
    const { wrapper } = await mountAt('/stock')
    expect(sidebar(wrapper).attributes('data-collapsed')).toBe('false')
    expect(toggle(wrapper).attributes('aria-label')).toBe('Collapse sidebar')

    await toggle(wrapper).trigger('click')

    expect(sidebar(wrapper).attributes('data-collapsed')).toBe('true')
    expect(sidebar(wrapper).classes()).toContain('lg:w-18')
    expect(toggle(wrapper).attributes('aria-label')).toBe('Expand sidebar')
    const stock = wrapper.findAll('nav a').find((a) => a.text() === 'Stock')
    expect(stock?.attributes('title')).toBe('Stock')
    expect(stock?.get('span').classes()).toContain('lg:sr-only')
    expect(groupList(wrapper).classes()).toContain('lg:hidden')

    await toggle(wrapper).trigger('click')
    expect(sidebar(wrapper).attributes('data-collapsed')).toBe('false')
    expect(stock?.attributes('title')).toBeUndefined()
  })

  it('remembers the choice after a reload', async () => {
    const first = await mountAt('/stock')
    await toggle(first.wrapper).trigger('click')
    expect(localStorage.getItem('pos.sidebarCollapsed')).toBe('true')
    first.wrapper.unmount()

    const { wrapper } = await mountAt('/dashboard')
    expect(sidebar(wrapper).attributes('data-collapsed')).toBe('true')
  })

  it('opens the sidebar and the Catalog group when Catalog is clicked while closed', async () => {
    localStorage.setItem('pos.sidebarCollapsed', 'true')
    const { wrapper } = await mountAt('/dashboard')

    await groupButton(wrapper).trigger('click')

    expect(sidebar(wrapper).attributes('data-collapsed')).toBe('false')
    expect(groupButton(wrapper).attributes('aria-expanded')).toBe('true')
    expect(listShown(wrapper)).toBe(true)
  })

  it('highlights Catalog while closed when you are on one of its pages', async () => {
    localStorage.setItem('pos.sidebarCollapsed', 'true')
    const { wrapper } = await mountAt('/products')

    expect(groupButton(wrapper).classes()).toContain('lg:bg-brand-50')
  })
})
