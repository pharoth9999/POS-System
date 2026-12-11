import type { AuditEntry } from '@/types'

/**
 * Helpers for showing audit entries (the user detail page's Activity and Account history tabs).
 * Text goes through i18n in the view; these only decide tone, periods, changes and value kinds.
 */

export type AuditTone = 'green' | 'blue' | 'red' | 'amber' | 'slate'

const ACTION_TONES: Record<string, AuditTone> = {
  CREATE: 'green',
  ACTIVATE: 'green',
  STOCK_IN: 'green',
  TRANSFER_RECEIVE: 'green',
  UPDATE: 'blue',
  CHANGE_PRICE: 'blue',
  SET_IMAGE: 'blue',
  REMOVE_IMAGE: 'blue',
  TRANSFER_REQUEST: 'blue',
  TRANSFER_SEND: 'blue',
  TRANSFER_RESOLVE: 'blue',
  DELETE: 'red',
  DEACTIVATE: 'red',
  VOID: 'red',
  STOCK_OUT: 'red',
  TRANSFER_CANCEL: 'red',
  RESET_PASSWORD: 'amber',
  PASSWORD_CHANGE: 'amber',
}

/** Pill colours per tone (Tailwind classes). */
export const AUDIT_TONE_CLASS: Record<AuditTone, string> = {
  green: 'bg-emerald-50 text-emerald-700',
  blue: 'bg-brand-50 text-brand-700',
  red: 'bg-red-50 text-red-700',
  amber: 'bg-amber-50 text-amber-700',
  slate: 'bg-slate-100 text-slate-600',
}

/** Green adds, blue changes, red removes, amber password events, grey the rest (sign-in, unknown). */
export function actionTone(action: string): AuditTone {
  return ACTION_TONES[action] ?? 'slate'
}

/** "CHANGE_PRICE" → "Change price", "sellPrice" → "Sell price": the fallback for a name with no translation. */
export function humanize(name: string): string {
  const words = name
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/_/g, ' ')
    .trim()
    .toLowerCase()
  return words.charAt(0).toUpperCase() + words.slice(1)
}

export type AuditPeriod = '' | 'today' | '7d' | '30d'

const DAY_MS = 86_400_000
/** Asia/Phnom_Penh is UTC+7 all year (no daylight saving). */
const SHOP_OFFSET_MS = 7 * 3_600_000
const PERIOD_DAYS: Record<Exclude<AuditPeriod, ''>, number> = { today: 0, '7d': 6, '30d': 29 }

/**
 * The `from` time for a period, as an ISO string: midnight in the shop's time zone,
 * today or 6 / 29 days before (so "last 7 days" includes today). Undefined for all time.
 */
export function periodStart(period: AuditPeriod, now: Date = new Date()): string | undefined {
  if (!period) return undefined
  const today = Math.floor((now.getTime() + SHOP_OFFSET_MS) / DAY_MS) * DAY_MS - SHOP_OFFSET_MS
  return new Date(today - PERIOD_DAYS[period] * DAY_MS).toISOString()
}

export interface FieldChange {
  key: string
  before: unknown
  after: unknown
  /** True only when the entry has both sides and this field differs. */
  changed: boolean
}

function same(a: unknown, b: unknown): boolean {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null)
}

/** Every field of before and after, in after's order then before-only fields. */
export function fieldChanges(entry: Pick<AuditEntry, 'before' | 'after'>): FieldChange[] {
  const before = entry.before ?? {}
  const after = entry.after ?? {}
  const both = entry.before !== null && entry.after !== null
  const keys = [...new Set([...Object.keys(after), ...Object.keys(before)])]
  return keys.map((key) => ({
    key,
    before: before[key],
    after: after[key],
    changed: both && !same(before[key], after[key]),
  }))
}

export type AuditSummary =
  | { kind: 'changes'; changes: FieldChange[]; more: number }
  | { kind: 'items'; count: number }

/**
 * A one-line summary for the table: up to two changed fields (when the entry has before and
 * after), otherwise how many products a stock or transfer entry covers. Null when neither applies.
 */
export function auditSummary(entry: Pick<AuditEntry, 'before' | 'after'>): AuditSummary | null {
  const changes = fieldChanges(entry).filter(
    (change) => change.changed && !Array.isArray(change.after) && !Array.isArray(change.before),
  )
  if (changes.length) return { kind: 'changes', changes: changes.slice(0, 2), more: changes.length - 2 }
  const items = entry.after?.movements ?? entry.after?.lines
  if (Array.isArray(items)) return { kind: 'items', count: items.length }
  return null
}

/** Fields holding a USD amount. `total` is in the record's `currency` (a purchase). */
const MONEY_KEYS = new Set([
  'buyPrice',
  'sellPrice',
  'totalUsd',
  'minTotalSpend',
  'totalSpend',
  'debtBalance',
  'unitCost',
  'unitCostUsd',
  'amount',
  'total',
])
const ISO_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/

export type AuditValue =
  | { kind: 'empty' }
  | { kind: 'boolean'; value: boolean }
  | { kind: 'items'; count: number }
  | { kind: 'money'; value: string; currency: 'USD' | 'KHR' }
  | { kind: 'date'; value: string }
  | { kind: 'role'; value: string }
  | { kind: 'text'; value: string }

/** How to show one before/after value; `record` is the side it came from (for a purchase's currency). */
export function auditValue(key: string, value: unknown, record: Record<string, unknown> | null = null): AuditValue {
  if (value === null || value === undefined || value === '') return { kind: 'empty' }
  if (typeof value === 'boolean') return { kind: 'boolean', value }
  if (Array.isArray(value)) return { kind: 'items', count: value.length }
  if (typeof value === 'object') return { kind: 'text', value: JSON.stringify(value) }
  const text = String(value)
  if (key === 'role') return { kind: 'role', value: text }
  if (MONEY_KEYS.has(key) && /^-?\d+(\.\d+)?$/.test(text))
    return { kind: 'money', value: text, currency: record?.currency === 'KHR' ? 'KHR' : 'USD' }
  if (ISO_TIME.test(text)) return { kind: 'date', value: text }
  return { kind: 'text', value: text }
}
