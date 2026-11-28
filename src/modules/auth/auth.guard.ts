import { CanActivate, createParamDecorator, ExecutionContext, ForbiddenException, Injectable, SetMetadata } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import type { Request, Response } from 'express';
import { SESSION_COOKIE, SessionService, type WorkspaceIdentity } from './session.service';
import { adminLocked, validUnlock } from './admin-unlock';

export const PublicRoute = () => SetMetadata('publicRoute', true);
export const AdminOnly = (unlock = false) => SetMetadata('adminAccess', unlock ? 'unlocked' : 'admin');
type WorkspaceRequest = Request & { workspaceIdentity: WorkspaceIdentity };
export const WorkspaceUser = createParamDecorator((_data, context: ExecutionContext) =>
  context.switchToHttp().getRequest<WorkspaceRequest>().workspaceIdentity,
);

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
    context.switchToHttp().getResponse<Response>().setHeader('Cache-Control', 'no-store');
    if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method)) {
      const origins = this.config.get<string>('CORS_ALLOWED_ORIGINS', 'http://localhost:3000').split(',').map((origin) => origin.trim());
      if (request.headers['sec-fetch-site'] === 'cross-site' ||
          (request.headers.origin && !origins.includes(request.headers.origin))) {
        throw new ForbiddenException('Request origin is not allowed.');
      }
    }
    if (this.reflector.getAllAndOverride('publicRoute', [context.getHandler(), context.getClass()])) return true;
    const identity = await this.sessions.current(readSessionCookie(request));
    const access = this.reflector.getAllAndOverride<string>('adminAccess', [context.getHandler(), context.getClass()]);
    if (access && identity.role !== 'ADMIN') throw new ForbiddenException('Store Admin access is required.');
    if (access === 'unlocked' && !validUnlock(identity.unlockedUntil)) throw adminLocked();
    (request as WorkspaceRequest).workspaceIdentity = identity;
    return true;
  }
}
