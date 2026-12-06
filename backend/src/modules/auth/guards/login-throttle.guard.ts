import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import type { Request } from 'express';

const WINDOW_MS = 60_000;
const MAX_ATTEMPTS = 5;
const CLEANUP_INTERVAL = 256;

@Injectable()
export class LoginThrottleGuard implements CanActivate {
  private readonly attemptsByIp = new Map<string, number[]>();
  private checkedRequests = 0;

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    const ip = request.ip || request.socket.remoteAddress || 'unknown';
    const now = Date.now();
    const cutoff = now - WINDOW_MS;
    const attempts = (this.attemptsByIp.get(ip) ?? []).filter((time) => time > cutoff);

    if (attempts.length >= MAX_ATTEMPTS) {
      this.attemptsByIp.set(ip, attempts);
      throw new HttpException(
        'Too many login attempts. Try again in a minute.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    attempts.push(now);
    this.attemptsByIp.set(ip, attempts);
    this.cleanupStaleEntries(cutoff);
    return true;
  }

  private cleanupStaleEntries(cutoff: number): void {
    this.checkedRequests += 1;
    if (this.checkedRequests % CLEANUP_INTERVAL !== 0) return;

    for (const [ip, attempts] of this.attemptsByIp) {
      const recentAttempts = attempts.filter((time) => time > cutoff);
      if (recentAttempts.length === 0) {
        this.attemptsByIp.delete(ip);
      } else {
        this.attemptsByIp.set(ip, recentAttempts);
      }
    }
  }
}
