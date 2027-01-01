import type { AuditEntry } from '@/types'
import { cambodiaToday } from '@/utils/dashboard'

/**
 * Helpers for showing audit entries (the Activity page).
 * Text goes through i18n in useAuditText(); these only decide tone, dates, changes and value kinds.
 */

export type AuditTone = 'green' | 'blue' | 'red' | 'amber' | 'slate'

const ACTION_TONES: Record<string, AuditTone> = {
  CREATE: 'green',
  ACTIVATE: 'green',
  STOCK_IN: 'green',
  TRANSFER_RECEIVE: 'green',
  DEBT_PAYMENT: 'green',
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
  STOCK_IN_DELETE: 'red',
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

/** The Date filter's choices, in order. */
export const ACTIVITY_PERIODS = ['all', 'today', 'yesterday', '7d', '30d', 'custom'] as const
export type ActivityPeriod = (typeof ACTIVITY_PERIODS)[number]

/**
 * First and last Cambodia day (YYYY-MM-DD) of a period. "Last 7 days" counts today.
 * Empty for all dates; `custom` starts as the last 7 days, ready to change.
 */
export function activityRange(
  period: ActivityPeriod,
  today = cambodiaToday(),
): { from?: string; to?: string } {
  const back = (days: number) => {
    const date = new Date(`${today}T00:00:00Z`)
    date.setUTCDate(date.getUTCDate() - days)
    return date.toISOString().slice(0, 10)
  }
  if (period === 'all') return {}
  if (period === 'yesterday') return { from: back(1), to: back(1) }
  if (period === 'today') return { from: today, to: today }
  return { from: back(period === '30d' ? 29 : 6), to: today }
}

export interface FieldChange {
  key: string
  before: unknown
  after: unknown
  /** True only when the field was recorded on both sides and differs. */
  changed: boolean
}

function same(a: unknown, b: unknown): boolean {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null)
}

/** Ids that only matter to the database: the row already names the record they point to. */
const HIDDEN_KEYS = new Set(['purchaseId', 'transferId', 'productId', 'paymentId', 'voidedBy'])

/** Every readable field of before and after, in after's order then before-only fields. */
export function fieldChanges(entry: Pick<AuditEntry, 'before' | 'after'>): FieldChange[] {
  const before = entry.before ?? {}
  const after = entry.after ?? {}
  const keys = [...new Set([...Object.keys(after), ...Object.keys(before)])]
  return keys
    .filter((key) => !HIDDEN_KEYS.has(key))
    .map((key) => ({
      key,
      before: before[key],
      after: after[key],
      changed: key in before && key in after && !same(before[key], after[key]),
    }))
}

export type AuditSummary =
  | { kind: 'change'; change: FieldChange; more: number }
  | { kind: 'facts'; facts: { key: string; value: unknown }[] }

/** What best describes an entry with nothing to compare (a stock in, a transfer, a new product). */
const FACT_KEYS = [
  'passwordReset',
  'status',
  'locationId',
  'reason',
  'resolution',
  'movements',
  'lines',
  'totalUsd',
  'totalCost',
  'sellPrice',
  'phone',
  'role',
]

/**
 * A one-line summary for the list: the first changed field and how many more changed, otherwise
 * up to three facts about the record. Null when nothing useful was recorded (e.g. a sign-in).
 */
export function auditSummary(entry: Pick<AuditEntry, 'before' | 'after'>): AuditSummary | null {
  const changes = fieldChanges(entry).filter(
    (change) => change.changed && !Array.isArray(change.after) && !Array.isArray(change.before),
  )
  if (changes.length) return { kind: 'change', change: changes[0]!, more: changes.length - 1 }
  const record = { ...entry.before, ...entry.after }
  const facts = FACT_KEYS.filter((key) => ![undefined, null, ''].includes(record[key] as null))
    .slice(0, 3)
    .map((key) => ({ key, value: record[key] }))
  return facts.length ? { kind: 'facts', facts } : null
}

/** Fields holding a USD amount. `total` and `amount` are in the record's `currency` (a purchase, a debt payment). */
const MONEY_KEYS = new Set([
  'buyPrice',
  'sellPrice',
  'miniSellPrice',
  'totalUsd',
  'totalCost',
  'minTotalSpend',
  'totalSpend',
  'debtBalance',
  'unitCost',
  'unitCostUsd',
  'amountUsd',
  'amount',
  'total',
])
const IN_RECORD_CURRENCY = new Set(['total', 'amount'])
const ISO_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/

export type AuditValue =
  | { kind: 'empty' }
  | { kind: 'boolean'; value: boolean }
  | { kind: 'items'; count: number }
  | { kind: 'money'; value: string; currency: 'USD' | 'KHR' }
  | { kind: 'date'; value: string }
  | { kind: 'role'; value: string }
  | { kind: 'text'; value: string }

/** How to show one before/after value; `record` is the side it came from (for its currency). */
export function auditValue(
  key: string,
  value: unknown,
  record: Record<string, unknown> | null = null,
): AuditValue {
  if (value === null || value === undefined || value === '') return { kind: 'empty' }
  if (typeof value === 'boolean') return { kind: 'boolean', value }
  if (Array.isArray(value)) return { kind: 'items', count: value.length }
  if (typeof value === 'object') return { kind: 'text', value: JSON.stringify(value) }
  const text = String(value)
  if (key === 'role') return { kind: 'role', value: text }
  if (MONEY_KEYS.has(key) && /^-?\d+(\.\d+)?$/.test(text))
    return {
      kind: 'money',
      value: text,
      currency: IN_RECORD_CURRENCY.has(key) && record?.currency === 'KHR' ? 'KHR' : 'USD',
    }
  if (ISO_TIME.test(text)) return { kind: 'date', value: text }
  return { kind: 'text', value: text }
}
