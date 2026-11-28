import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AuthController } from './auth.controller';
import { AuthGuard } from './auth.guard';
import { AuthAttempts } from './auth-attempts.service';
import { PasswordResetService } from './password-reset.service';
import { SessionService } from './session.service';
import { DraftsController } from './drafts.controller';
import { ProfileController } from './profile.controller';
import { BrandingController } from './branding.controller';
import { StaffController } from './staff.controller';

@Module({
  controllers: [AuthController, DraftsController, ProfileController, BrandingController, StaffController],
  providers: [
    SessionService,
    PasswordResetService,
    AuthAttempts,
    { provide: APP_GUARD, useClass: AuthGuard },
  ],
})
export class AuthModule {}
