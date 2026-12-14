import { describe, expect, it } from 'vitest';
import { AUDIT_AREAS, withoutSecrets } from './audit-areas.js';

describe('withoutSecrets', () => {
  it('drops password, hashes, tokens, secrets and storage keys at any depth, and keeps the rest', () => {
    const date = new Date('2026-12-11T00:00:00.000Z');
    expect(
      withoutSecrets({
        username: 'dara',
        password: 'x',
        passwordHash: '$2b$...',
        passwordReset: true,
        refreshToken: 't',
        apiSecret: 's',
        imageKey: 'products/1/a.webp',
        deactivatedAt: date,
        nested: { sessionToken: 't', role: 'ADMIN' },
        movements: [{ id: '1', tokenHash: 'h' }],
      }),
    ).toEqual({
      username: 'dara',
      passwordReset: true,
      deactivatedAt: date,
      nested: { role: 'ADMIN' },
      movements: [{ id: '1' }],
    });
  });

  it('passes null and plain values through', () => {
    expect(withoutSecrets(null)).toBeNull();
    expect(withoutSecrets('12.00')).toBe('12.00');
  });
});

describe('AUDIT_AREAS', () => {
  it('puts each entity in exactly one area', () => {
    const entities = Object.values(AUDIT_AREAS).flat();
    expect(new Set(entities).size).toBe(entities.length);
  });
});
