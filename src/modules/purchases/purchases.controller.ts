import { BadRequestException, Body, Controller, Get, Post } from '@nestjs/common';
import { readInput } from '../../common/business-input';
import { serializable } from '../../common/business-transaction';
import { PrismaService } from '../prisma/prisma.service';
import { pricePurchase, purchaseInput, purchaseTotal } from './purchase-pricing';

const withLines = { lines: { orderBy: { id: 'asc' as const } } };

import { AdminOnly } from '../auth/auth.guard';

@AdminOnly()
@Controller('purchases')
export class PurchasesController {
  constructor(private readonly db: PrismaService) {}

  @Get()
  history() {
    return this.db.purchase.findMany({ orderBy: { id: 'desc' }, include: withLines });
  }

  @Post('preview')
  preview(@Body() raw: unknown) {
    const lines = pricePurchase(readInput(purchaseInput, raw));
    return { lines, total: purchaseTotal(lines) };
  }

  @Post()
  async create(@Body() raw: unknown) {
    const input = readInput(purchaseInput, raw);
    const lines = pricePurchase(input);
    return serializable(this.db, async (tx) => {
      const existing = await tx.purchase.findUnique({ where: { requestId: input.requestId }, include: withLines });
      if (existing) return existing;
      const supplier = await tx.supplier.findUnique({ where: { id: input.supplierId } });
      if (!supplier) throw new BadRequestException('Choose an existing supplier.');
      const productIds = [...new Set(lines.map((line) => line.productId))];
      const products = await tx.product.findMany({ where: { id: { in: productIds } } });
      if (products.length !== productIds.length) throw new BadRequestException('One or more products are unavailable.');
      const byId = new Map(products.map((product) => [product.id, product]));
      const purchase = await tx.purchase.create({
        data: {
          requestId: input.requestId, date: input.date, supplierId: supplier.id, supplierName: supplier.name,
          transport: input.transport, hamali: input.hamali, total: purchaseTotal(lines),
        },
      });
      const lastLine = new Map<number, typeof lines[number]>();
      for (const line of lines) {
        const product = byId.get(line.productId)!;
        await tx.purchaseLine.create({
          data: {
            ...line, purchaseId: purchase.id, productName: product.name, brand: product.brand, unit: product.unit,
            movement: { create: { productId: line.productId, direction: 'IN', date: input.date, quantity: line.quantity } },
          },
        });
        lastLine.set(line.productId, line);
      }
      for (const id of productIds.sort((a, b) => a - b)) {
        const line = lastLine.get(id)!;
        await tx.product.update({ where: { id }, data: { referenceRate: line.netRate, gstPercent: line.gstPercent } });
      }
      return tx.purchase.findUniqueOrThrow({ where: { id: purchase.id }, include: withLines });
    });
  }
}
