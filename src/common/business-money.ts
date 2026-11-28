import { Prisma } from '@prisma/client';

export const amount = (value: Prisma.Decimal.Value) => new Prisma.Decimal(value);
export const rounded = (value: Prisma.Decimal, digits = 2) => value.toDecimalPlaces(digits, Prisma.Decimal.ROUND_HALF_UP);
export const totalOf = (values: Prisma.Decimal[]) => values.reduce((sum, value) => sum.plus(value), amount(0));

export function splitCharge(charge: Prisma.Decimal, bases: Prisma.Decimal[]) {
  const paise = BigInt(charge.times(100).toFixed(0));
  const weights = bases.map((base) => BigInt(base.times(100).toFixed(0)));
  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0n);
  const denominator = totalWeight || BigInt(weights.length);
  const quotas = weights.map((weight, index) => {
    const numerator = paise * (totalWeight ? weight : 1n);
    return { index, floor: numerator / denominator, remainder: numerator % denominator };
  });
  const unallocated = paise - quotas.reduce((sum, quota) => sum + quota.floor, 0n);
  const ranked = [...quotas].sort((a, b) =>
    a.remainder === b.remainder ? a.index - b.index : a.remainder > b.remainder ? -1 : 1,
  );
  for (const quota of ranked.slice(0, Number(unallocated))) quota.floor += 1n;
  return quotas.map((quota) => amount(quota.floor.toString()).div(100));
}
