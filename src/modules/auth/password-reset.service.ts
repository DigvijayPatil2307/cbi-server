import { BadRequestException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomInt, randomUUID } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { digestCode, equalDigest, hashPassword } from './auth-crypto';
import { ResetPasswordDto } from './auth.dto';
import { ADMIN_ID } from './session.service';

const MAX_ATTEMPTS = 5;
const CODE_TTL = 10 * 60 * 1000;

@Injectable()
export class PasswordResetService {
  constructor(private readonly db: PrismaService, private readonly config: ConfigService) {}

  async request(email: string) {
    const admin = await this.db.adminAccount.findUnique({ where: { id: ADMIN_ID } });
    if (!admin || admin.email !== email.toLowerCase()) return;
    const secret = this.config.getOrThrow<string>('OTP_SECRET');
    const code = String(randomInt(1_000_000)).padStart(6, '0');
    const challengeId = randomUUID();
    const now = new Date();
    const replacement = {
      challengeId, codeDigest: digestCode(secret, challengeId, code),
      attempts: 0, createdAt: now, expiresAt: new Date(now.getTime() + CODE_TTL),
    };

    const [{ admin_id: reserved } = {}] = await this.db.$queryRaw<{ admin_id: number }[]>`
      INSERT INTO password_resets (admin_id, challenge_id, code_digest, attempts, created_at, expires_at)
      VALUES (${ADMIN_ID}, ${challengeId}, ${replacement.codeDigest}, 0, ${now}, ${replacement.expiresAt})
      ON CONFLICT (admin_id) DO UPDATE SET
        challenge_id = EXCLUDED.challenge_id, code_digest = EXCLUDED.code_digest,
        attempts = 0, created_at = EXCLUDED.created_at, expires_at = EXCLUDED.expires_at
      WHERE password_resets.created_at <= ${new Date(now.getTime() - 60_000)}
      RETURNING admin_id
    `;
    if (!reserved) return;

    try {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + this.config.getOrThrow<string>('RESEND_API_KEY'),
          'Content-Type': 'application/json',
          'Idempotency-Key': 'password-reset/' + challengeId,
        },
        body: JSON.stringify({
          from: this.config.getOrThrow<string>('RESEND_FROM_EMAIL'),
          to: [admin.email],
          subject: 'Shree Ganesh Traders password reset',
          text: 'Your password reset code is ' + code + '. It expires in 10 minutes.',
        }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) throw new Error('Email provider rejected request');
    } catch {
      await this.db.passwordReset.deleteMany({ where: { adminId: ADMIN_ID, challengeId } });
      throw new ServiceUnavailableException('Password reset email is temporarily unavailable.');
    }
  }

  async reset({ email, code, password }: ResetPasswordDto) {
    const reset = await this.db.passwordReset.findUnique({
      where: { adminId: ADMIN_ID },
      include: { admin: { select: { email: true } } },
    });
    const invalid = () => new BadRequestException('The code is invalid or expired.');
    if (!reset || reset.admin.email !== email.toLowerCase()) throw invalid();
    const where = {
      adminId: ADMIN_ID, challengeId: reset.challengeId,
      expiresAt: { gt: new Date() }, attempts: { lt: MAX_ATTEMPTS },
    };
    const digest = digestCode(this.config.getOrThrow<string>('OTP_SECRET'), reset.challengeId, code);
    if (!equalDigest(digest, reset.codeDigest)) {
      await this.db.passwordReset.updateMany({ where, data: { attempts: { increment: 1 } } });
      throw invalid();
    }
    const passwordHash = await hashPassword(password);
    await this.db.$transaction(async (tx) => {
      const consumed = await tx.passwordReset.deleteMany({
        where: { ...where, expiresAt: { gt: new Date() } },
      });
      if (!consumed.count) throw invalid();
      await tx.adminAccount.update({
        where: { id: ADMIN_ID },
        data: { passwordHash, credentialVersion: { increment: 1 } },
      });
      await tx.adminSession.deleteMany({ where: { adminId: ADMIN_ID } });
    });
  }
}
