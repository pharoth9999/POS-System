import { HttpException, HttpStatus, type ExecutionContext } from '@nestjs/common';
import { LoginThrottleGuard } from './login-throttle.guard.js';

const contextForIp = (ip: string) =>
  ({ switchToHttp: () => ({ getRequest: () => ({ ip, socket: { remoteAddress: ip } }) }) }) as ExecutionContext;

const expectRateLimited = (attempt: () => boolean) => {
  try {
    attempt();
    throw new Error('Expected login attempt to be rate-limited');
  } catch (error) {
    expect(error).toBeInstanceOf(HttpException);
    expect((error as HttpException).getStatus()).toBe(HttpStatus.TOO_MANY_REQUESTS);
  }
};

describe('LoginThrottleGuard', () => {
  const originalNow = Date.now;
  let now: number;
  let guard: LoginThrottleGuard;

  beforeEach(() => {
    now = 1_800_000_000_000;
    Date.now = () => now;
    guard = new LoginThrottleGuard();
  });

  afterEach(() => {
    Date.now = originalNow;
  });

  it('allows five login attempts per IP in a rolling minute', () => {
    const context = contextForIp('192.0.2.10');
    for (let attempt = 0; attempt < 5; attempt += 1) {
      expect(guard.canActivate(context)).toBe(true);
    }
    expectRateLimited(() => guard.canActivate(context));
  });

  it('tracks each IP separately', () => {
    const firstIp = contextForIp('192.0.2.10');
    for (let attempt = 0; attempt < 5; attempt += 1) guard.canActivate(firstIp);

    expect(guard.canActivate(contextForIp('192.0.2.11'))).toBe(true);
  });

  it('allows attempts again after the minute window passes', () => {
    const context = contextForIp('192.0.2.10');
    for (let attempt = 0; attempt < 5; attempt += 1) guard.canActivate(context);
    expectRateLimited(() => guard.canActivate(context));

    now += 60_001;
    expect(guard.canActivate(context)).toBe(true);
  });
});
