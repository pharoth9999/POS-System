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

  it('links each name to that user\'s detail page', async () => {
    await mountView()
    const links = wrapper.findAll('[data-testid="user-link"]')
    expect(links).toHaveLength(sampleUsers.length)
    const zoe = links.find((link) => link.text().includes('Zoe Inactive'))!
    expect(JSON.parse(zoe.attributes('data-to')!)).toEqual({ name: 'userDetail', params: { id: '1' } })
    expect(zoe.attributes('aria-label')).toBe('Open Zoe Inactive')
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
