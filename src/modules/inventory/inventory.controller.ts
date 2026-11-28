import { Body, Controller, Get, NotFoundException, Param, ParseIntPipe, Patch } from '@nestjs/common';
import { z } from 'zod';
import { decimal, readInput } from '../../common/business-input';
import { PrismaService } from '../prisma/prisma.service';
import { inventoryRows } from './stock-queries';
import { AdminOnly, WorkspaceUser } from '../auth/auth.guard';
import type { WorkspaceIdentity } from '../auth/session.service';

@Controller('inventory')
export class InventoryController {
  constructor(private readonly db: PrismaService) {}

  @Get()
  list(@WorkspaceUser() user: WorkspaceIdentity) { return inventoryRows(this.db, user.role === 'ADMIN'); }

  @Get('movements')
  ledger() {
    return this.db.stockMovement.findMany({
      orderBy: { id: 'desc' },
      include: {
        product: { select: { name: true, brand: true, unit: true } },
        purchaseLine: { select: { purchaseId: true } },
        invoiceLine: { select: { invoiceId: true } },
      },
    });
  }

  @AdminOnly()
  @Patch(':id/threshold')
  async threshold(@Param('id', ParseIntPipe) id: number, @Body() raw: unknown) {
    const { minimumStock } = readInput(z.strictObject({ minimumStock: decimal(6, 8) }), raw);
    const [product] = await this.db.product.updateManyAndReturn({ where: { id }, data: { minimumStock } });
    if (!product) throw new NotFoundException('Product not found.');
    return product;
  }
}
