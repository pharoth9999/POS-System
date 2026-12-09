import type { DataSource } from 'typeorm';
import { money } from '../src/common/money/money.js';
import { MemberLevel } from '../src/modules/members/entities/member-level.entity.js';

/** Read the USD thresholds from the test database so custom tiers need no reseeding. */
export async function readMemberTiers(db: DataSource) {
  const levels = await db.getRepository(MemberLevel).find();
  const silver = levels.find((level) => level.name === 'Silver');
  const gold = levels.find((level) => level.name === 'Gold');
  const diamond = levels.find((level) => level.name === 'Diamond');

  if (
    !silver ||
    !gold ||
    !diamond ||
    money(silver.minTotalSpend).lt(0) ||
    !money(silver.minTotalSpend).lt(gold.minTotalSpend) ||
    !money(gold.minTotalSpend).lt(diamond.minTotalSpend)
  ) {
    throw new Error(
      'Member tier E2E tests need Silver, Gold and Diamond with ascending USD thresholds',
    );
  }
  return { silver, gold, diamond };
}
