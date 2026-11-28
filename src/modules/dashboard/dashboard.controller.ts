import { Controller, Get } from '@nestjs/common';
import { todayAtStore } from '../../common/business-date';
import { totalOf } from '../../common/business-money';
import { inventoryRows } from '../inventory/stock-queries';
import { invoiceBalance } from '../payments/invoice-balance';
import { PrismaService } from '../prisma/prisma.service';
import { recordCode } from '../../common/record-code';
import { WorkspaceUser } from '../auth/auth.guard';
import type { WorkspaceIdentity } from '../auth/session.service';

@Controller('dashboard')
export class DashboardController {
  constructor(private readonly db: PrismaService) {}

  @Get()
  async dashboard(@WorkspaceUser() user: WorkspaceIdentity) {
    const showCosts = user.role === 'ADMIN';
    const [stock, invoices, expenses] = await Promise.all([
      inventoryRows(this.db, showCosts),
      this.db.invoice.findMany({ orderBy: { id: 'asc' }, select: {
        id: true, date: true, customerName: true, total: true, payments: { select: { amount: true } },
      } }),
      showCosts ? this.db.expense.aggregate({ _sum: { amount: true }, _count: true }) : null,
    ]);
    const balances = invoices.map(({ payments, ...invoice }) => ({
      ...invoice, code: recordCode('INV', invoice.id, invoice.date), ...invoiceBalance({ ...invoice, payments }),
    }));
    return {
      today: todayAtStore(), stock, pending: balances.filter((bill) => bill.due.gt(0)),
      due: totalOf(balances.map((bill) => bill.due)),
      collected: totalOf(balances.map((bill) => bill.paid)),
      ...(expenses ? { expenses: expenses._sum.amount ?? 0, expenseCount: expenses._count } : {}),
    };
  }
}
