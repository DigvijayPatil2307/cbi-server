import { BadRequestException, Body, ConflictException, Controller, Get, Param, Put } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { IsInt, IsObject, Min } from 'class-validator';
import { PrismaService } from '../prisma/prisma.service';
import { ADMIN_ID } from './session.service';

class SaveDraftInput {
  @IsInt()
  @Min(0)
  revision!: number;

  @IsObject()
  data!: Prisma.InputJsonObject;
}

@Controller('drafts')
export class DraftsController {
  constructor(private readonly db: PrismaService) {}

  private key(kind: string) {
    if (kind !== 'purchase' && kind !== 'sale') throw new BadRequestException('Unknown draft type.');
    return { adminId: ADMIN_ID, kind };
  }

  @Get(':kind')
  getDraft(@Param('kind') kind: string) {
    return this.db.workspaceDraft.findUnique({ where: { adminId_kind: this.key(kind) } });
  }

  @Put(':kind')
  async saveDraft(@Param('kind') kind: string, @Body() input: SaveDraftInput) {
    const key = this.key(kind);
    if (Buffer.byteLength(JSON.stringify(input.data)) > 48_000) {
      throw new BadRequestException('This draft is too large.');
    }
    const conflict = () => new ConflictException('The saved draft changed in another tab. Reload before saving.');
    if (!input.revision) {
      try {
        return await this.db.workspaceDraft.create({ data: { ...key, data: input.data } });
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw conflict();
        throw error;
      }
    }
    const [updated] = await this.db.workspaceDraft.updateManyAndReturn({
      where: { ...key, revision: input.revision },
      data: { data: input.data, revision: { increment: 1 } },
    });
    if (!updated) throw conflict();
    return updated;
  }
}
