import { BadRequestException } from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { money, quantity, recordId, requestId, textField } from '../../common/business-input';
import { amount, rounded, totalOf } from '../../common/business-money';

export const initialModes = ['Cash', 'UPI / QR', 'NEFT / Bank'] as const;
export const saleInput = z.strictObject({
  requestId,
  customerName: textField(160),
  customerPhone: textField(40),
  customerAddress: textField(400),
  includesTax: z.boolean(),
  initialPayment: money,
  mode: z.enum(initialModes),
  lines: z.array(z.strictObject({
    productId: recordId,
    quantity,
    saleRate: money.refine((value) => value.gt(0), 'The selling rate must be greater than zero.'),
    quote: z.string().max(200).regex(/^\d{1,10}:\d+(?:\.\d+)?:\d+(?:\.\d+)?:[a-f0-9]{64}$/),
  })).min(1).max(100),
});

export function salesQuote(secret: string, product: { id: number; referenceRate: { toString(): string }; gstPercent: { toString(): string } }) {
  const value = [product.id, product.referenceRate.toString(), product.gstPercent.toString()].join(':');
  return value + ':' + createHmac('sha256', secret).update('sale-quote:' + value).digest('hex');
}

export function priceSale(input: z.output<typeof saleInput>, secret: string) {
  const lines = input.lines.map(({ quote, ...line }) => {
    const [id, reference, gst, signature] = quote.split(':');
    const expected = createHmac('sha256', secret).update('sale-quote:' + [id, reference, gst].join(':')).digest();
    if (Number(id) !== line.productId || !timingSafeEqual(expected, Buffer.from(signature, 'hex'))) {
      throw new BadRequestException('A product price snapshot is invalid. Remove that line and add the product again.');
    }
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
