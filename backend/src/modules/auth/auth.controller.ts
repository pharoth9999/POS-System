import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Patch,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { ConfigService } from '@nestjs/config';
import type { AppConfig } from '../../config/configuration.js';
import { Public } from '../../common/decorators/public.decorator.js';
import type { AuthUser } from './auth.service.js';
import { AuthService } from './auth.service.js';
import { ChangePasswordDto } from './dto/change-password.dto.js';
import { LoginDto } from './dto/login.dto.js';
import { LoginThrottleGuard } from './guards/login-throttle.guard.js';

const COOKIE_NAME = 'access_token';
const COOKIE_MAX_AGE = 12 * 60 * 60 * 1000;

@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly config: ConfigService<AppConfig, true>,
  ) {}

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @Public()
  @UseGuards(LoginThrottleGuard)
  async login(@Body() dto: LoginDto, @Res({ passthrough: true }) response: Response) {
    const { user, token } = await this.auth.login(dto.username, dto.password);
    response.cookie(COOKIE_NAME, token, this.cookieOptions());
    return user;
  }

  @Post('logout')
  @Public()
  async logout(@Req() request: Request, @Res({ passthrough: true }) response: Response) {
    await this.auth.logout(request.cookies?.[COOKIE_NAME]);
    response.clearCookie(COOKIE_NAME, this.cookieOptions());
    return { success: true };
  }

  @Get('me')
  me(@Req() request: Request & { user: AuthUser }) {
    return request.user;
  }

  @Patch('password')
  async changePassword(
    @Req() request: Request & { user: AuthUser },
    @Body() dto: ChangePasswordDto,
  ) {
    await this.auth.changePassword(request.user.id, dto.oldPassword, dto.newPassword);
    return { success: true };
  }

  private cookieOptions() {
    return {
      httpOnly: true,
      sameSite: 'lax' as const,
      secure: this.config.get('cookieSecure', { infer: true }),
      maxAge: COOKIE_MAX_AGE,
      path: '/',
    };
  }
}
