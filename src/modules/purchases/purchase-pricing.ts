import { z } from 'zod';
import { dateInput, decimal, money, quantity, recordId, requestId } from '../../common/business-input';
import { amount, rounded, splitCharge, totalOf } from '../../common/business-money';

export const purchaseLine = z.strictObject({
  productId: recordId,
  quantity,
  enteredRate: money,
  offerPercent: decimal(2, 3).refine((value) => value.lte(100), 'Offer must be 0 to 100%.'),
  gstPercent: z.union([z.literal(0), z.literal(5), z.literal(12), z.literal(18), z.literal(28)]),
});

export const purchaseInput = z.strictObject({
  requestId,
  supplierId: recordId,
  date: dateInput,
  transport: money,
  hamali: money,
  lines: z.array(purchaseLine).min(1).max(100),
});

export function pricePurchase(input: z.output<typeof purchaseInput>) {
  const rows = input.lines.map((line) => {
    const netRate = rounded(line.enteredRate.times(amount(1).minus(line.offerPercent.div(100))));
    const base = rounded(line.quantity.times(netRate));
    return { ...line, netRate, base, gst: rounded(base.times(line.gstPercent).div(100)) };
  });
  const bases = rows.map((row) => row.base);
  const transport = splitCharge(input.transport, bases);
  const hamali = splitCharge(input.hamali, bases);
  return rows.map((row, index) => {
    const total = row.base.plus(row.gst).plus(transport[index]).plus(hamali[index]);
    return { ...row, transport: transport[index], hamali: hamali[index], total, landedRate: rounded(total.div(row.quantity), 4) };
  });
}

export const purchaseTotal = (rows: ReturnType<typeof pricePurchase>) => totalOf(rows.map((row) => row.total));
