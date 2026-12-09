import bcrypt from 'bcrypt';
import type { EntityManager, ObjectLiteral, EntityTarget } from 'typeorm';
import { BCRYPT_ROUNDS } from '../../common/constants.js';
import { CurrencyCode } from '../../common/enums/currency-code.enum.js';
import { PaymentMethod } from '../../common/enums/payment-method.enum.js';
import { Role } from '../../common/enums/role.enum.js';
import { money, toMoneyString } from '../../common/money/money.js';
import { Category } from '../../modules/categories/entities/category.entity.js';
import { DebtPayment } from '../../modules/debts/entities/debt-payment.entity.js';
import { Location, LocationType } from '../../modules/locations/entities/location.entity.js';
import { MemberLevel } from '../../modules/members/entities/member-level.entity.js';
import {
  formatMemberCode,
  MEMBER_CODE_SEQUENCE,
  Member,
} from '../../modules/members/entities/member.entity.js';
import { PaymentDirection, SalePayment } from '../../modules/sales/entities/sale-payment.entity.js';
import { RECEIPT_NO_SEQUENCE, Sale, SaleStatus } from '../../modules/sales/entities/sale.entity.js';
import { ExchangeRate, RateSource } from '../../modules/settings/entities/exchange-rate.entity.js';
import { Unit } from '../../modules/units/entities/unit.entity.js';
import { User } from '../../modules/users/entities/user.entity.js';
import { AppDataSource } from '../data-source.js';

/**
 * Idempotent seed: safe to run repeatedly. It creates missing rows and never
 * overwrites existing ones (including the admin's password and level thresholds).
 */
const LOCATIONS: Array<Pick<Location, 'code' | 'name' | 'type' | 'canSell'>> = [
  { code: 'WH_A', name: 'ឃ្លាំងពូជា', type: LocationType.WAREHOUSE, canSell: false },
  { code: 'WH_B', name: 'ផ្ទះ', type: LocationType.WAREHOUSE, canSell: false },
  { code: 'SHOP_C', name: 'ផ្សារ', type: LocationType.SHOP, canSell: true },
  // Virtual location that holds stock while a transfer is on the road.
  { code: 'IN_TRANSIT', name: 'In Transit', type: LocationType.TRANSIT, canSell: false },
];

/** Labels only, no discounts. Starting thresholds (USD); the admin changes them later. */
const MEMBER_LEVELS: Array<Pick<MemberLevel, 'name' | 'minTotalSpend' | 'sortOrder'>> = [
  { name: 'Silver', minTotalSpend: '10000.00', sortOrder: 1 },
  { name: 'Gold', minTotalSpend: '50000.00', sortOrder: 2 },
  { name: 'Diamond', minTotalSpend: '100000.00', sortOrder: 3 },
];

const UNITS: Array<Pick<Unit, 'nameKm' | 'nameEn' | 'abbreviation'>> = [
  { nameKm: 'គ្រឿង', nameEn: 'Item', abbreviation: 'item' },
  { nameKm: 'គ្រាប់', nameEn: 'Each', abbreviation: 'ea' },
  { nameKm: 'ដុំ', nameEn: 'Piece', abbreviation: 'pc' },
  { nameKm: 'ប្រអប់', nameEn: 'Box', abbreviation: 'box' },
  { nameKm: 'កេស', nameEn: 'Case', abbreviation: 'cs' },
];

const CATEGORIES: Array<Pick<Category, 'nameKm' | 'nameEn'>> = [
  { nameKm: 'ឆ្នាំងបាយ', nameEn: 'Rice cookers' },
  { nameKm: 'កង្ហារ', nameEn: 'Fans' },
  { nameKm: 'សោរ', nameEn: 'Locks' },
  { nameKm: 'ខ្សែរភ្លើង', nameEn: 'Electrical wires' },
  { nameKm: 'ភេសជ្ជៈ', nameEn: 'Drinks' },
];

/** Starting USD -> KHR rate (riel per dollar). */
const USD_KHR_RATE = '4100.0000';

const TEST_DEBT_MEMBER_PHONE = '099887766';
const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;

const SAMPLE_DEBT_MEMBER_SALES = [
  { total: '70.00', paidAmount: '50.00', creditAmount: '20.00', ageMs: 5 * DAY_MS },
  { total: '50.00', paidAmount: '0.00', creditAmount: '50.00', ageMs: 2 * DAY_MS },
] as const;

const SAMPLE_DEBT_PAYMENTS = [
  {
    method: PaymentMethod.CASH,
    currency: CurrencyCode.USD,
    amountUsd: '15.00',
    note: 'Partial cash repayment',
    ageMs: DAY_MS,
  },
  {
    method: PaymentMethod.KHQR,
    currency: CurrencyCode.KHR,
    amountUsd: '10.00',
    note: 'Paid via KHQR',
    ageMs: 6 * HOUR_MS,
  },
] as const;

const SAMPLE_MEMBERS: Array<
  Pick<Member, 'name' | 'phone'> &
    Partial<Pick<Member, 'visitCount' | 'totalSpend' | 'debtBalance'>>
> = [
  { name: 'សុខ ដារ៉ា', phone: '012345678' },
  { name: 'ចាន់ សុភា', phone: '015223344' },
  { name: 'លី វិសាល', phone: '077889900' },
  {
    name: 'Test Debt Member',
    phone: TEST_DEBT_MEMBER_PHONE,
    visitCount: 2,
    totalSpend: '120.00',
    debtBalance: '45.00',
  },
];

/** Seeds sample purchases and debt payments for the test debt member if none exist yet. */
async function seedTestDebtMemberHistory(
  manager: EntityManager,
  member: Member,
  adminId: string,
  rate: ExchangeRate,
): Promise<{ sales: number; debtPayments: number }> {
  const salesRepo = manager.getRepository(Sale);
  const debtPaymentsRepo = manager.getRepository(DebtPayment);
  const now = Date.now();
  let newSales = 0;
  let newDebtPayments = 0;

  if (!(await salesRepo.existsBy({ memberId: member.id }))) {
    const shop = await manager.getRepository(Location).findOneByOrFail({ canSell: true });
    for (const sample of SAMPLE_DEBT_MEMBER_SALES) {
      const [receipt] = (await manager.query(
        `SELECT nextval('${RECEIPT_NO_SEQUENCE}')::text AS seq`,
      )) as Array<{ seq: string }>;
      const sale = await salesRepo.save(
        salesRepo.create({
          receiptNo: `RC-${receipt!.seq.padStart(6, '0')}`,
          locationId: shop.id,
          cashierId: adminId,
          memberId: member.id,
          total: sample.total,
          paidAmount: sample.paidAmount,
          creditAmount: sample.creditAmount,
          exchangeRateId: rate.id,
          rate: rate.rate,
          totalKhr: money(sample.total).times(rate.rate).round().toFixed(0),
          roundingUsd: '0.00',
          status: SaleStatus.COMPLETED,
          createdAt: new Date(now - sample.ageMs),
        }),
      );
      if (money(sample.paidAmount).gt(0)) {
        await manager.insert(SalePayment, {
          saleId: sale.id,
          method: PaymentMethod.CASH,
          direction: PaymentDirection.IN,
          currency: CurrencyCode.USD,
          amount: sample.paidAmount,
          exchangeRateId: rate.id,
          rate: rate.rate,
          amountUsd: sample.paidAmount,
        });
      }
      newSales += 1;
    }
  }

  if (!(await debtPaymentsRepo.existsBy({ memberId: member.id }))) {
    for (const payment of SAMPLE_DEBT_PAYMENTS) {
      const amount =
        payment.currency === CurrencyCode.KHR
          ? toMoneyString(money(payment.amountUsd).times(rate.rate))
          : payment.amountUsd;
      await debtPaymentsRepo.insert({
        memberId: member.id,
        method: payment.method,
        currency: payment.currency,
        amount,
        exchangeRateId: rate.id,
        rate: rate.rate,
        amountUsd: payment.amountUsd,
        receivedBy: adminId,
        note: payment.note,
        createdAt: new Date(now - payment.ageMs),
      });
      newDebtPayments += 1;
    }
  }

  return { sales: newSales, debtPayments: newDebtPayments };
}

/** INSERT ... ON CONFLICT DO NOTHING on the table's unique key. Returns how many were new. */
async function insertMissing<T extends ObjectLiteral>(
  manager: EntityManager,
  entity: EntityTarget<T>,
  rows: T[],
): Promise<number> {
  const result = await manager
    .createQueryBuilder()
    .insert()
    .into(entity)
    .values(rows)
    .orIgnore()
    .returning('*')
    .execute();
  return (result.raw as unknown[]).length;
}

async function seed(): Promise<void> {
  const adminUsername = (process.env.ADMIN_USERNAME ?? 'admin').trim().toLowerCase();
  const adminPassword = process.env.ADMIN_PASSWORD;
  if (!adminPassword || adminPassword.length < 8) {
    throw new Error('Set ADMIN_PASSWORD (min 8 chars) in .env before seeding');
  }

  await AppDataSource.initialize();
  try {
    await AppDataSource.transaction(async (manager) => {
      console.log(`Locations: ${await insertMissing(manager, Location, LOCATIONS)} new`);
      console.log(`Member levels: ${await insertMissing(manager, MemberLevel, MEMBER_LEVELS)} new`);
      console.log(`Units: ${await insertMissing(manager, Unit, UNITS)} new`);
      console.log(`Categories: ${await insertMissing(manager, Category, CATEGORIES)} new`);

      const users = manager.getRepository(User);
      let admin = await users.findOneBy({ username: adminUsername });
      if (admin) {
        console.log(`Admin "${adminUsername}" already exists, skipped`);
      } else {
        admin = await users.save(
          users.create({
            username: adminUsername,
            fullName: 'Administrator',
            role: Role.ADMIN,
            passwordHash: await bcrypt.hash(adminPassword, BCRYPT_ROUNDS),
          }),
        );
        console.log(`Admin "${adminUsername}" created (id ${admin.id})`);
      }

      // exchange_rates is append-only, so only add the first rate if none exists yet.
      const rates = manager.getRepository(ExchangeRate);
      const pair = { fromCurrency: CurrencyCode.USD, toCurrency: CurrencyCode.KHR };
      let currentRate = await rates.findOne({
        where: pair,
        order: { effectiveFrom: 'DESC', id: 'DESC' },
      });
      if (currentRate) {
        console.log('USD/KHR exchange rate already exists, skipped');
      } else {
        currentRate = await rates.save(
          rates.create({
            ...pair,
            rate: USD_KHR_RATE,
            source: RateSource.MANUAL,
            effectiveFrom: new Date(),
            createdBy: admin.id,
          }),
        );
        console.log(`USD/KHR exchange rate ${USD_KHR_RATE} created`);
      }

      const members = manager.getRepository(Member);
      let newMembers = 0;
      for (const sample of SAMPLE_MEMBERS) {
        if (sample.phone && (await members.existsBy({ phone: sample.phone }))) {
          continue;
        }
        const [row] = (await manager.query(
          `SELECT nextval('${MEMBER_CODE_SEQUENCE}')::text AS seq`,
        )) as Array<{ seq: string }>;
        await members.insert({
          code: formatMemberCode(row!.seq),
          name: sample.name,
          phone: sample.phone,
          visitCount: sample.visitCount ?? 0,
          totalSpend: sample.totalSpend ?? '0.00',
          debtBalance: sample.debtBalance ?? '0.00',
          createdBy: admin.id,
        });
        newMembers += 1;
      }
      console.log(`Members: ${newMembers} new`);

      const debtMember = await members.findOneBy({ phone: TEST_DEBT_MEMBER_PHONE });
      if (debtMember) {
        const seeded = await seedTestDebtMemberHistory(manager, debtMember, admin.id, currentRate);
        console.log(
          `Test debt member history: ${seeded.sales} sales, ${seeded.debtPayments} debt payments`,
        );
      }
    });

    const locations = await AppDataSource.getRepository(Location).find({ order: { id: 'ASC' } });
    console.log(`Locations: ${locations.map((l) => `${l.code} (${l.name})`).join(', ')}`);
  } finally {
    await AppDataSource.destroy();
  }
}

seed().catch((error: unknown) => {
  console.error('Seed failed:', error);
  process.exitCode = 1;
});
