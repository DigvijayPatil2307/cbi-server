import { Prisma } from '@prisma/client';
import { amount } from '../../common/business-money';

export async function stockTotals(db: Prisma.TransactionClient, productIds?: number[]) {
  const groups = await db.stockMovement.groupBy({
    by: ['productId', 'direction'],
    where: productIds ? { productId: { in: productIds } } : {},
    _sum: { quantity: true },
  });
  const totals = new Map<number, { incoming: Prisma.Decimal; outgoing: Prisma.Decimal }>();
  for (const row of groups) {
    const stock = totals.get(row.productId) ?? { incoming: amount(0), outgoing: amount(0) };
    stock[row.direction === 'IN' ? 'incoming' : 'outgoing'] = row._sum.quantity ?? amount(0);
    totals.set(row.productId, stock);
  }
  return totals;
}

export async function inventoryRows(db: Prisma.TransactionClient, showCosts = true) {
  const [products, totals] = await Promise.all([
    db.product.findMany({ orderBy: { id: 'asc' }, omit: { referenceRate: !showCosts } }), stockTotals(db),
  ]);
  return products.map((product) => {
    const { incoming, outgoing } = totals.get(product.id) ?? { incoming: amount(0), outgoing: amount(0) };
    const available = incoming.minus(outgoing);
    return {
      ...product, incoming, outgoing, available,
      lowStock: product.minimumStock.gt(0) && available.lte(product.minimumStock),
    };
  });
}
