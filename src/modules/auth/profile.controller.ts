import { BadRequestException, Body, Controller, Get, Patch } from '@nestjs/common';
import { z } from 'zod';
import { readInput, textField } from '../../common/business-input';
import { isContactPhone, phoneMessage } from '../../common/contact-validation';
import { PrismaService } from '../prisma/prisma.service';
import { ADMIN_ID } from './session.service';

const profileFields = { email: true, displayName: true, profilePhone: true, profilePhoto: true } as const;
const input = z.strictObject({
  displayName: textField(80),
  phone: z.string().trim().max(30).refine((phone) => !phone || isContactPhone(phone), phoneMessage),
  photo: z.string().max(65536).nullable().optional(),
});

function decodePhoto(photo: string) {
  const bytes = Buffer.from(photo, 'base64');
  const invalid = () => new BadRequestException('Choose a valid profile photo.');
  if (bytes.length < 12 || bytes.length > 49152 || bytes.toString('base64') !== photo ||
      bytes[0] !== 255 || bytes[1] !== 216 || bytes[2] !== 255 ||
      bytes.at(-2) !== 255 || bytes.at(-1) !== 217) {
    throw invalid();
  }
  let offset = 2;
  let hasFrame = false;
  while (offset + 4 < bytes.length && bytes[offset] === 255) {
    const marker = bytes[offset + 1];
    const length = bytes.readUInt16BE(offset + 2);
    if (length < 2 || offset + 2 + length > bytes.length) throw invalid();
    if (marker === 0xc0 || marker === 0xc2) {
      if (length < 8 || bytes.readUInt16BE(offset + 5) !== 256 ||
          bytes.readUInt16BE(offset + 7) !== 256) throw invalid();
      hasFrame = true;
    }
    if (marker === 0xda) {
      if (!hasFrame || length < 6 || offset + 2 + length >= bytes.length - 2) throw invalid();
      return bytes;
    }
    offset += 2 + length;
  }
  throw invalid();
}

function output(profile: { email: string; displayName: string | null; profilePhone: string | null; profilePhoto: Uint8Array | null }) {
  return {
    email: profile.email,
    role: 'Store admin',
    displayName: profile.displayName ?? 'Store Admin',
    phone: profile.profilePhone ?? '',
    photo: profile.profilePhoto ? Buffer.from(profile.profilePhoto).toString('base64') : null,
  };
}

import { AdminOnly } from './auth.guard';

@AdminOnly(true)
@Controller('profile')
export class ProfileController {
  constructor(private readonly db: PrismaService) {}

  @Get()
  async get() {
    return output(await this.db.adminAccount.findUniqueOrThrow({ where: { id: ADMIN_ID }, select: profileFields }));
  }

  @Patch()
  async update(@Body() raw: unknown) {
    const { displayName, phone, photo } = readInput(input, raw);
    return output(await this.db.adminAccount.update({
      where: { id: ADMIN_ID },
      data: { displayName, profilePhone: phone || null, profilePhoto: photo === undefined ? undefined : photo === null ? null : decodePhoto(photo) },
      select: profileFields,
    }));
  }
}
