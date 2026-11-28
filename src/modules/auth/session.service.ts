import { Injectable, OnApplicationBootstrap, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomBytes } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { hashPassword, hashSession, verifyPassword } from './auth-crypto';
import { LoginDto } from './auth.dto';

export const ADMIN_ID = 1;
export const SESSION_COOKIE = 'sg_admin_session';
export const SESSION_DURATION = 8 * 60 * 60 * 1000;

@Injectable()
export class SessionService implements OnApplicationBootstrap {
  private readonly fallbackHash = hashPassword(randomBytes(32).toString('hex'));

  constructor(private readonly db: PrismaService, private readonly config: ConfigService) {}

  async onApplicationBootstrap() {
    if (await this.db.adminAccount.findUnique({ where: { id: ADMIN_ID } })) return;
    const email = this.config.getOrThrow<string>('ADMIN_EMAIL').trim().toLowerCase();
    const password = this.config.getOrThrow<string>('ADMIN_INITIAL_PASSWORD');
    await this.db.adminAccount.upsert({
      where: { id: ADMIN_ID },
      create: { id: ADMIN_ID, email, passwordHash: await hashPassword(password) },
      update: {},
    });
  }

  async login({ email, password }: LoginDto) {
    const admin = await this.db.adminAccount.findUnique({ where: { email: email.toLowerCase() } });
    const valid = await verifyPassword(password, admin?.passwordHash ?? await this.fallbackHash);
    if (!admin || !valid) throw new UnauthorizedException('Email or password is incorrect.');
    const token = randomBytes(32).toString('base64url');
    const now = new Date();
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
    return { token, email: admin.email };
  }

  async current(token: string | undefined) {
    if (!token || !/^[\w-]{43}$/.test(token)) throw new UnauthorizedException('Please sign in.');
    const session = await this.db.adminSession.findUnique({
      where: { tokenHash: hashSession(token) },
      include: { admin: { select: { id: true, email: true, credentialVersion: true } } },
    });
    if (!session || session.expiresAt <= new Date() ||
        session.credentialVersion !== session.admin.credentialVersion) {
      throw new UnauthorizedException('Please sign in.');
    }
    return { id: session.admin.id, email: session.admin.email };
  }

  async logout(token: string | undefined) {
    if (token) await this.db.adminSession.deleteMany({ where: { tokenHash: hashSession(token) } });
  }
}
