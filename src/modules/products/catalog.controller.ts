import { Body, Controller, Get, Post } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { ProductInput, SupplierInput } from './catalog.dto';

@Controller()
export class CatalogController {
  constructor(private readonly db: PrismaService) {}

  @Get('products')
  products() {
    return this.db.product.findMany({ orderBy: { id: 'asc' } });
  }

  @Post('products')
  createProduct(@Body() input: ProductInput) {
    return this.db.product.create({
      data: { ...input, packageDetails: input.packageDetails || 'Standard Pack' },
    });
  }

  @Get('suppliers')
  suppliers() {
    return this.db.supplier.findMany({ orderBy: { id: 'asc' } });
  }

  @Post('suppliers')
  createSupplier(@Body() input: SupplierInput) {
    return this.db.supplier.create({
      data: { ...input, gstin: input.gstin?.toUpperCase() || null, location: input.location || null },
    });
  }
}
