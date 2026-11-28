import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, Param, Put } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { IsInt, IsObject, Max, Min } from 'class-validator';
import { PrismaService } from '../prisma/prisma.service';
import { readInput } from '../../common/business-input';
import { purchaseDraft, saleDraft } from './draft-validation';
import { ADMIN_ID } from './session.service';
import type { WorkspaceIdentity } from './session.service';
import { WorkspaceUser } from './auth.guard';

class SaveDraftInput {
  @IsInt()
  @Min(0)
  @Max(2147483646)
  revision!: number;

  @IsObject()
  data!: Prisma.InputJsonObject;
}

@Controller('drafts')
export class DraftsController {
  constructor(private readonly db: PrismaService) {}

  private key(kind: string, user: WorkspaceIdentity) {
    if (kind !== 'purchase' && kind !== 'sale') throw new BadRequestException('Unknown draft type.');
    if (kind === 'purchase' && user.role === 'STAFF') throw new ForbiddenException('Store Admin access is required.');
    return { adminId: ADMIN_ID, kind };
  }

  @Get(':kind')
  getDraft(@Param('kind') kind: string, @WorkspaceUser() user: WorkspaceIdentity) {
    const key = this.key(kind, user);
    return user.role === 'STAFF'
      ? this.db.staffDraft.findUnique({ where: { staffId_kind: { staffId: user.id, kind } } })
      : this.db.workspaceDraft.findUnique({ where: { adminId_kind: key } });
  }

  @Put(':kind')
  async saveDraft(@Param('kind') kind: string, @Body() input: SaveDraftInput, @WorkspaceUser() user: WorkspaceIdentity) {
    const key = this.key(kind, user);
    const staff = user.role === 'STAFF';
    if (Buffer.byteLength(JSON.stringify(input.data)) > 48_000) {
      throw new BadRequestException('This draft is too large.');
    }
    if (kind === 'purchase') readInput(purchaseDraft, input.data);
    else readInput(saleDraft, input.data);
    const conflict = () => new ConflictException('The saved draft changed in another tab. Reload before saving.');
    if (!input.revision) {
      try {
        return staff
          ? await this.db.staffDraft.create({ data: { staffId: user.id, kind, data: input.data } })
          : await this.db.workspaceDraft.create({ data: { ...key, data: input.data } });
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw conflict();
        throw error;
      }
    }
    const data = { data: input.data, revision: { increment: 1 } };
    const [updated] = staff
      ? await this.db.staffDraft.updateManyAndReturn({ where: { staffId: user.id, kind, revision: input.revision }, data })
      : await this.db.workspaceDraft.updateManyAndReturn({ where: { ...key, revision: input.revision }, data });
    if (!updated) throw conflict();
    return updated;
  }
}
