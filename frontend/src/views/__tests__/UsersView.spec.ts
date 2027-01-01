import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import BasePagination from '@/components/base/BasePagination.vue'
import BaseSelect from '@/components/base/BaseSelect.vue'
import { i18n } from '@/locales'
import { userService } from '@/services/userService'
import { useAuthStore } from '@/stores/authStore'
import { Role, type User } from '@/types'
import UsersView from '@/views/UsersView.vue'

vi.mock('@/services/userService', () => ({
  userService: {
    list: vi.fn<typeof userService.list>(),
    create: vi.fn<typeof userService.create>(),
    update: vi.fn<typeof userService.update>(),
    resetPassword: vi.fn<typeof userService.resetPassword>(),
    setActive: vi.fn<typeof userService.setActive>(),
    remove: vi.fn<typeof userService.remove>(),
  },
}))

const sampleUsers: User[] = [
  {
    id: '1',
    username: 'zoe',
    fullName: 'Zoe Inactive',
    role: Role.CASHIER,
    isActive: false,
    deactivatedAt: '2026-11-01T00:00:00.000Z',
    lastLoginAt: null,
    createdAt: '2026-10-01T00:00:00.000Z',
    updatedAt: '2026-11-01T00:00:00.000Z',
  },
  {
    id: '2',
    username: 'alex',
    fullName: 'Alex Active',
    role: Role.ADMIN,
    isActive: true,
    deactivatedAt: null,
    lastLoginAt: '2026-12-08T10:00:00.000Z',
    createdAt: '2026-10-02T00:00:00.000Z',
    updatedAt: '2026-12-08T10:00:00.000Z',
  },
]

describe('UsersView', () => {
  let wrapper: ReturnType<typeof mount<typeof UsersView>>

  async function mountView() {
    const pinia = createPinia()
    setActivePinia(pinia)
    const auth = useAuthStore()
    auth.user = {
      id: '2',
      username: 'alex',
      full_name: 'Alex Active',
      role: Role.ADMIN,
    }

    wrapper = mount(UsersView, {
      global: {
        plugins: [pinia, i18n],
        stubs: {
          teleport: true,
          RouterLink: { props: ['to'], template: '<a :data-to="JSON.stringify(to)"><slot /></a>' },
        },
      },
    })
    await flushPromises()
    return wrapper
  }

  beforeEach(() => {
    i18n.global.locale.value = 'en'
    vi.mocked(userService.list).mockResolvedValue({
      items: sampleUsers,
      meta: { page: 1, limit: 10, total: 12, totalPages: 2 },
    })
  })

  afterEach(() => {
    wrapper?.unmount()
    vi.clearAllMocks()
  })

  it('fills the screen like the products table: the card stretches and only the rows scroll', async () => {
    await mountView()
    expect(wrapper.get('section').classes()).toEqual(
      expect.arrayContaining(['flex', 'flex-col', 'h-page']),
    )
    const scroller = wrapper.get('table').element.parentElement!
    expect(scroller.className).toContain('flex-1')
    expect(scroller.className).toContain('overflow-auto')
  })

  it('uses icon buttons for edit, reset password and delete, and the status pill to (de)activate', async () => {
    vi.mocked(userService.setActive).mockResolvedValue({ ...sampleUsers[0]!, isActive: true })
    await mountView()
    const button = (label: string) => wrapper.get(`tbody button[aria-label="${label}"]`)

    // Your own active account: no deactivate, and no delete while it's active.
    expect(button('Edit: Alex Active').attributes('disabled')).toBeUndefined()
    expect(button('Reset password: Alex Active').attributes('disabled')).toBeUndefined()
    expect(wrapper.find('tbody button[aria-label^="Deactivate account"]').exists()).toBe(false)
    expect(button('Deactivate: Alex Active').attributes('disabled')).toBeDefined()
    expect(wrapper.find('tbody button[aria-label="Delete: Alex Active"]').exists()).toBe(false)

    // An inactive user deactivated over 10 days ago: Activate and Delete are open.
    expect(button('Delete: Zoe Inactive').attributes('disabled')).toBeUndefined()
    await button('Activate: Zoe Inactive').trigger('click')
    await flushPromises()
    expect(userService.setActive).toHaveBeenCalledWith('1', { isActive: true })
  })

  it("keeps a phone card's actions in a ⋮ menu", async () => {
    await mountView()
    await wrapper.get('button[aria-label="Actions for Alex Active"]').trigger('click')
    await flushPromises()
    // An active user has no delete: it opens only after deactivating.
    const actions = wrapper.findAll('[role="menuitem"]').map((item) => item.attributes('data-action'))
    expect(actions).toEqual(['edit', 'reset'])
  })

  it('shows the count as "Total • N users"', async () => {
    await mountView()
    expect(wrapper.text()).toContain('Total • 12 users')
  })

  it('renders roles as status-style pills', async () => {
    await mountView()

    const roleBadge = wrapper
      .findAll('tbody tr span')
      .find((span) => span.text() === i18n.global.t('roles.CASHIER'))

    expect(roleBadge?.classes()).toEqual(
      expect.arrayContaining(['min-w-24', 'rounded-full', 'bg-slate-100']),
    )
    expect(roleBadge?.classes()).not.toContain('border')
  })

  it('sorts users via the toolbar BaseSelect without clickable column headers', async () => {
    await mountView()

    expect(wrapper.findAll('thead th button')).toHaveLength(0)

    const initialRows = wrapper.findAll('tbody tr').map((row) => row.text())
    expect(initialRows[0]).toContain('Zoe Inactive')
    expect(initialRows[1]).toContain('Alex Active')

    const sortSelect = wrapper.findComponent(BaseSelect)
    await sortSelect.setValue('nameAsc')
    await flushPromises()

    const sortedRows = wrapper.findAll('tbody tr').map((row) => row.text())
    expect(sortedRows[0]).toContain('Alex Active')
    expect(sortedRows[1]).toContain('Zoe Inactive')
  })

  it('picks the role in the user dialog with the BaseSelect dropdown', async () => {
    await mountView()

    const addButton = wrapper.findAll('button').find((b) => b.text().includes('Add user'))
    await addButton!.trigger('click')
    await flushPromises()

    const form = wrapper.find('form')
    expect(form.find('select').exists()).toBe(false)
    const roleSelect = form.findComponent(BaseSelect)
    expect(roleSelect.props('label')).toBe(i18n.global.t('users.role'))
    expect(roleSelect.props('modelValue')).toBe(Role.CASHIER)

    await roleSelect.find('[role="combobox"]').trigger('click')
    await roleSelect.find(`[role="option"][data-value="${Role.ADMIN}"]`).trigger('click')

    expect(roleSelect.props('modelValue')).toBe(Role.ADMIN)
    expect(roleSelect.find('[role="combobox"]').text()).toContain(i18n.global.t('roles.ADMIN'))
  })

  it('renders BasePagination in the footer and loads requested page and limit', async () => {
    await mountView()

    expect(userService.list).toHaveBeenCalledWith({ page: 1, limit: 10 })

    const pagination = wrapper.findComponent(BasePagination)
    expect(pagination.exists()).toBe(true)

    vi.mocked(userService.list).mockResolvedValueOnce({
      items: [sampleUsers[1]!],
      meta: { page: 2, limit: 10, total: 12, totalPages: 2 },
    })
    pagination.vm.$emit('update:page', 2)
    await flushPromises()
    expect(userService.list).toHaveBeenLastCalledWith({ page: 2, limit: 10 })

    vi.mocked(userService.list).mockResolvedValueOnce({
      items: sampleUsers,
      meta: { page: 1, limit: 20, total: 12, totalPages: 1 },
    })
    pagination.vm.$emit('update:limit', 20)
    await flushPromises()
    expect(userService.list).toHaveBeenLastCalledWith({ page: 1, limit: 20 })
  })
})
