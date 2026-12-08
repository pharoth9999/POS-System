import type { EntityManager } from 'typeorm';

/**
 * Everything that points at a product and keeps it from being deleted. Sales, purchases and
 * transfers count documents (one sale with the product twice is 1); stock counts ledger and
 * balance rows (adjustments are stock movements too).
 */
export interface ProductUsage {
  sales: number;
  purchases: number;
  transfers: number;
  stockMovements: number;
  stockLevels: number;
}

export const NO_USAGE: ProductUsage = {
  sales: 0,
  purchases: 0,
  transfers: 0,
  stockMovements: 0,
  stockLevels: 0,
};

/** $1 = product ids. One row per id, including ids that nothing uses. */
const USAGE_SQL = `
  SELECT p.id::text AS "id",
    (SELECT COUNT(DISTINCT s."sale_id") FROM "sale_items" s WHERE s."product_id" = p.id)::int AS "sales",
    (SELECT COUNT(DISTINCT l."purchase_id") FROM "purchase_lines" l WHERE l."product_id" = p.id)::int AS "purchases",
    (SELECT COUNT(DISTINCT t."transfer_id") FROM "transfer_lines" t WHERE t."product_id" = p.id)::int AS "transfers",
    (SELECT COUNT(*) FROM "stock_movements" m WHERE m."product_id" = p.id)::int AS "stockMovements",
    (SELECT COUNT(*) FROM "stock_levels" b WHERE b."product_id" = p.id)::int AS "stockLevels"
  FROM unnest($1::bigint[]) AS p(id)`;

export async function productUsage(
  manager: EntityManager,
  ids: string[],
): Promise<Map<string, ProductUsage>> {
  if (!ids.length) return new Map();
  const rows = (await manager.query(USAGE_SQL, [ids])) as Array<
    ProductUsage & { id: string }
  >;
  return new Map(rows.map(({ id, ...usage }) => [id, usage]));
}

export const isInUse = (usage: ProductUsage): boolean =>
  Object.values(usage).some((count) => count > 0);

const plural = (count: number, word: string) =>
  `${count} ${word}${count === 1 ? '' : 's'}`;

/**
 * "This product has 37 sales and stock history. Mark it inactive instead.", or null when
 * nothing uses it.
 */
export function inUseMessage(usage: ProductUsage): string | null {
  const parts = [
    usage.sales && plural(usage.sales, 'sale'),
    usage.purchases && plural(usage.purchases, 'purchase'),
    usage.transfers && plural(usage.transfers, 'transfer'),
    (usage.stockMovements || usage.stockLevels) && 'stock history',
  ].filter((part): part is string => Boolean(part));
  if (!parts.length) return null;
  const list =
    parts.length === 1
      ? parts[0]
      : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`;
  return `This product has ${list}. Mark it inactive instead.`;
}
