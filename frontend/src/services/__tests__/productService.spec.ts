import { beforeEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/services/api'
import { productService } from '@/services/productService'
import type { CreateProductRequest, Product } from '@/types'

vi.mock('@/services/api', () => ({
  api: {
    get: vi.fn<(...args: unknown[]) => Promise<{ data: unknown }>>(),
    post: vi.fn<(...args: unknown[]) => Promise<{ data: unknown }>>(),
    patch: vi.fn<(...args: unknown[]) => Promise<{ data: unknown }>>(),
  },
}))

const product = { id: 'p1', code: 'SKU-1' } as Product

describe('productService', () => {
  beforeEach(() => vi.resetAllMocks())

  it('lists products with pagination, search, and category filters', async () => {
    const response = { items: [product], meta: { page: 1, limit: 20, total: 1, totalPages: 1 } }
    vi.mocked(api.get).mockResolvedValue({ data: response })

    await expect(productService.list({ page: 1, limit: 20, search: 'rice', categoryId: 'c1' }))
      .resolves.toEqual(response)
    expect(api.get).toHaveBeenCalledWith('/products', {
      params: { page: 1, limit: 20, search: 'rice', categoryId: 'c1' },
    })
  })

  it('creates and updates products using the matching routes', async () => {
    const body: CreateProductRequest = {
      code: 'SKU-1', nameKm: 'Rice', categoryId: 'c1', unitId: 'u1',
      buyPrice: '1.00', sellPrice: '1.50',
    }
    vi.mocked(api.post).mockResolvedValue({ data: product })
    vi.mocked(api.patch).mockResolvedValue({ data: product })

    await expect(productService.create(body)).resolves.toEqual(product)
    await expect(productService.update('p1', { sellPrice: '2.00' })).resolves.toEqual(product)
    expect(api.post).toHaveBeenCalledWith('/products', body)
    expect(api.patch).toHaveBeenCalledWith('/products/p1', { sellPrice: '2.00' })
  })

  it('deactivates a product through the active endpoint', async () => {
    vi.mocked(api.patch).mockResolvedValue({ data: product })

    await expect(productService.setActive('p1', { isActive: false })).resolves.toEqual(product)
    expect(api.patch).toHaveBeenCalledWith('/products/p1/active', { isActive: false })
  })
})
