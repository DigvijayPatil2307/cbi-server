import { Body, Controller, Get, Post } from '@nestjs/common';
import { z } from 'zod';
import { dateInput, money, readInput, requestId, singleLine, textField } from '../../common/business-input';
import { serializable } from '../../common/business-transaction';
import { PrismaService } from '../prisma/prisma.service';

const expenseInput = z.strictObject({
  requestId,
  date: dateInput,
  category: z.enum(['Shop Rent', 'Electricity', 'Labor Salaries', 'Office & Tea', 'CUSTOM']),
  customCategory: singleLine(100),
  description: textField(400),
  amount: money.refine((value) => value.gte(1), 'Enter at least ₹1.00.'),
}).refine((input) => input.category !== 'CUSTOM' || input.customCategory.length > 0, {
  path: ['customCategory'], message: 'Enter a custom category name.',
});

import { AdminOnly } from '../auth/auth.guard';

@AdminOnly()
@Controller('expenses')
export class ExpensesController {
  constructor(private readonly db: PrismaService) {}

  @Get()
  async list() {
    const [expenses, totals] = await Promise.all([
      this.db.expense.findMany({ orderBy: { id: 'desc' } }),
      this.db.expense.aggregate({ _sum: { amount: true } }),
    ]);
    return { expenses, total: totals._sum.amount ?? 0 };
  }

  @Post()
  create(@Body() raw: unknown) {
    const { customCategory, category, ...input } = readInput(expenseInput, raw);
    return serializable(this.db, async (tx) => {
      const existing = await tx.expense.findUnique({ where: { requestId: input.requestId } });
      return existing ?? tx.expense.create({
        data: { ...input, category: category === 'CUSTOM' ? customCategory : category },
      });
    });
  }
}
