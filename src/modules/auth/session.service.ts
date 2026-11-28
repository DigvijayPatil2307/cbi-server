import { BadRequestException, ConflictException, Injectable, OnApplicationBootstrap, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomBytes } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { hashPassword, hashSession, verifyPassword } from './auth-crypto';
import { ChangePasswordDto, LoginDto } from './auth.dto';
import { adminLocked, UNLOCK_MS } from './admin-unlock';

export const ADMIN_ID = 1;
export const SESSION_COOKIE = 'sg_admin_session';
export const SESSION_DURATION = 8 * 60 * 60 * 1000;
export type WorkspaceIdentity = { id: number; email: string; role: 'ADMIN' | 'STAFF'; credentialVersion?: number; unlockedUntil?: Date | null; unlockVersion?: number };

@Injectable()
export class SessionService implements OnApplicationBootstrap {
  private readonly fallbackHash = hashPassword(randomBytes(32).toString('hex'));

  constructor(private readonly db: PrismaService, private readonly config: ConfigService) {}

  async onApplicationBootstrap() {
    if (await this.db.adminAccount.findUnique({ where: { id: ADMIN_ID }, select: { id: true } })) return;
    const email = this.config.getOrThrow<string>('ADMIN_EMAIL').trim().toLowerCase();
    const configuredHash = this.config.get<string>('ADMIN_INITIAL_PASSWORD_HASH');
    if (configuredHash && !/^[a-f0-9]{32}:[a-f0-9]{128}$/.test(configuredHash)) {
      throw new Error('ADMIN_INITIAL_PASSWORD_HASH is malformed.');
    }
    const passwordHash = configuredHash || await hashPassword(this.config.getOrThrow<string>('ADMIN_INITIAL_PASSWORD'));
    await this.db.adminAccount.upsert({
      where: { id: ADMIN_ID },
      create: { id: ADMIN_ID, email, passwordHash },
      update: {},
    });
  }

  async login({ email, password }: LoginDto) {
    const admin = await this.db.adminAccount.findUnique({
      where: { email: email.toLowerCase() },
      select: { id: true, email: true, passwordHash: true, credentialVersion: true },
    });
    const staff = admin ? null : await this.db.staffAccount.findUnique({ where: { email: email.toLowerCase() } });
    const account = admin ?? (staff?.disabledAt ? null : staff);
    const valid = await verifyPassword(password, account?.passwordHash ?? await this.fallbackHash);
    if (!account || !valid) throw new UnauthorizedException('Email or password is incorrect.');
    const token = randomBytes(32).toString('base64url');
    const now = new Date();
    if (!admin) {
      await this.db.staffSession.create({ data: {
        tokenHash: hashSession(token), staffId: account.id, expiresAt: new Date(now.getTime() + SESSION_DURATION),
      } });
      return { token, email: account.email, role: 'STAFF' as const };
    }
    await this.db.$transaction([
      this.db.adminSession.deleteMany({ where: { expiresAt: { lte: now } } }),
      this.db.adminSession.create({
        data: {
          tokenHash: hashSession(token), adminId: admin.id,
          credentialVersion: admin.credentialVersion,
          expiresAt: new Date(now.getTime() + SESSION_DURATION),
        },
      }),
    ]);
    return { token, email: admin.email, role: 'ADMIN' as const };
  }

  async current(token: string | undefined): Promise<WorkspaceIdentity> {
    if (!token || !/^[\w-]{43}$/.test(token)) throw new UnauthorizedException('Please sign in.');
    const session = await this.db.adminSession.findUnique({
      where: { tokenHash: hashSession(token) },
      include: { admin: { select: { id: true, email: true, credentialVersion: true } } },
    });
    if (!session) {
      const staff = await this.db.staffSession.findUnique({
        where: { tokenHash: hashSession(token) },
        include: { staff: { select: { email: true, disabledAt: true } } },
      });
      if (staff && staff.expiresAt > new Date() && !staff.staff.disabledAt) {
        return { id: staff.staffId, email: staff.staff.email, role: 'STAFF' };
      }
      throw new UnauthorizedException('Please sign in.');
    }
    if (session.expiresAt <= new Date() ||
        session.credentialVersion !== session.admin.credentialVersion) {
      throw new UnauthorizedException('Please sign in.');
    }
    return { id: session.admin.id, email: session.admin.email, role: 'ADMIN',
      credentialVersion: session.credentialVersion, unlockedUntil: session.unlockedUntil, unlockVersion: session.unlockVersion };
  }

  async unlock(token: string | undefined, session: WorkspaceIdentity, password: string) {
    const admin = await this.db.adminAccount.findUniqueOrThrow({
      where: { id: session.id }, select: { passwordHash: true, credentialVersion: true },
    });
    if (session.role !== 'ADMIN' || admin.credentialVersion !== session.credentialVersion) throw adminLocked();
    if (!(await verifyPassword(password, admin.passwordHash))) {
      throw new BadRequestException('The admin password is incorrect.');
    }
    const now = new Date();
    const unlockedUntil = new Date(now.getTime() + UNLOCK_MS);
    const result = await this.db.adminSession.updateMany({
      where: { tokenHash: hashSession(token!), credentialVersion: admin.credentialVersion, unlockVersion: session.unlockVersion, expiresAt: { gt: now } },
      data: { unlockedUntil, unlockVersion: { increment: 1 } },
    });
    if (!result.count) throw adminLocked();
    return { unlockedUntil, remainingMs: UNLOCK_MS };
  }

  async lock(token: string | undefined) {
    await this.db.adminSession.updateMany({ where: { tokenHash: hashSession(token!) }, data: {
      unlockedUntil: null, unlockVersion: { increment: 1 },
    } });
  }

  async changePassword(token: string | undefined, input: ChangePasswordDto) {
    if (input.newPassword !== input.confirmation) throw new BadRequestException('The new passwords must match.');
    if (input.newPassword === input.currentPassword) throw new BadRequestException('Choose a different password.');
    const session = await this.current(token);
    const admin = await this.db.adminAccount.findUniqueOrThrow({
      where: { id: session.id }, select: { passwordHash: true },
    });
    if (!(await verifyPassword(input.currentPassword, admin.passwordHash))) {
      throw new BadRequestException('The current password is incorrect.');
    }
    const passwordHash = await hashPassword(input.newPassword);
    await this.db.$transaction(async (tx) => {
      await tx.passwordReset.deleteMany({ where: { adminId: session.id } });
      const changed = await tx.adminAccount.updateMany({
        where: { id: session.id, credentialVersion: session.credentialVersion },
        data: { passwordHash, credentialVersion: { increment: 1 } },
      });
      if (!changed.count) throw new ConflictException('The password changed in another session. Sign in again.');
      await tx.adminSession.deleteMany({ where: { adminId: session.id } });
    });
  }

  async logout(token: string | undefined) {
    if (!token) return;
    const tokenHash = hashSession(token);
    await this.db.$transaction([
      this.db.adminSession.deleteMany({ where: { tokenHash } }),
      this.db.staffSession.deleteMany({ where: { tokenHash } }),
    ]);
  }
}
