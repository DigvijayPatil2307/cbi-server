import { BadRequestException, Body, ConflictException, Controller, Get, HttpCode, NotFoundException, Param, ParseIntPipe, Post } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { readInput, textField } from '../../common/business-input';
import { PrismaService } from '../prisma/prisma.service';
import { hashPassword, verifyPassword } from './auth-crypto';
import { AdminOnly } from './auth.guard';
import { ADMIN_ID } from './session.service';

const fields = { id: true, email: true, displayName: true, disabledAt: true } as const;
const staffInput = z.strictObject({
  email: z.string().trim().max(254).pipe(z.email()).transform((value) => value.toLowerCase()),
  displayName: textField(80),
  password: z.string().min(12).max(128),
});

@AdminOnly(true)
@Controller('staff')
export class StaffController {
  constructor(private readonly db: PrismaService) {}

  @Get()
  list() {
    return this.db.staffAccount.findMany({ select: fields, orderBy: { id: 'asc' } });
  }

  @Post()
  async create(@Body() raw: unknown) {
    const { email, displayName, password } = readInput(staffInput, raw);
    const admin = await this.db.adminAccount.findUniqueOrThrow({
      where: { id: ADMIN_ID }, select: { email: true, passwordHash: true },
    });
    if (email === admin.email.toLowerCase()) throw new ConflictException('This email is already in use.');
    if (await verifyPassword(password, admin.passwordHash)) throw new BadRequestException('Choose a password different from the admin password.');
    try {
      return await this.db.staffAccount.create({ data: { email, displayName, passwordHash: await hashPassword(password) }, select: fields });
    } catch (failure) {
      if (failure instanceof Prisma.PrismaClientKnownRequestError && failure.code === 'P2002') {
        throw new ConflictException('This email is already in use.');
      }
      throw failure;
    }
  }

  @Post(':id/disable')
  @HttpCode(200)
  async disable(@Param('id', ParseIntPipe) id: number) {
    return this.db.$transaction(async (tx) => {
      const staff = await tx.staffAccount.findUnique({ where: { id }, select: fields });
      if (!staff) throw new NotFoundException('Staff account not found.');
      const result = staff.disabledAt ? staff : await tx.staffAccount.update({
        where: { id }, data: { disabledAt: new Date() }, select: fields,
      });
      await tx.staffSession.deleteMany({ where: { staffId: id } });
      return result;
    });
  }
}
