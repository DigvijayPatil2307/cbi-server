import { BadRequestException, Body, Controller, Get, NotFoundException, Param, ParseIntPipe, Post, Query, StreamableFile } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { todayAtStore } from '../../common/business-date';
import { readInput } from '../../common/business-input';
import { amount } from '../../common/business-money';
import { serializable } from '../../common/business-transaction';
import { stockTotals } from '../inventory/stock-queries';
import { PrismaService } from '../prisma/prisma.service';
import { customerInvoice, invoiceInclude } from './invoice-read';
import { invoicePdf } from './invoice-pdf';
import { priceSale, saleInput, salesQuote } from './sale-pricing';
import { WorkspaceUser } from '../auth/auth.guard';
import type { WorkspaceIdentity } from '../auth/session.service';

@Controller('invoices')
export class SalesController {
  constructor(private readonly db: PrismaService, private readonly config: ConfigService) {}

  private quoteSecret() {
    return this.config.getOrThrow<string>('OTP_SECRET');
  }

  @Get('quote/:id')
  async quote(@Param('id', ParseIntPipe) id: number) {
    const product = await this.db.product.findUnique({ where: { id } });
    if (!product) throw new NotFoundException('Product not found.');
    return { gstPercent: product.gstPercent, quote: salesQuote(this.quoteSecret(), product) };
  }

  @Get()
  async list(@Query('name') name?: string, @Query('phone') phone?: string,
    @Query('address') address?: string, @Query('search') search?: string) {
    const contains = (value?: string) => {
      if (value === undefined) return undefined;
      if (typeof value !== 'string' || value.length > 400) throw new BadRequestException('Invalid search.');
      return value.trim() ? { contains: value.trim().replace(/[\\%_]/g, '\\$&'), mode: 'insensitive' as const } : undefined;
    };
    const any = contains(search);
    const where: Prisma.InvoiceWhereInput = {
      customerName: contains(name), customerPhone: contains(phone), customerAddress: contains(address),
      OR: any ? [{ customerName: any }, { customerPhone: any }, { customerAddress: any }] : undefined,
    };
    const [invoices, total] = await Promise.all([
      this.db.invoice.findMany({ where, orderBy: { id: 'desc' }, include: invoiceInclude }),
      this.db.invoice.count(),
    ]);
    return { invoices: invoices.map(customerInvoice), total };
  }

  private async find(id: number) {
    const invoice = await this.db.invoice.findUnique({ where: { id }, include: invoiceInclude });
    if (!invoice) throw new NotFoundException('Invoice not found.');
    return customerInvoice(invoice);
  }

  @Get(':id')
  detail(@Param('id', ParseIntPipe) id: number) { return this.find(id); }

  @Get(':id/pdf')
  async pdf(@Param('id', ParseIntPipe) id: number) {
    const invoice = await this.find(id);
    return new StreamableFile(invoicePdf(invoice, this.config.get<string>('INVOICE_FONT_PATH')), {
      type: 'application/pdf', disposition: 'attachment; filename="' + invoice.code + '.pdf"',
    });
  }

  @Post()
  async create(@Body() raw: unknown, @WorkspaceUser() user: WorkspaceIdentity) {
    const input = readInput(saleInput, raw);
    const { lines, totals } = priceSale(input, this.quoteSecret());
    const date = new Date(todayAtStore() + 'T00:00:00.000Z');
    return serializable(this.db, async (tx) => {
      const existing = await tx.invoice.findUnique({ where: { requestId: input.requestId }, include: invoiceInclude });
      if (existing) return customerInvoice(existing);
      const requested = new Map<number, Prisma.Decimal>();
      for (const line of lines) {
        requested.set(line.productId, (requested.get(line.productId) ?? amount(0)).plus(line.quantity));
      }
      const ids = [...requested.keys()];
      const products = await tx.product.findMany({ where: { id: { in: ids } } });
      if (products.length !== ids.length) throw new BadRequestException('One or more products are unavailable.');
      const stock = await stockTotals(tx, ids);
      for (const product of products) {
        const balance = stock.get(product.id);
        const available = balance ? balance.incoming.minus(balance.outgoing) : amount(0);
        if (requested.get(product.id)!.gt(available)) {
          throw new BadRequestException(product.name + ' has only ' + available + ' ' + product.unit + ' available.');
        }
      }
      const byId = new Map(products.map((product) => [product.id, product]));
      const staffId = user.role === 'STAFF' ? user.id : undefined;
      const invoice = await tx.invoice.create({
        data: {
          requestId: input.requestId, staffId, date, customerName: input.customerName, customerPhone: input.customerPhone,
          customerAddress: input.customerAddress, includesTax: input.includesTax, ...totals,
          payments: input.initialPayment.gt(0) ? {
            create: { date, staffId, amount: input.initialPayment, mode: input.mode, note: 'Initial payment at billing' },
          } : undefined,
        },
      });
      for (const line of lines) {
        const product = byId.get(line.productId)!;
        await tx.invoiceLine.create({
          data: {
            ...line, invoiceId: invoice.id, productName: product.name, brand: product.brand, unit: product.unit,
            movement: { create: { productId: product.id, direction: 'OUT', date, quantity: line.quantity } },
          },
        });
      }
      return customerInvoice(await tx.invoice.findUniqueOrThrow({ where: { id: invoice.id }, include: invoiceInclude }));
    });
  }
}
