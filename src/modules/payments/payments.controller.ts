import { BadRequestException, Body, Controller, Get, NotFoundException, Post } from '@nestjs/common';
import { z } from 'zod';
import { todayAtStore } from '../../common/business-date';
import { money, readInput, recordId, requestId, singleLine } from '../../common/business-input';
import { serializable } from '../../common/business-transaction';
import { PrismaService } from '../prisma/prisma.service';
import { invoiceBalance } from './invoice-balance';
import { WorkspaceUser } from '../auth/auth.guard';
import type { WorkspaceIdentity } from '../auth/session.service';

const paymentInput = z.strictObject({
  requestId, invoiceId: recordId,
  amount: money.refine((value) => value.gte('0.01'), 'Enter at least ₹0.01.'),
  mode: z.enum(['Cash', 'UPI / GPay', 'NEFT / RTGS', 'Cheque']),
  note: singleLine(240),
});

@Controller('payments')
export class PaymentsController {
  constructor(private readonly db: PrismaService) {}

  @Get()
  history() {
    return this.db.payment.findMany({
      orderBy: { id: 'desc' },
      include: { invoice: { select: { customerName: true, date: true } } },
    });
  }

  @Post()
  create(@Body() raw: unknown, @WorkspaceUser() user: WorkspaceIdentity) {
    const input = readInput(paymentInput, raw);
    return serializable(this.db, async (tx) => {
      const existing = await tx.payment.findUnique({ where: { requestId: input.requestId } });
      if (existing) return existing;
      const invoice = await tx.invoice.findUnique({
        where: { id: input.invoiceId }, include: { payments: { select: { amount: true } } },
      });
      if (!invoice) throw new NotFoundException('Invoice not found.');
      const { due } = invoiceBalance(invoice);
      if (input.amount.gt(due)) throw new BadRequestException('Payment exceeds the current outstanding amount of ₹' + due.toFixed(2));
      return tx.payment.create({
        data: {
          ...input, staffId: user.role === 'STAFF' ? user.id : undefined, date: new Date(todayAtStore() + 'T00:00:00.000Z'),
          note: input.note || 'Installment received',
        },
      });
    });
  }
}
