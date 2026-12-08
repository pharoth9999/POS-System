import { BadRequestException } from '@nestjs/common';
import { CurrencyCode } from '../../common/enums/currency-code.enum.js';
import { PaymentMethod } from '../../common/enums/payment-method.enum.js';
import {
  money,
  type Money,
  roundMoney,
  sumMoney,
  toMoneyString,
  ZERO,
} from '../../common/money/money.js';
import type { TenderDto } from './dto/sale.dto.js';
import { PaymentDirection } from './entities/sale-payment.entity.js';

/** Assign fractional cents in receipt order so persisted rows add up to the rounded total. */
export function allocateCents(amounts: Money[]): string[] {
  let running = ZERO;
  return amounts.map((amount) => {
    const previous = roundMoney(running);
    running = running.plus(amount);
    return toMoneyString(roundMoney(running).minus(previous));
  });
}

export function settle(
  total: string,
  tenders: TenderDto[],
  rate: string,
  step: string,
  isMember: boolean,
) {
  const khrAtStep = (usd: Money) =>
    usd.times(rate).div(step).round().times(step);
  const totalKhr = khrAtStep(money(total));
  const amountsUsd = allocateCents(
    tenders.map((p) =>
      p.currency === CurrencyCode.USD
        ? money(p.amount)
        : money(p.amount).div(rate),
    ),
  );
  const payments = tenders.map((p, i) => ({
    method: p.method,
    currency: p.currency,
    amount: p.amount,
    direction: PaymentDirection.IN,
    amountUsd: amountsUsd[i]!,
  }));

  const received = sumMoney(amountsUsd);
  const due = money(total).minus(received);
  const usdTender = sumMoney(
    tenders.filter((p) => p.currency === CurrencyCode.USD).map((p) => p.amount),
  );
  const hasKhrTender = tenders.some((p) => p.currency === CurrencyCode.KHR);
  // USD tender settles at face value. Price the remainder in KHR once, so the
  // same quote determines change, exact settlement, and outstanding credit.
  const usdRemainder = money(total).minus(usdTender);
  const rounding =
    hasKhrTender && usdRemainder.gt(0)
      ? usdRemainder.minus(roundMoney(khrAtStep(usdRemainder).div(rate)))
      : ZERO;
  const balance = due.minus(rounding);
  const credit = balance.gt(0) ? balance : ZERO;
  if (credit.gt(0) && !isMember)
    throw new BadRequestException('Only a member can buy on credit');
  const change = balance.lt(0) ? balance.negated() : ZERO;
  if (change.gt(0)) {
    const amount = toMoneyString(change);
    payments.push({
      method: PaymentMethod.CASH,
      currency: CurrencyCode.USD,
      direction: PaymentDirection.CHANGE,
      amount,
      amountUsd: amount,
    });
  }
  const paid = received.minus(change);
  if (
    totalKhr.gte('1e14') ||
    [total, ...amountsUsd, change, paid, credit, rounding.abs()].some((v) =>
      money(v).gte('1e10'),
    )
  ) {
    throw new BadRequestException(
      'Sale exceeds the supported receipt or payment amount',
    );
  }
  return {
    payments,
    totalKhr: totalKhr.toString(),
    roundingUsd: toMoneyString(rounding),
    paidAmount: toMoneyString(paid),
    creditAmount: toMoneyString(credit),
  };
}
