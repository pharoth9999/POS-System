/**
 * The audit_log `entity` values, grouped into the areas a person filters by
 * (`?area=` of GET /activity and GET /users/:id/activity). Add a new entity here when a module starts auditing it.
 */
export const AUDIT_AREAS = {
  products: ['product'],
  stock: ['purchase', 'stock_movement'],
  sales: ['sale'],
  transfers: ['transfer', 'transfer_line'],
  members: ['member', 'member_level'],
  suppliers: ['supplier'],
  users: ['user'],
  signIn: ['auth'],
} as const satisfies Record<string, readonly string[]>;

export type AuditArea = keyof typeof AUDIT_AREAS;

/**
 * Keys never returned from before/after, at any depth: `password` and anything ending in
 * hash, token or secret (a safety net: none should be stored), and storage keys (`imageKey`,
 * stored by product image changes; storage keys never leave the backend). `passwordReset: true` stays.
 */
const SECRET_KEY = /^password$|hash$|token$|secret$|^imageKey$/i;

/** A copy of an audit before/after value without secret-looking keys or storage keys. */
export function withoutSecrets(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withoutSecrets);
  if (value && typeof value === 'object' && !(value instanceof Date))
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => !SECRET_KEY.test(key))
        .map(([key, item]) => [key, withoutSecrets(item)]),
    );
  return value;
}
