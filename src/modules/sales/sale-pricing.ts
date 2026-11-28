import { BadRequestException } from '@nestjs/common';
import { z } from 'zod';
import { money, quantity, recordId, requestId, textField } from '../../common/business-input';
import { amount, rounded, totalOf } from '../../common/business-money';
import { isContactPhone, phoneMessage } from '../../common/contact-validation';
import { quotePattern, readQuote } from './quote-snapshot';
export { salesQuote } from './quote-snapshot';

export const initialModes = ['Cash', 'UPI / QR', 'NEFT / Bank'] as const;
export const saleLine = z.strictObject({
  productId: recordId,
  quantity,
  saleRate: money.refine((value) => value.gt(0), 'The selling rate must be greater than zero.'),
  quote: z.string().max(200).regex(quotePattern),
});
export const saleInput = z.strictObject({
  requestId,
  customerName: textField(160),
  customerPhone: z.string().trim().max(30).refine(isContactPhone, phoneMessage),
  customerAddress: textField(400),
  includesTax: z.boolean(),
  initialPayment: money,
  mode: z.enum(initialModes),
  lines: z.array(saleLine).min(1).max(100),
});

export function priceSale(input: z.output<typeof saleInput>, secret: string) {
  const lines = input.lines.map(({ quote, ...line }) => {
    const { reference, gst } = readQuote(secret, quote, line.productId);
    const referenceRate = amount(reference);
    const gstPercent = amount(gst);
    const taxable = rounded(line.saleRate.times(line.quantity));
    const cgst = input.includesTax ? rounded(taxable.times(gstPercent).div(200)) : amount(0);
    const sgst = cgst;
    return { ...line, referenceRate, gstPercent, taxable, cgst, sgst, total: taxable.plus(cgst).plus(sgst) };
  });
  const totals = {
    taxable: totalOf(lines.map((line) => line.taxable)),
    cgst: totalOf(lines.map((line) => line.cgst)),
    sgst: totalOf(lines.map((line) => line.sgst)),
    total: totalOf(lines.map((line) => line.total)),
  };
  if (totals.total.lte(0)) throw new BadRequestException('The invoice total must be greater than zero.');
  if (input.initialPayment.gt(totals.total)) throw new BadRequestException('Initial payment cannot exceed the invoice total.');
  return { lines, totals };
}
