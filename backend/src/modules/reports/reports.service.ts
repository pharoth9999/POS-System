import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import type { DataSource } from 'typeorm';
import { SettingsService } from '../settings/settings.service.js';
import { stockStatusOf, StockStatus } from '../stock/stock-status.js';
import type {
  DashboardQueryDto,
  ReportRangeDto,
  SalesReportQueryDto,
  StockReportQueryDto,
} from './report-query.dto.js';

const TIME_ZONE = 'Asia/Phnom_Penh';
const IN_RANGE =
  "s.created_at >= ($1::date::timestamp AT TIME ZONE 'Asia/Phnom_Penh') AND s.created_at < (($2::date + 1)::timestamp AT TIME ZONE 'Asia/Phnom_Penh')";

function todayInCambodia() {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: TIME_ZONE }).format(
    new Date(),
  );
}

function dateRange(query: ReportRangeDto, today = todayInCambodia()) {
  const to = query.to ?? today;
  const from = query.from ?? `${to.slice(0, 7)}-01`;
  if (!isValidDate(from) || !isValidDate(to) || from > to) {
    throw new BadRequestException('Invalid report date range');
  }
  return { from, to };
}

function isValidDate(value: string): boolean {
  const [year, month, day] = value.split('-').map(Number);
  if (!year || year > 9999) return false;
  const parsed = new Date(Date.UTC(year!, month! - 1, day!));
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month! - 1 &&
    parsed.getUTCDate() === day
  );
}

export interface UnitNames {
  nameKm: string;
  nameEn: string | null;
  abbreviation: string | null;
}

/** A quantity's units: it counts mini units when `miniPerUnit` is set (products as `p`). */
const UNIT_COLUMNS = `p.mini_per_unit AS "miniPerUnit",
  json_build_object('nameKm', u.name_km, 'nameEn', u.name_en, 'abbreviation', u.abbreviation) AS unit,
  CASE WHEN mu.id IS NULL THEN NULL
       ELSE json_build_object('nameKm', mu.name_km, 'nameEn', mu.name_en, 'abbreviation', mu.abbreviation)
  END AS "miniUnit"`;
const UNIT_JOINS = `JOIN units u ON u.id = p.unit_id LEFT JOIN units mu ON mu.id = p.mini_unit_id`;

@Injectable()
export class ReportsService {
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly settings: SettingsService,
  ) {}

  async sales(query: SalesReportQueryDto) {
    const range = dateRange(query);
    const rows = await this.db.query<
      Array<{
        period: string;
        salesCount: number;
        salesUsd: string;
        paidUsd: string;
        creditUsd: string;
      }>
    >(
      `SELECT to_char(date_trunc($3, s.created_at AT TIME ZONE 'Asia/Phnom_Penh'),
                      CASE WHEN $3 = 'hour' THEN 'YYYY-MM-DD"T"HH24:00' ELSE 'YYYY-MM-DD' END) AS period,
              count(*)::int AS "salesCount", sum(s.total)::text AS "salesUsd",
              sum(s.paid_amount)::text AS "paidUsd", sum(s.credit_amount)::text AS "creditUsd"
       FROM sales s WHERE s.status = 'COMPLETED' AND ${IN_RANGE}
       GROUP BY 1 ORDER BY 1`,
      [range.from, range.to, query.groupBy],
    );
    return { ...range, groupBy: query.groupBy, rows };
  }

  async profit(query: SalesReportQueryDto) {
    const range = dateRange(query);
    const rows = await this.db.query<
      Array<{
        period: string;
        salesUsd: string;
        costUsd: string;
        profitUsd: string;
      }>
    >(
      `WITH costs AS (
         SELECT s.id, s.created_at, s.total, coalesce(sum(i.quantity * i.unit_cost / coalesce(i.mini_per_unit, 1)), 0) AS cost
         FROM sales s LEFT JOIN sale_items i ON i.sale_id = s.id
         WHERE s.status = 'COMPLETED' AND ${IN_RANGE} GROUP BY s.id
       )
       SELECT to_char(date_trunc($3, created_at AT TIME ZONE 'Asia/Phnom_Penh'), 'YYYY-MM-DD') AS period,
              sum(total)::text AS "salesUsd", round(sum(cost), 2)::text AS "costUsd",
              round(sum(total - cost), 2)::text AS "profitUsd"
       FROM costs GROUP BY 1 ORDER BY 1`,
      [range.from, range.to, query.groupBy],
    );
    return { ...range, groupBy: query.groupBy, rows };
  }

  async stock(query: StockReportQueryDto, manager = this.db.manager) {
    const threshold = await this.settings.getLowStockThreshold(manager);
    const rows = await manager.query<
      Array<{
        id: string;
        locationId: string;
        locationCode: string;
        locationName: string;
        productId: string;
        code: string;
        nameKm: string;
        nameEn: string | null;
        quantity: string;
        miniPerUnit: number | null;
        unit: UnitNames;
        miniUnit: UnitNames | null;
      }>
    >(
      `SELECT l.id || ':' || p.id AS id, l.id AS "locationId", l.code AS "locationCode",
              l.name AS "locationName", p.id AS "productId", p.code,
              p.name_km AS "nameKm", p.name_en AS "nameEn",
              coalesce(sl.quantity, 0.000)::text AS quantity, ${UNIT_COLUMNS}
       FROM locations l CROSS JOIN products p ${UNIT_JOINS}
       LEFT JOIN stock_levels sl ON sl.location_id = l.id AND sl.product_id = p.id
       WHERE l.type <> 'TRANSIT' AND ($1::bigint IS NULL OR l.id = $1)
         AND (p.is_active OR sl.quantity > 0)
       ORDER BY l.id, p.name_km, p.id`,
      [query.locationId ?? null],
    );
    return {
      rows: rows.map((row) => ({
        ...row,
        status: stockStatusOf(row.quantity, threshold, row.miniPerUnit),
      })),
    };
  }

  async debts(query: ReportRangeDto) {
    const range = dateRange(query);
    const rows = await this.db.query<
      Array<{
        id: string;
        code: string;
        name: string;
        balanceUsd: string;
        creditUsd: string;
        repaidUsd: string;
      }>
    >(
      `WITH credit AS (
         SELECT s.member_id, sum(s.credit_amount) AS amount
         FROM sales s WHERE s.status = 'COMPLETED' AND s.credit_amount > 0 AND ${IN_RANGE}
         GROUP BY 1
       ), repayments AS (
         SELECT s.member_id, sum(s.amount_usd) AS amount FROM debt_payments s
         WHERE ${IN_RANGE} GROUP BY 1
       )
       SELECT m.id, m.code, m.name, m.debt_balance::text AS "balanceUsd",
              coalesce(c.amount, 0.00)::text AS "creditUsd",
              coalesce(r.amount, 0.00)::text AS "repaidUsd"
       FROM members m LEFT JOIN credit c ON c.member_id = m.id
       LEFT JOIN repayments r ON r.member_id = m.id
       WHERE m.debt_balance > 0 OR c.amount IS NOT NULL OR r.amount IS NOT NULL
       ORDER BY m.debt_balance DESC, m.id`,
      [range.from, range.to],
    );
    return { ...range, rows };
  }

  async members(query: ReportRangeDto) {
    const range = dateRange(query);
    const rows = await this.db.query<
      Array<{
        id: string;
        code: string;
        name: string;
        level: string | null;
        salesCount: number;
        spendUsd: string;
      }>
    >(
      `WITH spend AS (
         SELECT s.member_id, count(*)::int AS visits, sum(s.total) AS amount
         FROM sales s WHERE s.status = 'COMPLETED' AND s.member_id IS NOT NULL AND ${IN_RANGE}
         GROUP BY 1
       )
       SELECT m.id, m.code, m.name, ml.name AS level,
              coalesce(s.visits, 0) AS "salesCount", coalesce(s.amount, 0.00)::text AS "spendUsd"
       FROM members m LEFT JOIN member_levels ml ON ml.id = m.level_id
       LEFT JOIN spend s ON s.member_id = m.id
       WHERE m.deleted_at IS NULL OR s.member_id IS NOT NULL
       ORDER BY coalesce(s.amount, 0) DESC, m.id`,
      [range.from, range.to],
    );
    const byLevel = await this.db.query<
      Array<{ level: string | null; memberCount: number; spendUsd: string }>
    >(
      `WITH spend AS (
         SELECT s.member_id, sum(s.total) AS amount FROM sales s
         WHERE s.status = 'COMPLETED' AND s.member_id IS NOT NULL AND ${IN_RANGE}
         GROUP BY 1
       )
       SELECT ml.name AS level, count(m.id)::int AS "memberCount",
              coalesce(sum(spend.amount), 0.00)::text AS "spendUsd"
       FROM members m LEFT JOIN member_levels ml ON ml.id = m.level_id
       LEFT JOIN spend ON spend.member_id = m.id
       WHERE m.deleted_at IS NULL OR spend.member_id IS NOT NULL
       GROUP BY ml.name ORDER BY ml.name NULLS LAST`,
      [range.from, range.to],
    );
    return { ...range, rows, byLevel, topSpenders: rows.slice(0, 10) };
  }

  dashboard(query: Partial<DashboardQueryDto> = {}) {
    const today = query.date ?? todayInCambodia();
    const range = dateRange({
      from: query.from ?? query.date ?? query.to ?? today,
      to: query.to ?? query.date ?? today,
    });
    return this.db.transaction('REPEATABLE READ', async (manager) => {
      const [totals] = await manager.query<
        Array<{
          salesCount: number;
          salesUsd: string;
          profitUsd: string;
          cashUsd: string;
          khqrUsd: string;
          debtUsd: string;
          salesPaymentsUsd: string;
          debtRepaymentsUsd: string;
          collectedUsd: string;
          newCreditUsd: string;
          expenditureUsd: string;
        }>
      >(
        `WITH daily_sales AS (
           SELECT s.id, s.total, s.paid_amount, s.credit_amount FROM sales s WHERE s.status = 'COMPLETED' AND ${IN_RANGE}
         ), costs AS (
           SELECT coalesce(sum(i.quantity * i.unit_cost / coalesce(i.mini_per_unit, 1)), 0) AS cost
           FROM sale_items i JOIN daily_sales d ON d.id = i.sale_id
         )
         , repayments AS (
           SELECT coalesce(sum(s.amount_usd), 0.00) AS amount FROM debt_payments s WHERE ${IN_RANGE}
         ), payments AS (
           SELECT (coalesce(sum(p.amount_usd) FILTER (
                    WHERE p.direction = 'IN' AND p.method = 'CASH'), 0.00) -
                   coalesce(sum(p.amount_usd) FILTER (
                    WHERE p.direction = 'CHANGE' AND p.method = 'CASH'), 0.00))::text AS "cashUsd",
                  coalesce(sum(p.amount_usd) FILTER (
                    WHERE p.direction = 'IN' AND p.method = 'KHQR'), 0.00)::text AS "khqrUsd"
           FROM sale_payments p JOIN daily_sales d ON d.id = p.sale_id
         )
         SELECT count(*)::int AS "salesCount", coalesce(sum(total), 0.00)::text AS "salesUsd",
                round(coalesce(sum(total), 0) - (SELECT cost FROM costs), 2)::text AS "profitUsd",
                coalesce(sum(paid_amount), 0.00)::text AS "salesPaymentsUsd",
                (SELECT amount::text FROM repayments) AS "debtRepaymentsUsd",
                (coalesce(sum(paid_amount), 0.00) + (SELECT amount FROM repayments))::text AS "collectedUsd",
                coalesce(sum(credit_amount), 0.00)::text AS "newCreditUsd",
                (SELECT "cashUsd" FROM payments) AS "cashUsd",
                (SELECT "khqrUsd" FROM payments) AS "khqrUsd",
                (SELECT coalesce(sum(debt_balance), 0.00)::text FROM members) AS "debtUsd",
                -- Total expenditure: what purchases from suppliers cost in the range (in USD).
                (SELECT coalesce(sum(s.total_usd), 0.00)::text FROM purchases s WHERE ${IN_RANGE}) AS "expenditureUsd"
         FROM daily_sales`,
        [range.from, range.to],
      );
      const topProducts = await manager.query<
        Array<{
          id: string;
          nameKm: string;
          nameEn: string | null;
          quantity: string;
          miniPerUnit: number | null;
          unit: UnitNames;
          miniUnit: UnitNames | null;
          salesUsd: string;
        }>
      >(
        `SELECT p.id, p.name_km AS "nameKm", p.name_en AS "nameEn",
                -- In stock units: cases sold count as 24 cans, next to cans sold alone.
                sum(i.quantity * CASE WHEN i.mini_per_unit IS NULL THEN coalesce(p.mini_per_unit, 1) ELSE 1 END)::text AS quantity,
                ${UNIT_COLUMNS}, sum(i.line_total)::text AS "salesUsd"
         FROM sales s JOIN sale_items i ON i.sale_id = s.id JOIN products p ON p.id = i.product_id ${UNIT_JOINS}
         WHERE s.status = 'COMPLETED' AND ${IN_RANGE}
         GROUP BY p.id, u.id, mu.id ORDER BY sum(i.line_total) DESC, p.id LIMIT 5`,
        [range.from, range.to],
      );
      const customers = await manager.query<
        Array<{
          id: string;
          receiptNo: string;
          createdAt: string;
          customerName: string | null;
          totalUsd: string;
          paymentMethods: string[];
          creditUsd: string;
        }>
      >(
        `SELECT s.id, s.created_at AS "createdAt", s.receipt_no AS "receiptNo",
                coalesce(m.name, s.customer_name, s.customer_phone) AS "customerName",
                s.total::text AS "totalUsd", s.credit_amount::text AS "creditUsd",
                coalesce(array_agg(DISTINCT p.method::text ORDER BY p.method::text)
                  FILTER (WHERE p.direction = 'IN'), ARRAY[]::text[]) AS "paymentMethods"
         FROM sales s LEFT JOIN members m ON m.id = s.member_id
         LEFT JOIN sale_payments p ON p.sale_id = s.id
         WHERE s.status = 'COMPLETED' AND ${IN_RANGE}
         GROUP BY s.id, m.name
         ORDER BY s.created_at DESC, s.id DESC
         LIMIT $3 OFFSET $4`,
        [
          range.from,
          range.to,
          query.limit ?? 5,
          ((query.page ?? 1) - 1) * (query.limit ?? 5),
        ],
      );
      const debtors = await manager.query<
        Array<{ id: string; name: string; balanceUsd: string }>
      >(
        `SELECT id, name, debt_balance::text AS "balanceUsd" FROM members
         WHERE debt_balance > 0 ORDER BY debt_balance DESC, id LIMIT 5`,
      );
      const performance = await manager.query<
        Array<{ period: string; salesUsd: string; profitUsd: string }>
      >(
        `WITH days AS (
          SELECT generate_series($1::date - 6, $1::date, interval '1 day')::date AS day
        ), receipts AS (
          SELECT s.id, (s.created_at AT TIME ZONE 'Asia/Phnom_Penh')::date AS day, s.total,
                 coalesce(sum(i.quantity * i.unit_cost / coalesce(i.mini_per_unit, 1)), 0) AS cost
          FROM sales s LEFT JOIN sale_items i ON i.sale_id = s.id
          WHERE s.status = 'COMPLETED'
            AND s.created_at >= (($1::date - 6)::timestamp AT TIME ZONE 'Asia/Phnom_Penh')
            AND s.created_at < (($1::date + 1)::timestamp AT TIME ZONE 'Asia/Phnom_Penh')
          GROUP BY s.id
        )
        SELECT to_char(d.day, 'YYYY-MM-DD') AS period,
               coalesce(sum(r.total), 0.00)::text AS "salesUsd",
               round(coalesce(sum(r.total - r.cost), 0), 2)::text AS "profitUsd"
        FROM days d LEFT JOIN receipts r ON r.day = d.day GROUP BY d.day ORDER BY d.day`,
        [range.to],
      );
      const { rows } = await this.stock({}, manager);
      const activeProducts = await manager.query<Array<{ id: string }>>(
        'SELECT id FROM products WHERE is_active',
      );
      const activeIds = new Set(activeProducts.map((p) => p.id));
      // Empty shelves need attention too, so the overview includes OUT and LOW.
      const lowStock = rows.filter(
        (row) =>
          activeIds.has(row.productId) && row.status !== StockStatus.IN_STOCK,
      );
      return {
        date: range.to,
        from: range.from,
        to: range.to,
        debtors,
        performance,
        outOfStockCount: lowStock.filter((r) => r.status === StockStatus.OUT)
          .length,
        lowOnlyCount: lowStock.filter((r) => r.status === StockStatus.LOW)
          .length,
        ...totals!,
        lowStockCount: lowStock.length,
        lowStock: lowStock
          .sort(
            (a, b) =>
              (a.status === StockStatus.OUT ? 0 : 1) -
              (b.status === StockStatus.OUT ? 0 : 1),
          )
          .slice(0, 5),
        topProducts,
        customers,
      };
    });
  }
}
