import { ForbiddenException } from '@nestjs/common';

export const UNLOCK_MS = 5 * 60 * 1000;

export function validUnlock(until: Date | null | undefined, now = new Date()) {
  return !!until && until > now;
}

export function adminLocked() {
  return new ForbiddenException({ code: 'ADMIN_LOCKED', message: 'Unlock the Store Admin area to continue.' });
}
