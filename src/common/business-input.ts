import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { todayAtStore } from './business-date';

export const readInput = <T>(schema: z.ZodType<T>, value: unknown): T => {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  throw new BadRequestException(result.error.issues.map((issue) =>
    (issue.path.length ? issue.path.join('.') + ': ' : '') + issue.message,
  ));
};

export const decimal = (scale: number, integerDigits: number) => z.string().regex(
  new RegExp('^(?:\\d{1,' + integerDigits + '}(?:\\.\\d{1,' + scale + '})?|\\.\\d{1,' + scale + '})$'),
  'Enter a nonnegative number with up to ' + scale + ' decimal places.',
).transform((value) => new Prisma.Decimal(value));

export const money = decimal(2, 8);
export const quantity = decimal(6, 7).refine((value) => value.gt(0), 'Quantity must be positive.');
export const requestId = z.string().uuid();
export const recordId = z.number().int().positive().max(2147483647);
export const singleLine = (max: number) => z.string().trim().max(max).regex(/^[^\p{Cc}]*$/u, 'Enter text without control characters.');
export const textField = (max: number) => singleLine(max).min(1, 'This field is required.');
export const dateInput = z.iso.date().refine((value) => value <= todayAtStore(), 'Future dates are not allowed.')
  .transform((value) => new Date(value + 'T00:00:00.000Z'));
