import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { ProductInput, SupplierInput } from './catalog.dto';
import { searchText } from '../../common/search-input';
import { AdminOnly, WorkspaceUser } from '../auth/auth.guard';
import type { WorkspaceIdentity } from '../auth/session.service';

@Controller()
export class CatalogController {
  constructor(private readonly db: PrismaService) {}

  @Get('products')
  products(@Query('search') raw: unknown, @WorkspaceUser() user: WorkspaceIdentity) {
    const search = searchText(raw);
    const contains = { contains: search, mode: 'insensitive' as const };
    return this.db.product.findMany({
      where: search ? { OR: [{ name: contains }, { brand: contains }, { unit: contains }] } : undefined,
      orderBy: { id: 'asc' }, take: search ? 50 : undefined, omit: { referenceRate: user.role === 'STAFF' },
    });
  }

  @AdminOnly()
  @Post('products')
  createProduct(@Body() input: ProductInput) {
    return this.db.product.create({
      data: { ...input, packageDetails: input.packageDetails || 'Standard Pack' },
    });
  }

  @Get('suppliers')
  suppliers(@Query('search') raw: unknown) {
    const search = searchText(raw);
    return this.db.supplier.findMany({
      where: search ? { name: { contains: search, mode: 'insensitive' } } : undefined,
      orderBy: { id: 'asc' }, take: search ? 50 : undefined,
    });
  }

  @AdminOnly()
  @Post('suppliers')
  createSupplier(@Body() input: SupplierInput) {
    return this.db.supplier.create({
      data: { ...input, gstin: input.gstin?.toUpperCase() || null, location: input.location || null },
    });
  }
}
