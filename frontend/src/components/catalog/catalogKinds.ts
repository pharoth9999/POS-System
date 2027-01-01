import type { CatalogEntryValues } from '@/components/catalog/CatalogEntryForm.vue'
import type { SupplierValues } from '@/components/catalog/SupplierForm.vue'
import { categoryService } from '@/services/categoryService'
import { supplierService } from '@/services/supplierService'
import { unitService } from '@/services/unitService'
import type { Paginated, PaginationQuery } from '@/types'

export type CatalogKind = 'categories' | 'units' | 'suppliers'
export type CatalogValues = CatalogEntryValues | SupplierValues

/** A row of any kind: categories and units have two names, suppliers a code and a name. */
export interface CatalogRow {
  id: string
  isActive: boolean
  nameKm?: string
  nameEn?: string | null
  code?: string
  name?: string
  /** What uses the entry; Delete is only possible at 0. */
  productCount?: number
  purchaseCount?: number
}

interface CatalogService {
  list(query: PaginationQuery & { isActive?: boolean }): Promise<Paginated<CatalogRow>>
  create(values: CatalogValues): Promise<unknown>
  update(id: string, values: CatalogValues): Promise<unknown>
  setActive(id: string, body: { isActive: boolean }): Promise<unknown>
  remove(id: string): Promise<void>
}

interface CatalogConfig {
  service: CatalogService
  /** The data columns, with their label keys. */
  columns: { key: 'nameKm' | 'nameEn' | 'code' | 'name'; label: string }[]
  /** Locale keys. */
  text: Record<
    'add' | 'edit' | 'searchLabel' | 'search' | 'duplicate' | 'invalid' | 'deleteBlocked' | 'inUse',
    string
  >
}

const NAMES: CatalogConfig['columns'] = [
  { key: 'nameKm', label: 'catalog.nameKm' },
  { key: 'nameEn', label: 'catalog.nameEn' },
]
const CATALOG_TEXT = {
  searchLabel: 'catalog.search',
  search: 'catalog.searchPlaceholder',
  duplicate: 'catalog.duplicate',
  invalid: 'catalog.invalid',
  deleteBlocked: 'catalog.deleteBlocked',
  inUse: 'catalog.inUse',
}

/** What differs between the Categories, Units and Suppliers pages (CatalogManagement). */
export const CATALOG_KINDS: Record<CatalogKind, CatalogConfig> = {
  categories: {
    service: {
      ...categoryService,
      update: (id, values) => categoryService.update(id, values as CatalogEntryValues),
    },
    columns: NAMES,
    text: { ...CATALOG_TEXT, add: 'catalog.categories.add', edit: 'catalog.categories.edit' },
  },
  units: {
    service: {
      ...unitService,
      update: (id, values) => unitService.update(id, values as CatalogEntryValues),
    },
    columns: NAMES,
    text: { ...CATALOG_TEXT, add: 'catalog.units.add', edit: 'catalog.units.edit' },
  },
  suppliers: {
    service: {
      list: (query) => supplierService.list(query),
      create: (values) => supplierService.create(values as SupplierValues),
      update: (id, values) => supplierService.update(id, values as SupplierValues),
      setActive: (id, body) => supplierService.update(id, body),
      remove: (id) => supplierService.remove(id),
    },
    columns: [
      { key: 'code', label: 'suppliers.code' },
      { key: 'name', label: 'suppliers.name' },
    ],
    text: {
      add: 'suppliers.add',
      edit: 'suppliers.edit',
      searchLabel: 'suppliers.searchPlaceholder',
      search: 'suppliers.searchPlaceholder',
      duplicate: 'suppliers.duplicate',
      invalid: 'suppliers.invalid',
      deleteBlocked: 'suppliers.deleteBlocked',
      inUse: 'suppliers.inUse',
    },
  },
}
