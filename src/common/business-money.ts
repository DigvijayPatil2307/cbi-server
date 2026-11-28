import { Prisma } from '@prisma/client';

export const amount = (value: Prisma.Decimal.Value) => new Prisma.Decimal(value);
export const rounded = (value: Prisma.Decimal, digits = 2) => value.toDecimalPlaces(digits, Prisma.Decimal.ROUND_HALF_UP);
export const totalOf = (values: Prisma.Decimal[]) => values.reduce((sum, value) => sum.plus(value), amount(0));

export function splitCharge(charge: Prisma.Decimal, bases: Prisma.Decimal[]) {
  const sum = totalOf(bases);
  const paise = charge.times(100);
  const quotas = bases.map((base, index) => {
    const exact = sum.isZero() ? paise.div(bases.length) : paise.times(base).div(sum);
    return { index, floor: exact.floor(), fraction: exact.minus(exact.floor()) };
  });
  const remainder = paise.minus(totalOf(quotas.map((quota) => quota.floor))).toNumber();
  const ranked = [...quotas].sort((a, b) => b.fraction.comparedTo(a.fraction) || a.index - b.index);
  for (const quota of ranked.slice(0, remainder)) quota.floor = quota.floor.plus(1);
  return quotas.map((quota) => quota.floor.div(100));
}
