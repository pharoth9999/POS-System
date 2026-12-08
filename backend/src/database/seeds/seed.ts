import bcrypt from 'bcrypt';
import type { EntityManager, ObjectLiteral, EntityTarget } from 'typeorm';
import { BCRYPT_ROUNDS } from '../../common/constants.js';
import { CurrencyCode } from '../../common/enums/currency-code.enum.js';
import { Role } from '../../common/enums/role.enum.js';
import { Category } from '../../modules/categories/entities/category.entity.js';
import { Location, LocationType } from '../../modules/locations/entities/location.entity.js';
import { MemberLevel } from '../../modules/members/entities/member-level.entity.js';
import {
  formatMemberCode,
  MEMBER_CODE_SEQUENCE,
  Member,
} from '../../modules/members/entities/member.entity.js';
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

const SAMPLE_MEMBERS: Array<
  Pick<Member, 'name' | 'phone'> &
    Partial<Pick<Member, 'visitCount' | 'totalSpend' | 'debtBalance'>>
> = [
  { name: 'សុខ ដារ៉ា', phone: '012345678' },
  { name: 'ចាន់ សុភា', phone: '015223344' },
  { name: 'លី វិសាល', phone: '077889900' },
  {
    name: 'Test Debt Member',
    phone: '099887766',
    visitCount: 2,
    totalSpend: '120.00',
    debtBalance: '45.00',
  },
];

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
      if (await rates.existsBy(pair)) {
        console.log('USD/KHR exchange rate already exists, skipped');
      } else {
        await rates.insert({
          ...pair,
          rate: USD_KHR_RATE,
          source: RateSource.MANUAL,
          effectiveFrom: new Date(),
          createdBy: admin.id,
        });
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
