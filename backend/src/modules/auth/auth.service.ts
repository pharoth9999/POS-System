import { BadRequestException, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import bcrypt from 'bcrypt';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { Repository } from 'typeorm';
import { BCRYPT_ROUNDS } from '../../common/constants.js';
import { Role } from '../../common/enums/role.enum.js';
import type { AppConfig } from '../../config/configuration.js';
import { AuditLog } from '../audit/entities/audit-log.entity.js';
import { User } from '../users/entities/user.entity.js';

export interface AuthUser {
  id: string;
  username: string;
  full_name: string;
  role: User['role'];
}

interface JwtPayload {
  sub: string;
  role: User['role'];
  exp: number;
}

@Injectable()
export class AuthService {
  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(AuditLog) private readonly audits: Repository<AuditLog>,
    private readonly config: ConfigService<AppConfig, true>,
  ) {}

  async login(username: string, password: string): Promise<{ user: AuthUser; token: string }> {
    const user = await this.users
      .createQueryBuilder('user')
      .addSelect('user.passwordHash')
      .where('user.username = :username', { username: username.trim().toLowerCase() })
      .getOne();
    if (!user || !user.isActive || !(await bcrypt.compare(password, user.passwordHash))) {
      throw new UnauthorizedException('Invalid username or password');
    }

    user.lastLoginAt = new Date();
    await this.users.save(user);
    await this.audit(user.id, 'LOGIN');
    return { user: this.toAuthUser(user), token: this.sign(user) };
  }

  async logout(token?: string): Promise<void> {
    let payload: JwtPayload | null = null;
    if (token) {
      try {
        payload = this.verify(token);
      } catch {
        // Logout must still clear a stale or malformed cookie.
      }
    }
    await this.audit(payload?.sub ?? null, 'LOGOUT');
  }

  async me(token?: string): Promise<AuthUser> {
    if (!token) throw new UnauthorizedException();
    const payload = this.verify(token);
    return this.authenticatePayload(payload);
  }

  async authenticatePayload(payload: unknown): Promise<AuthUser> {
    let claims: JwtPayload;
    try {
      claims = this.validatePayload(payload);
    } catch {
      throw new UnauthorizedException();
    }

    const user = await this.users.findOneBy({ id: claims.sub, isActive: true });
    if (!user) throw new UnauthorizedException();
    return this.toAuthUser(user);
  }

  async changePassword(userId: string, oldPassword: string, newPassword: string): Promise<void> {
    const user = await this.users
      .createQueryBuilder('user')
      .addSelect('user.passwordHash')
      .where('user.id = :userId', { userId })
      .andWhere('user.isActive = true')
      .getOne();

    if (!user || !(await bcrypt.compare(oldPassword, user.passwordHash))) {
      throw new BadRequestException('Current password is incorrect');
    }

    user.passwordHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
    await this.users.save(user);
    await this.audit(user.id, 'PASSWORD_CHANGE');
  }

  private toAuthUser(user: User): AuthUser {
    return { id: user.id, username: user.username, full_name: user.fullName, role: user.role };
  }

  private async audit(userId: string | null, action: string): Promise<void> {
    await this.audits.insert({ userId, action, entity: 'auth', entityId: userId, before: null, after: null });
  }

  private sign(user: User): string {
    const secret = this.config.get('jwt', { infer: true }).secret;
    const expiresIn = this.config.get('jwt', { infer: true }).expiresIn;
    if (!/^\d+[smhd]$/.test(expiresIn)) throw new Error('JWT_EXPIRES_IN must use a duration such as 12h');
    const multiplier = { s: 1, m: 60, h: 3600, d: 86400 }[expiresIn.at(-1)! as 's' | 'm' | 'h' | 'd'];
    const payload: JwtPayload = {
      sub: user.id,
      role: user.role,
      exp: Math.floor(Date.now() / 1000) + Number.parseInt(expiresIn, 10) * multiplier,
    };
    const header = this.encode({ alg: 'HS256', typ: 'JWT' });
    const body = this.encode(payload);
    const input = `${header}.${body}`;
    return `${input}.${this.signature(secret, input)}`;
  }

  private verify(token: string): JwtPayload {
    const [header, body, signature, ...extra] = token.split('.');
    const secret = this.config.get('jwt', { infer: true }).secret;

    if (!header || !body || !signature || extra.length > 0) {
      throw new UnauthorizedException();
    }

    const expected = Buffer.from(this.signature(secret, `${header}.${body}`));
    const actual = Buffer.from(signature);
    if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
      throw new UnauthorizedException();
    }

    try {
      const parsedHeader: unknown = JSON.parse(
        Buffer.from(header, 'base64url').toString(),
      );

      if (
        typeof parsedHeader !== 'object' ||
        parsedHeader === null ||
        Array.isArray(parsedHeader) ||
        (parsedHeader as Record<string, unknown>).alg !== 'HS256' ||
        (parsedHeader as Record<string, unknown>).typ !== 'JWT'
      ) {
        throw new Error('Invalid JWT header');
      }

      const decoded: unknown = JSON.parse(Buffer.from(body, 'base64url').toString());
      return this.validatePayload(decoded);
    } catch {
      throw new UnauthorizedException();
    }
  }

  private validatePayload(decoded: unknown): JwtPayload {
    if (typeof decoded !== 'object' || decoded === null || Array.isArray(decoded)) {
      throw new Error('Invalid JWT payload');
    }

    const payload = decoded as Record<string, unknown>;
    const now = Math.floor(Date.now() / 1000);
    const validSubject = typeof payload.sub === 'string' && payload.sub.length > 0;
    const validRole =
      typeof payload.role === 'string' && Object.values(Role).includes(payload.role as Role);
    const validExpiration =
      typeof payload.exp === 'number' &&
      Number.isFinite(payload.exp) &&
      Number.isInteger(payload.exp) &&
      payload.exp > now;

    if (!validSubject || !validRole || !validExpiration) throw new Error('Invalid JWT payload');

    return {
      sub: payload.sub as string,
      role: payload.role as User['role'],
      exp: payload.exp as number,
    };
  }

  private encode(value: object): string {
    return Buffer.from(JSON.stringify(value)).toString('base64url');
  }

  private signature(secret: string, input: string): string {
    return createHmac('sha256', secret).update(input).digest('base64url');
  }
}
