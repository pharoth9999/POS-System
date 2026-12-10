import { beforeEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/services/api'
import { stockService } from '@/services/stockService'
import type { ProductStock } from '@/types'

vi.mock('@/services/api', () => ({
  api: { get: vi.fn<(...args: unknown[]) => Promise<{ data: unknown }>>() },
}))

const page = (ids: string[], pageNo: number, totalPages: number) => ({
  data: {
    items: ids.map((id) => ({ id }) as ProductStock),
    meta: { page: pageNo, limit: 100, total: 150, totalPages },
  },
})

describe('stockService', () => {
  beforeEach(() => vi.resetAllMocks())

  it('allProducts loads every page of the products a location holds', async () => {
    vi.mocked(api.get).mockResolvedValueOnce(page(['p1', 'p2'], 1, 2))
    vi.mocked(api.get).mockResolvedValueOnce(page(['p3'], 2, 2))

    const products = await stockService.allProducts('2')

    expect(products.map((p) => p.id)).toEqual(['p1', 'p2', 'p3'])
    expect(vi.mocked(api.get).mock.calls).toEqual([
      ['/stock/products', { params: { locationId: '2', stocked: true, limit: 100, page: 1 } }],
      ['/stock/products', { params: { locationId: '2', stocked: true, limit: 100, page: 2 } }],
    ])
  })

  it('allProducts can ask for every active product instead, for Stock in', async () => {
    vi.mocked(api.get).mockResolvedValueOnce(page(['p1'], 1, 1))

    await stockService.allProducts('1', { isActive: true })

    expect(api.get).toHaveBeenCalledWith('/stock/products', {
      params: { locationId: '1', isActive: true, limit: 100, page: 1 },
    })
  })

  it('summary reads the per-location counts', async () => {
    const rows = [{ locationId: '1', products: 3, quantity: '6240.000' }]
    vi.mocked(api.get).mockResolvedValue({ data: rows })

    await expect(stockService.summary()).resolves.toEqual(rows)
    expect(api.get).toHaveBeenCalledWith('/stock/summary')
  })
})
