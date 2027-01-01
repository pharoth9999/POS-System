import { ref } from 'vue'
import { useI18n } from 'vue-i18n'

import { categoryService } from '@/services/categoryService'
import { locationService } from '@/services/locationService'
import { supplierService } from '@/services/supplierService'
import { unitService } from '@/services/unitService'
import { useSettingsStore } from '@/stores/settingsStore'
import type { AuditEntry } from '@/types'
import { auditValue, humanize } from '@/utils/audit'
import { formatDate } from '@/utils/formatDate'
import { formatMoney } from '@/utils/formatMoney'
import { fetchAllPages } from '@/utils/pagination'

interface Named {
  id: string
  name?: string
  nameKm?: string
  nameEn?: string | null
}
type Lookup = 'locations' | 'categories' | 'units' | 'suppliers'

/** Which list names the id stored in a field. */
const LOOKUP_OF: Record<string, Lookup> = {
  locationId: 'locations',
  categoryId: 'categories',
  unitId: 'units',
  miniUnitId: 'units',
  supplierId: 'suppliers',
}

/**
 * The words for an audit entry in the current language: its action, record, fields and values.
 * The log stores ids, so call `loadNames()` once to show names ("Warehouse A" instead of "#1").
 */
export function useAuditText() {
  const { t, te } = useI18n()
  const settings = useSettingsStore()
  const names = ref<Record<Lookup, Map<string, Named>>>({
    locations: new Map(),
    categories: new Map(),
    units: new Map(),
    suppliers: new Map(),
  })

  async function loadNames() {
    const load = async (key: Lookup, list: () => Promise<Named[]>) => {
      try {
        names.value[key] = new Map((await list()).map((item) => [item.id, item]))
      } catch {
        // Only the names are missing: the entry still shows "#id".
      }
    }
    await Promise.all([
      load('locations', locationService.list),
      load('categories', () => fetchAllPages(categoryService.list)),
      load('units', () => fetchAllPages(unitService.list)),
      load('suppliers', () => fetchAllPages(supplierService.list)),
    ])
  }

  const localName = (item: Named) =>
    (settings.locale === 'en' ? item.nameEn || item.nameKm : item.nameKm) || item.name

  const translated = (key: string, fallback: string) => (te(key) ? t(key) : humanize(fallback))
  const entityLabel = (entry: AuditEntry) =>
    entry.entity === 'auth'
      ? t('activity.account')
      : translated(`activity.entities.${entry.entity}`, entry.entity)
  const fieldLabel = (key: string) => translated(`activity.fields.${key}`, key)
  const personName = (entry: AuditEntry) => entry.actor?.fullName ?? t('activity.unknown')

  function actionLabel(entry: AuditEntry): string {
    const key = `activity.actions.${entry.action}`
    return te(key)
      ? t(key, { entity: entityLabel(entry).toLowerCase() })
      : humanize(entry.action)
  }

  /** The record's name, else its code, else "#id". A sign-in is about the person's own account. */
  function recordName(entry: AuditEntry): string {
    if (entry.entity === 'auth') return personName(entry)
    const { target } = entry
    const name = target && (settings.locale === 'en' ? target.nameEn || target.name : target.name)
    return name || target?.code || (entry.entityId ? `#${entry.entityId}` : '—')
  }
  /** "Product · FA-092923", or only "Sale" when the code is already the name. */
  function recordNote(entry: AuditEntry): string {
    const code = entry.target?.code
    return code && code !== recordName(entry) && entry.entity !== 'auth'
      ? `${entityLabel(entry)} · ${code}`
      : entityLabel(entry)
  }

  function valueText(
    key: string,
    value: unknown,
    record: Record<string, unknown> | null = null,
  ): string {
    if (key === 'passwordReset' && value === true) return t('activity.passwordSet')
    const lookup = LOOKUP_OF[key]
    if (lookup && value) {
      const item = names.value[lookup].get(String(value))
      return (item && localName(item)) || `#${String(value)}`
    }
    const shown = auditValue(key, value, record)
    switch (shown.kind) {
      case 'empty':
        return '—'
      case 'boolean':
        return t(shown.value ? 'common.yes' : 'common.no')
      case 'items':
        return t('activity.productCount', shown.count)
      case 'money':
        return formatMoney(shown.value, { locale: settings.intlLocale, currency: shown.currency })
      case 'date':
        return formatDate(shown.value, 'datetime', settings.intlLocale)
      case 'role':
        return te(`roles.${shown.value}`) ? t(`roles.${shown.value}`) : shown.value
      case 'text': {
        // Only these fields hold codes; a name or note that reads "OTHER" stays as typed.
        if (!['status', 'type', 'reason', 'resolution', 'method'].includes(key)) return shown.value
        const keys = [`activity.values.${shown.value}`, `transfers.status.${shown.value}`]
        const known = keys.find((name) => te(name))
        return known ? t(known) : shown.value
      }
    }
  }

  return {
    loadNames,
    actionLabel,
    fieldLabel,
    personName,
    recordName,
    recordNote,
    valueText,
  }
}
export type AuditText = ReturnType<typeof useAuditText>
