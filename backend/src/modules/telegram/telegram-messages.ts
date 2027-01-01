import { Decimal } from 'decimal.js';
import { stockText } from '../../common/mini-unit.js';
import { OutboxKind } from './entities/telegram-outbox.entity.js';

/**
 * Outbox payloads and the Khmer text sent for each. The module that writes a row owns its
 * payload shape; these interfaces are the contract. Text uses Telegram's HTML parse mode, so every
 * value is escaped.
 */

/** Written by TransfersService for each step (docs/features/transfers.md). */
export interface TransferPayload {
  transferId: string;
  event:
    | 'REQUESTED'
    | 'CANCELLED'
    | 'SENT'
    | 'RECEIVED'
    | 'RECEIVED_SHORT'
    | 'RECEIVED_OVER';
  from: string;
  to: string;
  fromName?: string;
  toName?: string;
  user: string;
  userName?: string;
  time: string;
  lines: Array<{
    product: string;
    nameKm: string;
    qtyRequested: string | null;
    qtySent: string | null;
    qtyReceived: string | null;
    qtyShort: string | null;
    reason: string | null;
    receiveNote: string | null;
    /** Only for a product with a mini unit: the quantities count mini units. */
    miniPerUnit?: number;
    unit?: string;
    miniUnit?: string;
  }>;
}

/** Written in the checkout transaction, once per receipt. */
export interface ReceiptPayload {
  receiptNo: string;
  location?: string;
  cashier: string;
  member?: string | null;
  /** True for a credit sale (unpaid). */
  credit?: boolean;
  currency: 'USD' | 'KHR';
  total: string;
  payments?: Array<{
    method: string;
    currency: 'USD' | 'KHR';
    amount: string;
  }>;
  /** `unit`: only for a product sold in two units. */
  lines: Array<{ name: string; qty: string; unit?: string; amount: string }>;
  time: string;
}

/** For the low-stock check (not built yet): one row per product and location. */
export interface LowStockPayload {
  location: string;
  product: string;
  code: string;
  quantity: string;
  /** "3 កេស + 21 គ្រាប់", for a product with a mini unit. */
  quantityText?: string;
  threshold: string;
  time: string;
}

/** Queued atomically with a debt payment. */
export interface DebtPaymentPayload {
  member: string;
  memberCode: string;
  amount: string;
  currency: 'USD' | 'KHR';
  amountUsd: string;
  method: string;
  balanceBefore: string;
  balanceAfter: string;
  cashier: string;
  note?: string | null;
  time: string;
}

/** Telegram's limit is 4096 characters; long lists are cut before that. */
const MAX_LENGTH = 3900;

const EVENT: Record<TransferPayload['event'], string> = {
  REQUESTED: '📝 សំណើផ្ទេរស្តុក',
  SENT: '🚚 បានផ្ញើស្តុក',
  RECEIVED: '✅ បានទទួលស្តុកគ្រប់',
  RECEIVED_SHORT: '⚠️ បានទទួលស្តុកខ្វះ',
  RECEIVED_OVER: '⚠️ បានទទួលស្តុកលើស',
  CANCELLED: '❌ បានបោះបង់សំណើ',
};

const REASON: Record<string, string> = {
  DAMAGED: 'ខូច',
  MISSING: 'បាត់',
  MISCOUNT: 'រាប់ខុស',
  OTHER: 'ផ្សេងៗ',
};

export function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

/** "30.000" → "30" */
const qty = (value: string | null) =>
  value == null ? '–' : new Decimal(value).toString();

/** 04/12/2026 10:30 in Cambodia, whatever the server's time zone. */
export function phnomPenhTime(iso: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Phnom_Penh',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
    .format(new Date(iso))
    .replace(',', '');
}

/** Joins the parts and cuts the item list if the message would be too long. */
function compose(head: string[], items: string[], foot: string[]): string {
  const kept = [...items];
  const build = (dropped: number) =>
    [
      ...head,
      ...kept,
      ...(dropped ? [`… និង ${dropped} មុខទៀត`] : []),
      ...foot,
    ].join('\n');
  let dropped = 0;
  while (kept.length > 1 && build(dropped).length > MAX_LENGTH) {
    kept.pop();
    dropped++;
  }
  return build(dropped);
}

export function transferMessage(p: TransferPayload): string {
  const route = `${escapeHtml(p.fromName ?? p.from)} → ${escapeHtml(p.toName ?? p.to)}`;
  const items = p.lines.map((line) => {
    const qty = (value: string | null) =>
      value == null
        ? '–'
        : escapeHtml(
            stockText(
              value,
              line.miniPerUnit,
              line.unit ? { nameKm: line.unit } : null,
              line.miniUnit ? { nameKm: line.miniUnit } : null,
            ),
          );
    const name = `${escapeHtml(line.nameKm)} <code>${escapeHtml(line.product)}</code>`;
    switch (p.event) {
      case 'REQUESTED':
      case 'CANCELLED':
        return `• ${name}: ${qty(line.qtyRequested)}`;
      case 'SENT':
        return `• ${name}: ${qty(line.qtySent)}`;
      default: {
        const short = new Decimal(line.qtyShort ?? 0);
        if (short.isNegative())
          return (
            `• ${name}: ផ្ញើ ${qty(line.qtySent)} · ទទួល ${qty(line.qtyReceived)} · ` +
            `<b>លើស ${qty(short.negated().toString())}</b>`
          );
        if (short.isZero()) return `• ${name}: ${qty(line.qtyReceived)}`;
        const reason = line.reason ? (REASON[line.reason] ?? line.reason) : '';
        const note = line.receiveNote
          ? ` — ${escapeHtml(line.receiveNote)}`
          : '';
        return (
          `• ${name}: ផ្ញើ ${qty(line.qtySent)} · ទទួល ${qty(line.qtyReceived)} · ` +
          `<b>ខ្វះ ${qty(line.qtyShort)}</b> (${reason}${note})`
        );
      }
    }
  });
  return compose(
    [`<b>${EVENT[p.event]} #${escapeHtml(p.transferId)}</b>`, route, ''],
    items,
    ['', `👤 ${escapeHtml(p.userName ?? p.user)} · ${phnomPenhTime(p.time)}`],
  );
}

export function receiptMessage(p: ReceiptPayload): string {
  const money = (amount: string) =>
    p.currency === 'KHR'
      ? `${new Decimal(amount).toFixed(0)}៛`
      : `$${new Decimal(amount).toFixed(2)}`;
  return compose(
    [
      `<b>🧾 វិក្កយបត្រ ${escapeHtml(p.receiptNo)}</b>${p.credit ? ' (ជំពាក់)' : ''}`,
      ...(p.location ? [escapeHtml(p.location)] : []),
      '',
    ],
    p.lines.map(
      (line) =>
        `• ${escapeHtml(line.name)} × ${qty(line.qty)}${line.unit ? ` ${escapeHtml(line.unit)}` : ''} = ${money(line.amount)}`,
    ),
    [
      '',
      `<b>សរុប: ${money(p.total)}</b>`,
      ...(p.payments?.length
        ? [`💳 ${p.payments.map((payment) => `${escapeHtml(payment.method)} ${formatMoney(payment.amount, payment.currency)}`).join(' + ')}`]
        : []),
      ...(p.member ? [`👥 ${escapeHtml(p.member)}`] : []),
      `👤 ${escapeHtml(p.cashier)} · ${phnomPenhTime(p.time)}`,
    ],
  );
}

function formatMoney(amount: string, currency: 'USD' | 'KHR'): string {
  return currency === 'KHR'
    ? `${new Decimal(amount).toFixed(0)}៛`
    : `$${new Decimal(amount).toFixed(2)}`;
}

export function lowStockMessage(p: LowStockPayload): string {
  return compose(
    [`<b>⚠️ ស្តុកជិតអស់</b> 📍 ${escapeHtml(p.location)}`, ''],
    [
      `${escapeHtml(p.product)} <code>${escapeHtml(p.code)}</code> ស្តុកនៅសល់: <b>${escapeHtml(p.quantityText ?? qty(p.quantity))}</b>`,
    ],
    ['', `🕒 ${phnomPenhTime(p.time)}`],
  );
}

export function debtPaymentMessage(p: DebtPaymentPayload): string {
  const paid =
    p.currency === 'USD'
      ? formatMoney(p.amount, 'USD')
      : `${formatMoney(p.amount, 'KHR')} (ស្មើនឹង ${formatMoney(p.amountUsd, 'USD')})`;
  return compose(
    [
      '<b>💳 បានសងបំណុល</b>',
      `សមាជិក៖ ${escapeHtml(p.member)} · <code>${escapeHtml(p.memberCode)}</code>`,
      '',
      `បានសង៖ <b>${paid}</b>`,
      `វិធីបង់៖ ${escapeHtml(p.method)}`,
      `បំណុលនៅសល់៖ ${formatMoney(p.balanceBefore, 'USD')} → <b>${formatMoney(p.balanceAfter, 'USD')}</b>`,
      ...(p.note ? [`កំណត់ចំណាំ៖ ${escapeHtml(p.note)}`] : []),
    ],
    [],
    ['', `👤 អ្នកទទួលប្រាក់៖ ${escapeHtml(p.cashier)} · ${phnomPenhTime(p.time)}`],
  );
}

/** The text for one outbox row. */
export function outboxMessage(
  kind: OutboxKind,
  payload: Record<string, unknown>,
): string {
  switch (kind) {
    case OutboxKind.STOCK_TRANSFER:
      return transferMessage(payload as unknown as TransferPayload);
    case OutboxKind.RECEIPT:
      return receiptMessage(payload as unknown as ReceiptPayload);
    case OutboxKind.LOW_STOCK:
      return lowStockMessage(payload as unknown as LowStockPayload);
    case OutboxKind.DEBT_PAYMENT:
      return debtPaymentMessage(payload as unknown as DebtPaymentPayload);
  }
}
