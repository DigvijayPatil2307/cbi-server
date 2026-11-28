import { Prisma } from '@prisma/client';
import { amount, totalOf } from '../../common/business-money';

type Daily = { sales: Prisma.Decimal; cost: Prisma.Decimal; expenses: Prisma.Decimal; bills: number };
const empty = (): Daily => ({ sales: amount(0), cost: amount(0), expenses: amount(0), bills: 0 });
const keyOf = (date: Date) => date.toISOString().slice(0, 10);
const values = (row: Daily) => ({ ...row, net: row.sales.minus(row.cost).minus(row.expenses) });

type Bill = {
  id: number; date: Date; customerName: string; taxable: Prisma.Decimal;
  lines: { id: number; productName: string; unit: string; quantity: Prisma.Decimal; referenceRate: Prisma.Decimal; saleRate: Prisma.Decimal }[];
};

export function profitSummary(bills: Bill[], expenses: { date: Date; amount: Prisma.Decimal | null }[]) {
  const days: Record<string, Daily> = {};
  const months: Record<string, Daily> = {};
  const gross = empty();
  const calculate = (date: Date) => {
    const key = keyOf(date);
    const month = key.slice(0, 7);
    days[key] ??= empty();
    months[month] ??= empty();
    return [days[key], months[month]];
  };
  const summaries = bills.map((bill) => {
    const cost = totalOf(bill.lines.map((line) => line.quantity.times(line.referenceRate)));
    for (const summary of [...calculate(bill.date), gross]) {
      summary.sales = summary.sales.plus(bill.taxable);
      summary.cost = summary.cost.plus(cost);
      summary.bills++;
    }
    return {
      ...bill, cost, margin: bill.taxable.minus(cost),
      lines: bill.lines.map((line) => ({ ...line, spread: line.saleRate.minus(line.referenceRate) })),
    };
  });
  for (const expense of expenses) {
    for (const summary of calculate(expense.date)) summary.expenses = summary.expenses.plus(expense.amount ?? 0);
  }
  const totals = (groups: Record<string, Daily>) =>
    Object.fromEntries(Object.entries(groups).map(([key, summary]) => [key, values(summary)]));
  return { days: totals(days), months: totals(months), gross: values(gross), bills: summaries };
}
