import { UnauthorizedException } from '@nestjs/common';
import { createHmac } from 'node:crypto';
import { Role } from '../../common/enums/role.enum.js';
import { AuthService } from './auth.service.js';

const SECRET = 'auth-service-test-secret-that-is-long-enough';
const header = { alg: 'HS256', typ: 'JWT' };

const encode = (value: string) => Buffer.from(value).toString('base64url');

const makeToken = (payloadJson: string, jwtHeader: object = header, secret = SECRET): string => {
  const input = `${encode(JSON.stringify(jwtHeader))}.${encode(payloadJson)}`;
  const signature = createHmac('sha256', secret).update(input).digest('base64url');
  return `${input}.${signature}`;
};

describe('AuthService JWT verification', () => {
  const user = {
    id: '42',
    username: 'cashier',
    fullName: 'Test Cashier',
    role: Role.CASHIER,
    isActive: true,
  };
  const users = { findOneBy: vi.fn() };
  const audits = { insert: vi.fn() };
  const config = { get: vi.fn(() => ({ secret: SECRET, expiresIn: '12h' })) };
  const service = new AuthService(users as never, audits as never, config as never);

  beforeEach(() => {
    users.findOneBy.mockReset().mockResolvedValue(user);
  });

  const validPayload = (claims: Record<string, unknown> = {}) =>
    JSON.stringify({ sub: user.id, role: Role.CASHIER, exp: Math.floor(Date.now() / 1000) + 60, ...claims });

  it('accepts a valid JWT with an allowed role and future expiration', async () => {
    await expect(service.me(makeToken(validPayload()))).resolves.toMatchObject({
      id: user.id,
      role: Role.CASHIER,
    });
  });

  it.each([
    ['missing sub', { sub: undefined }],
    ['empty sub', { sub: '' }],
    ['non-string sub', { sub: 42 }],
    ['missing role', { role: undefined }],
    ['non-string role', { role: 7 }],
    ['invalid role', { role: 'superadmin' }],
    ['missing exp', { exp: undefined }],
    ['string exp', { exp: 'tomorrow' }],
    ['string NaN exp', { exp: 'NaN' }],
    ['decimal exp', { exp: Math.floor(Date.now() / 1000) + 60.5 }],
    ['expired exp', { exp: Math.floor(Date.now() / 1000) - 1 }],
  ])('rejects %s', async (_case, claims) => {
    const token = makeToken(validPayload(claims));
    await expect(service.me(token)).rejects.toBeInstanceOf(UnauthorizedException);
    expect(users.findOneBy).not.toHaveBeenCalled();
  });

  it.each(['NaN', 'Infinity', '-Infinity'])('rejects non-JSON numeric expiration %s', async (exp) => {
    const payload = validPayload().replace(/"exp":\d+/, `"exp":${exp}`);
    await expect(service.me(makeToken(payload))).rejects.toBeInstanceOf(UnauthorizedException);
    expect(users.findOneBy).not.toHaveBeenCalled();
  });

  it('rejects an invalid signature', async () => {
    const token = makeToken(validPayload(), header, 'a-different-signing-secret');
    await expect(service.me(token)).rejects.toBeInstanceOf(UnauthorizedException);
    expect(users.findOneBy).not.toHaveBeenCalled();
  });

  it('rejects a JWT with an unsupported algorithm', async () => {
    const token = makeToken(validPayload(), { alg: 'none', typ: 'JWT' });
    await expect(service.me(token)).rejects.toBeInstanceOf(UnauthorizedException);
    expect(users.findOneBy).not.toHaveBeenCalled();
  });
});
