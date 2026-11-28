import { Body, Controller, Get, Header, HttpCode, Post, Req, Res } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { CookieOptions, Request, Response } from 'express';
import { AuthAttempts } from './auth-attempts.service';
import { PublicRoute, readSessionCookie } from './auth.guard';
import { EmailDto, LoginDto, ResetPasswordDto } from './auth.dto';
import { PasswordResetService } from './password-reset.service';
import { SESSION_COOKIE, SESSION_DURATION, SessionService } from './session.service';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly sessions: SessionService,
    private readonly resets: PasswordResetService,
    private readonly attempts: AuthAttempts,
    private readonly config: ConfigService,
  ) {}

  private cookieOptions(): CookieOptions {
    return { httpOnly: true, sameSite: 'lax', secure: this.config.get('NODE_ENV') === 'production', path: '/' };
  }

  @PublicRoute()
  @Post('login')
  @HttpCode(200)
  async login(@Body() input: LoginDto, @Req() request: Request, @Res({ passthrough: true }) response: Response) {
    this.attempts.check('login:' + request.ip, 15, 15 * 60_000);
    this.attempts.check('login:store', 60, 15 * 60_000);
    const { token, email } = await this.sessions.login(input);
    response.cookie(SESSION_COOKIE, token, { ...this.cookieOptions(), maxAge: SESSION_DURATION });
    return { email };
  }

  @Get('session')
  @Header('Cache-Control', 'no-store')
  session(@Req() request: Request) {
    return this.sessions.current(readSessionCookie(request));
  }

  @PublicRoute()
  @Post('logout')
  @HttpCode(200)
  async logout(@Req() request: Request, @Res({ passthrough: true }) response: Response) {
    await this.sessions.logout(readSessionCookie(request));
    response.clearCookie(SESSION_COOKIE, this.cookieOptions());
    return { signedOut: true };
  }

  @PublicRoute()
  @Post('forgot-password')
  @HttpCode(200)
  async forgot(@Body() input: EmailDto, @Req() request: Request) {
    this.attempts.check('forgot:' + request.ip, 5, 15 * 60_000);
    await this.resets.request(input.email);
    return { message: 'If the account exists, a reset code has been requested.' };
  }

  @PublicRoute()
  @Post('reset-password')
  @HttpCode(200)
  async reset(@Body() input: ResetPasswordDto, @Req() request: Request) {
    this.attempts.check('reset:' + request.ip, 20, 15 * 60_000);
    await this.resets.reset(input);
    return { message: 'Password updated. Sign in with your new password.' };
  }
}
