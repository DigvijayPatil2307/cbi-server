import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AuthController } from './auth.controller';
import { AuthGuard } from './auth.guard';
import { AuthAttempts } from './auth-attempts.service';
import { PasswordResetService } from './password-reset.service';
import { SessionService } from './session.service';
import { DraftsController } from './drafts.controller';

@Module({
  controllers: [AuthController, DraftsController],
  providers: [
    SessionService,
    PasswordResetService,
    AuthAttempts,
    { provide: APP_GUARD, useClass: AuthGuard },
  ],
})
export class AuthModule {}
