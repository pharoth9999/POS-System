import type {
  DemoStockInRequest,
  DemoStockItem,
  DemoStockLocation,
  DemoStockOutRequest,
  Paginated,
  ProductStock,
  ProductStockQuery,
  StockLevel,
  StockQuery,
} from '@/types'
import { addQuantity, quantityGreaterThan } from '@/utils/quantity'

import { api } from './api'

const DEMO_LOCATIONS: DemoStockLocation[] = [
  { id: 'demo-wh-a', code: 'WH_A', name: 'Warehouse A', nameKm: 'ឃ្លាំង A', description: 'Main warehouse · 248 products', descriptionKm: 'ឃ្លាំងធំ · ផលិតផល ២៤៨ មុខ', icon: 'warehouse' },
  { id: 'demo-wh-b', code: 'WH_B', name: 'Warehouse B', nameKm: 'ឃ្លាំង B', description: 'Distribution · 185 products', descriptionKm: 'មជ្ឈមណ្ឌលចែកចាយ · ផលិតផល ១៨៥ មុខ', icon: 'warehouse' },
  { id: 'demo-shop-c', code: 'SHOP_C', name: 'Shop C', nameKm: 'ហាង C', description: 'Retail shop · 142 products', descriptionKm: 'ហាងលក់រាយ · ផលិតផល ១៤២ មុខ', icon: 'shop' },
]

const DEMO_PRODUCTS: Array<Omit<DemoStockItem, 'quantity' | 'updatedAt'> & { balances: Record<string, string>; updatedAt: string }> = [
  { id: 'p1', code: 'SKU-ABC-001', nameEn: 'ABC Red', nameKm: 'ABC ក្រហម', categoryEn: 'Drinks', categoryKm: 'ភេសជ្ជៈ', unitEn: 'Piece', unitKm: 'ដុំ', buyPrice: '4.50', sellPrice: '5.50', lowStockAt: '20', balances: { 'demo-wh-a': '6240', 'demo-wh-b': '2480', 'demo-shop-c': '120' }, updatedAt: '2026-12-02T03:20:00Z', icon: '🥫' },
  { id: 'p2', code: 'SKU-HAN-002', nameEn: 'Hanuman', nameKm: 'ហនុមាន', categoryEn: 'Drinks', categoryKm: 'ភេសជ្ជៈ', unitEn: 'Piece', unitKm: 'ដុំ', buyPrice: '2.00', sellPrice: '2.50', lowStockAt: '20', balances: { 'demo-wh-a': '3840', 'demo-wh-b': '1350', 'demo-shop-c': '86' }, updatedAt: '2026-12-01T09:10:00Z', icon: '🧃' },
  { id: 'p3', code: 'SKU-002', nameEn: 'Coca-Cola 330ml', nameKm: 'កូកា-កូឡា ៣៣០មល', categoryEn: 'Drinks', categoryKm: 'ភេសជ្ជៈ', unitEn: 'Piece', unitKm: 'ដុំ', buyPrice: '1.80', sellPrice: '2.50', lowStockAt: '30', balances: { 'demo-wh-a': '2400', 'demo-wh-b': '980', 'demo-shop-c': '240' }, updatedAt: '2026-12-01T08:40:00Z', icon: '🥤' },
  { id: 'p4', code: 'SKU-001', nameEn: 'Drinking Water 1.5L', nameKm: 'ទឹកសុទ្ធ ១.៥ល', categoryEn: 'Drinks', categoryKm: 'ភេសជ្ជៈ', unitEn: 'Bottle', unitKm: 'ដប', buyPrice: '1.50', sellPrice: '2.00', lowStockAt: '50', balances: { 'demo-wh-a': '1860', 'demo-wh-b': '920', 'demo-shop-c': '700' }, updatedAt: '2026-11-30T10:00:00Z', icon: '💧' },
  { id: 'p5', code: 'SKU-004', nameEn: 'Soy Sauce 1L', nameKm: 'ទឹកស៊ីអ៊ីវ ១ល', categoryEn: 'Grocery', categoryKm: 'គ្រឿងទេស', unitEn: 'Bottle', unitKm: 'ដប', buyPrice: '6.50', sellPrice: '8.00', lowStockAt: '12', balances: { 'demo-wh-a': '425', 'demo-wh-b': '80', 'demo-shop-c': '0' }, updatedAt: '2026-12-02T01:12:00Z', icon: '🧴' },
  { id: 'p6', code: 'SKU-006', nameEn: 'Cooking Oil 946ml', nameKm: 'ប្រេងឆា ៩៤៦មល', categoryEn: 'Grocery', categoryKm: 'គ្រឿងទេស', unitEn: 'Bottle', unitKm: 'ដប', buyPrice: '7.00', sellPrice: '9.00', lowStockAt: '12', balances: { 'demo-wh-a': '142', 'demo-wh-b': '42', 'demo-shop-c': '10' }, updatedAt: '2026-12-01T06:15:00Z', icon: '🫒' },
  { id: 'p7', code: 'SKU-008', nameEn: 'Coca-Cola 1.5L', nameKm: 'កូកា-កូឡា ១.៥ល', categoryEn: 'Drinks', categoryKm: 'ភេសជ្ជៈ', unitEn: 'Bottle', unitKm: 'ដប', buyPrice: '3.00', sellPrice: '4.50', lowStockAt: '15', balances: { 'demo-wh-a': '98', 'demo-wh-b': '28', 'demo-shop-c': '9' }, updatedAt: '2026-12-02T04:00:00Z', icon: '🥤' },
]

/** backend: modules/stock/stock.controller.ts (reading: any logged-in user) */
export const stockService = {
  /** Balances with held and available amounts: ?location_id=&search=&page=&limit= */
  async levels(query: StockQuery = {}): Promise<Paginated<StockLevel>> {
    const { data } = await api.get<Paginated<StockLevel>>('/stock', { params: query })
    return data
  },

  /**
   * Every stock row at one location (all pages of 100, the API's maximum). For screens that
   * filter and count in the browser, like the transfer request page.
   */
  /** Products with their stock at one location (GET /stock/products), for the products page. */
  async products(query: ProductStockQuery): Promise<Paginated<ProductStock>> {
    const { data } = await api.get<Paginated<ProductStock>>('/stock/products', { params: query })
    return data
  },
  async allLevels(locationId: string): Promise<StockLevel[]> {
    const first = await this.levels({ location_id: locationId, page: 1, limit: 100 })
    const rest = await Promise.all(
      Array.from({ length: first.meta.totalPages - 1 }, (_, index) =>
        this.levels({ location_id: locationId, page: index + 2, limit: 100 }),
      ),
    )
    return [first, ...rest].flatMap((page) => page.items)
  },

  /** Local-only sample data for the stock management screen. */
  async demoLocations(): Promise<DemoStockLocation[]> {
    return DEMO_LOCATIONS
  },

  async demoLevels(locationId: string): Promise<DemoStockItem[]> {
    return DEMO_PRODUCTS.map(({ balances, updatedAt, ...product }) => ({
      ...product,
      quantity: balances[locationId] ?? '0',
      updatedAt,
    }))
  },

  async demoStockIn(request: DemoStockInRequest): Promise<void> {
    for (const line of request.lines) {
      const product = DEMO_PRODUCTS.find((item) => item.id === line.productId)
      if (!product) continue
      product.balances[request.locationId] = addQuantity(product.balances[request.locationId] ?? '0', line.quantity)
      product.updatedAt = new Date().toISOString()
    }
  },

  async demoStockOut(request: DemoStockOutRequest): Promise<void> {
    if (!request.reason.trim()) throw new Error('reason-required')
    const product = DEMO_PRODUCTS.find((item) => item.id === request.productId)
    if (!product) throw new Error('product-not-found')
    const balance = product.balances[request.locationId] ?? '0'
    if (quantityGreaterThan(request.quantity, balance)) throw new Error('insufficient-stock')
    product.balances[request.locationId] = addQuantity(balance, `-${request.quantity}`)
    product.updatedAt = new Date().toISOString()
  },
}
