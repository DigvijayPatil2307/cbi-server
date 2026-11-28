import { Prisma } from '@prisma/client';
import { amount, totalOf } from '../../common/business-money';

export function invoiceBalance(invoice: { total: Prisma.Decimal; payments: { amount: Prisma.Decimal }[] }) {
  const paid = totalOf(invoice.payments.map((payment) => payment.amount));
  const remaining = invoice.total.minus(paid);
  const due = remaining.lt(0) ? amount(0) : remaining;
  return { paid, due, status: due.isZero() ? 'PAID' : paid.gt(0) ? 'PARTIAL' : 'UNPAID' };
}
