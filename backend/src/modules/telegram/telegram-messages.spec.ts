import { OutboxKind } from './entities/telegram-outbox.entity.js';
import {
  escapeHtml,
  outboxMessage,
  phnomPenhTime,
  type TransferPayload,
  transferMessage,
} from './telegram-messages.js';

const line = (overrides: Partial<TransferPayload['lines'][number]> = {}) => ({
  product: 'P10',
  nameKm: 'ស្រាបៀរ ABC',
  qtyRequested: '20.000',
  qtySent: null,
  qtyReceived: null,
  qtyShort: null,
  reason: null,
  receiveNote: null,
  ...overrides,
});
const transfer = (
  event: TransferPayload['event'],
  lines = [line()],
): TransferPayload => ({
  transferId: '12',
  event,
  from: 'WH_A',
  to: 'WH_B',
  fromName: 'ឃ្លាំងពូជា',
  toName: 'ផ្ទះ',
  user: 'admin',
  userName: 'Administrator',
  time: '2026-12-04T03:30:00.000Z',
  lines,
});

describe('telegram messages', () => {
  it('shows Phnom Penh time (UTC+7)', () => {
    expect(phnomPenhTime('2026-12-04T03:30:00.000Z')).toBe('04/12/2026 10:30');
  });

  it('escapes HTML in values', () => {
    expect(escapeHtml('<b>A & B</b>')).toBe('&lt;b&gt;A &amp; B&lt;/b&gt;');
    const text = transferMessage(
      transfer('REQUESTED', [line({ nameKm: 'Fan <16">' })]),
    );
    expect(text).toContain('Fan &lt;16"&gt;');
    expect(text).not.toContain('<16');
  });

  it('writes a request with the route, requested amounts, person and time', () => {
    expect(transferMessage(transfer('REQUESTED'))).toBe(
      [
        '<b>📝 សំណើផ្ទេរស្តុក #12</b>',
        'ឃ្លាំងពូជា → ផ្ទះ',
        '',
        '• ស្រាបៀរ ABC <code>P10</code>: 20',
        '',
        '👤 Administrator · 04/12/2026 10:30',
      ].join('\n'),
    );
  });

  it('uses the sent amount when sent, and falls back to codes without names', () => {
    const text = transferMessage({
      ...transfer('SENT', [line({ qtySent: '20.000' })]),
      fromName: undefined,
      toName: undefined,
      userName: undefined,
    });
    expect(text).toContain('🚚 បានផ្ញើស្តុក #12');
    expect(text).toContain('WH_A → WH_B');
    expect(text).toContain('<code>P10</code>: 20');
    expect(text).toContain('👤 admin');
  });

  it('says how many more arrived than were sent', () => {
    const text = transferMessage(
      transfer('RECEIVED_OVER', [
        line({
          qtySent: '10.000',
          qtyReceived: '11.000',
          qtyShort: '-1.000',
        }),
      ]),
    );
    expect(text).toContain('⚠️ បានទទួលស្តុកលើស #12');
    expect(text).toContain('ផ្ញើ 10 · ទទួល 11 · <b>លើស 1</b>');
  });

  it('lists short lines with sent, received, short, reason and note', () => {
    const text = transferMessage(
      transfer('RECEIVED_SHORT', [
        line({
          qtySent: '20.000',
          qtyReceived: '17.000',
          qtyShort: '3.000',
          reason: 'DAMAGED',
          receiveNote: 'Box crushed',
        }),
        line({
          product: 'P11',
          nameKm: 'Hanuman',
          qtySent: '5.000',
          qtyReceived: '5.000',
          qtyShort: '0.000',
        }),
      ]),
    );
    expect(text).toContain('⚠️ បានទទួលស្តុកខ្វះ #12');
    expect(text).toContain('ផ្ញើ 20 · ទទួល 17 · <b>ខ្វះ 3</b> (ខូច — Box crushed)');
    expect(text).toContain('• Hanuman <code>P11</code>: 5');
  });

  it('cuts very long lists below Telegram’s 4096-character limit', () => {
    const lines = Array.from({ length: 300 }, (_, i) =>
      line({ product: `CODE-${i}`, nameKm: 'ផលិតផលវែងឈ្មោះ'.repeat(3) }),
    );
    const text = transferMessage(transfer('REQUESTED', lines));
    expect(text.length).toBeLessThanOrEqual(3900);
    expect(text).toMatch(/… និង \d+ មុខទៀត/);
    expect(text).toContain('👤 Administrator');
  });

  it('formats receipts and low-stock alerts', () => {
    const receipt = outboxMessage(OutboxKind.RECEIPT, {
      receiptNo: 'C-000123',
      location: 'ផ្សារ',
      cashier: 'Dara',
      member: 'Sok',
      credit: true,
      currency: 'USD',
      total: '7.5',
      payments: [{ method: 'CASH', currency: 'KHR', amount: '10000' }],
      lines: [{ name: 'Coca-Cola', qty: '3.000', amount: '7.5' }],
      time: '2026-12-04T03:30:00.000Z',
    });
    expect(receipt).toContain('<b>🧾 វិក្កយបត្រ C-000123</b> (ជំពាក់)');
    expect(receipt).toContain('• Coca-Cola × 3 = $7.50');
    expect(receipt).toContain('<b>សរុប: $7.50</b>');
    expect(receipt).toContain('CASH 10000៛');

    const khr = outboxMessage(OutboxKind.RECEIPT, {
      receiptNo: '1',
      cashier: 'Dara',
      currency: 'KHR',
      total: '30750',
      lines: [],
      time: '2026-12-04T03:30:00.000Z',
    });
    expect(khr).toContain('សរុប: 30750៛');

    const low = outboxMessage(OutboxKind.LOW_STOCK, {
      location: 'ផ្សារ',
      product: 'Coca-Cola',
      code: 'P12',
      quantity: '4.000',
      threshold: '10.000',
      time: '2026-12-04T03:30:00.000Z',
    });
    expect(low).toContain('<b>⚠️ ស្តុកជិតអស់</b> 📍 ផ្សារ');
    expect(low).toContain('Coca-Cola <code>P12</code> ស្តុកនៅសល់: <b>4</b>');
    expect(low).toContain('🕒 04/12/2026 10:30');
  });
});
