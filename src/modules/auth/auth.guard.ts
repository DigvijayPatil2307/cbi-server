import { CanActivate, ExecutionContext, ForbiddenException, Injectable, SetMetadata } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { SESSION_COOKIE, SessionService } from './session.service';

export const PublicRoute = () => SetMetadata('publicRoute', true);

export function readSessionCookie(request: Request) {
  const prefix = SESSION_COOKIE + '=';
  return request.headers.cookie?.split(';').map((value) => value.trim())
    .find((value) => value.startsWith(prefix))?.slice(prefix.length);
}

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly sessions: SessionService,
    private readonly config: ConfigService,
  ) {}

  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<Request>();
    if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method)) {
      const origins = this.config.get<string>('CORS_ALLOWED_ORIGINS', 'http://localhost:3000').split(',').map((origin) => origin.trim());
      if (request.headers['sec-fetch-site'] === 'cross-site' ||
          (request.headers.origin && !origins.includes(request.headers.origin))) {
        throw new ForbiddenException('Request origin is not allowed.');
      }
    }
    if (this.reflector.getAllAndOverride('publicRoute', [context.getHandler(), context.getClass()])) return true;
    await this.sessions.current(readSessionCookie(request));
    return true;
  }
}
