import { z } from 'zod';
import { recordId, requestId } from '../../common/business-input';
import { purchaseLine } from '../purchases/purchase-pricing';
import { initialModes, saleLine } from '../sales/sale-pricing';

const editableAmount = z.string().max(20);
const supplier = z.string().max(10).refine(
  (value) => value === '' || (/^\d+$/.test(value) && recordId.safeParse(Number(value)).success),
  'Choose a supplier.',
);

export const purchaseDraft = z.strictObject({
  requestId,
  supplierId: supplier,
  date: z.union([z.literal(''), z.iso.date()]),
  transport: editableAmount,
  hamali: editableAmount,
  lines: z.array(purchaseLine).max(100),
});

export const saleDraft = z.strictObject({
  requestId,
  customerName: z.string().max(160),
  customerPhone: z.string().max(40),
  customerAddress: z.string().max(400),
  includesTax: z.boolean(),
  initialPayment: editableAmount,
  mode: z.enum(initialModes),
  lines: z.array(saleLine.extend({ gstPercent: z.string().regex(/^\d{1,3}(?:\.\d{1,2})?$/) })).max(100),
});
