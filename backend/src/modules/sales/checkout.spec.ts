import { CurrencyCode } from '../../common/enums/currency-code.enum.js';
import { PaymentMethod } from '../../common/enums/payment-method.enum.js';
import { money, sumMoney, toMoneyString } from '../../common/money/money.js';
import { allocateCents, settle } from './checkout.js';
import { PaymentDirection } from './entities/sale-payment.entity.js';

const cash = (currency: CurrencyCode, amount: string) => ({
  currency,
  amount,
  method: PaymentMethod.CASH,
});

describe('checkout amounts', () => {
  it('allocates fractional cents in receipt order and preserves the rounded total', () => {
    const amounts = ['0.005', '0.005', '0.005'].map(money);
    const cents = allocateCents(amounts);
    expect(cents).toEqual(['0.01', '0.00', '0.01']);
    expect(toMoneyString(sumMoney(cents))).toBe(
      toMoneyString(sumMoney(amounts)),
    );
  });

  it.each([
    // A $1.01 balance quotes at 4100 KHR ($1.00).
    ['1.01', '3690', '0.10', '0.00', '0.01'],
    ['1.01', '4100', '0.00', '0.00', '0.01'],
    ['1.01', '4101', '0.00', '0.00', '0.01'],
    ['1.01', '4510', '0.00', '0.10', '0.01'],
    // A $1.04 balance quotes at 4300 KHR ($1.05).
    ['1.04', '4100', '0.05', '0.00', '-0.01'],
    ['1.04', '4290', '0.00', '0.00', '-0.01'],
    ['1.04', '4300', '0.00', '0.00', '-0.01'],
    ['1.04', '4715', '0.00', '0.10', '-0.01'],
  ])(
    'settles $%s tendered as %s KHR',
    (total, amount, credit, change, rounding) => {
      const receipt = settle(
        total,
        [cash(CurrencyCode.KHR, amount)],
        '4100',
        '100',
        credit !== '0.00',
      );
      expect(receipt.creditAmount).toBe(credit);
      expect(receipt.roundingUsd).toBe(rounding);
      const returned = receipt.payments.filter(
        (p) => p.direction === PaymentDirection.CHANGE,
      );
      expect(toMoneyString(sumMoney(returned.map((p) => p.amountUsd)))).toBe(
        change,
      );
      expect(
        toMoneyString(sumMoney([receipt.paidAmount, credit, rounding])),
      ).toBe(total);
    },
  );

  it('quotes only the KHR portion of a split payment', () => {
    // $0.01 in USD leaves $1.01, quoted as 4100 riel. 4510 riel pays $0.10 over.
    const receipt = settle(
      '1.02',
      [cash(CurrencyCode.USD, '0.01'), cash(CurrencyCode.KHR, '4510')],
      '4100',
      '100',
      false,
    );
    expect(receipt).toMatchObject({
      totalKhr: '4200',
      paidAmount: '1.01',
      creditAmount: '0.00',
      roundingUsd: '0.01',
    });
    expect(receipt.payments[2]).toMatchObject({
      currency: CurrencyCode.USD,
      direction: PaymentDirection.CHANGE,
      amount: '0.10',
    });
  });

  it('keeps a USD-only sale at its catalog total', () => {
    const receipt = settle(
      '1.01',
      [cash(CurrencyCode.USD, '2.00')],
      '4100',
      '100',
      false,
    );
    expect(receipt.roundingUsd).toBe('0.00');
    expect(receipt.payments[1]?.amountUsd).toBe('0.99');
  });

  it('allocates split KHR conversions without losing fractional cents', () => {
    const receipt = settle(
      '0.01',
      [cash(CurrencyCode.KHR, '20'), cash(CurrencyCode.KHR, '20')],
      '4000',
      '1',
      false,
    );
    expect(receipt.payments.map((p) => p.amountUsd)).toEqual(['0.01', '0.00']);
    expect(receipt.paidAmount).toBe('0.01');
  });

  it('rejects amounts that overflow either the USD or the KHR receipt column', () => {
    expect(() =>
      settle(
        '1.00',
        [cash(CurrencyCode.USD, '10000000000')],
        '4000',
        '1',
        false,
      ),
    ).toThrow('exceeds');
    expect(() => settle('9999999999.99', [], '10000000', '1', true)).toThrow(
      'exceeds',
    );
  });
});
