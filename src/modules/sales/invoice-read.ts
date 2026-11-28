import { Prisma } from '@prisma/client';
import { recordCode } from '../../common/record-code';
import { invoiceBalance } from '../payments/invoice-balance';

export const invoiceInclude = {
  lines: { orderBy: { id: 'asc' as const } },
  payments: { select: { amount: true } },
};

export function customerInvoice(invoice: Prisma.InvoiceGetPayload<{ include: typeof invoiceInclude }>) {
  const { requestId, payments, lines, ...header } = invoice;
  return {
    ...header, code: recordCode('INV', header.id, header.date), ...invoiceBalance(invoice),
    lines: lines.map(({ referenceRate, ...line }) => line),
  };
}
