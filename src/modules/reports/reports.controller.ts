import { Controller, Get } from '@nestjs/common';
import { todayAtStore } from '../../common/business-date';
import { PrismaService } from '../prisma/prisma.service';

@Controller('reports')
export class ReportsController {
  constructor(private readonly db: PrismaService) {}

  @Get('profit')
  async profit() {
    const [bills, expenses] = await Promise.all([
      this.db.invoice.findMany({
        orderBy: { id: 'asc' },
        select: { id: true, date: true, customerName: true, taxable: true,
          lines: { orderBy: { id: 'asc' }, select: {
            id: true, productName: true, unit: true, quantity: true, saleRate: true, referenceRate: true,
          } },
        },
      }),
      this.db.expense.groupBy({ by: ['date'], _sum: { amount: true } }),
    ]);
    return { today: todayAtStore(), bills, expenses: expenses.map((row) => ({ date: row.date, amount: row._sum.amount })) };
  }
}
