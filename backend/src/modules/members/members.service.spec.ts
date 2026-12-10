import { describe, expect, it } from 'vitest';
import type { MemberLevel } from './entities/member-level.entity.js';
import { formatMemberCode } from './entities/member.entity.js';
import {
  resolveMemberLevel,
  validateMemberLevelOrder,
} from './members.service.js';

const levels: MemberLevel[] = [
  { id: '1', name: 'Silver', minTotalSpend: '10000.00', sortOrder: 1 },
  { id: '2', name: 'Gold', minTotalSpend: '50000.00', sortOrder: 2 },
  { id: '3', name: 'Diamond', minTotalSpend: '100000.00', sortOrder: 3 },
];

describe('resolveMemberLevel', () => {
  it('returns null when totalSpend is below every threshold', () => {
    expect(resolveMemberLevel('0.00', levels)).toBeNull();
    expect(resolveMemberLevel('9999.99', levels)).toBeNull();
  });

  it('matches Silver at 10000.00 and just below Gold', () => {
    expect(resolveMemberLevel('10000.00', levels)?.name).toBe('Silver');
    expect(resolveMemberLevel('49999.99', levels)?.name).toBe('Silver');
  });

  it('matches Gold at 50000.00 and just below Diamond', () => {
    expect(resolveMemberLevel('50000.00', levels)?.name).toBe('Gold');
    expect(resolveMemberLevel('99999.99', levels)?.name).toBe('Gold');
  });

  it('matches Diamond at 100000.00 and above', () => {
    expect(resolveMemberLevel('100000.00', levels)?.name).toBe('Diamond');
    expect(resolveMemberLevel('250000.50', levels)?.name).toBe('Diamond');
  });

  it('handles unsorted levels and empty level lists', () => {
    expect(resolveMemberLevel('60000.00', [...levels].reverse())?.name).toBe(
      'Gold',
    );
    expect(resolveMemberLevel('100000.00', [])).toBeNull();
  });
});

describe('formatMemberCode', () => {
  it('pads sequence numbers to 5 digits and keeps longer numbers intact', () => {
    expect(formatMemberCode('1')).toBe('MBR-00001');
    expect(formatMemberCode(42)).toBe('MBR-00042');
    expect(formatMemberCode('100000')).toBe('MBR-100000');
  });
});

describe('validateMemberLevelOrder', () => {
  it('accepts strictly increasing thresholds including 0.00 for the lowest tier', () => {
    expect(validateMemberLevelOrder(levels)).toBeNull();
    expect(
      validateMemberLevelOrder([
        { name: 'Silver', minTotalSpend: '0.00' },
        { name: 'Gold', minTotalSpend: '0.01' },
        { name: 'Diamond', minTotalSpend: '1.00' },
      ]),
    ).toBeNull();
  });

  it('rejects equal or inverted adjacent thresholds', () => {
    expect(
      validateMemberLevelOrder([
        { name: 'Silver', minTotalSpend: '50000.00' },
        { name: 'Gold', minTotalSpend: '50000.00' },
        { name: 'Diamond', minTotalSpend: '100000.00' },
      ]),
    ).toContain('Gold');

    expect(
      validateMemberLevelOrder([
        { name: 'Silver', minTotalSpend: '10000.00' },
        { name: 'Gold', minTotalSpend: '120000.00' },
        { name: 'Diamond', minTotalSpend: '100000.00' },
      ]),
    ).toContain('Diamond');
  });
});
