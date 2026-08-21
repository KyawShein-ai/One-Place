import { ProfitRepository } from './profit.repository';
import { resolveProfitWindow, type ProfitRangeKey } from './profit.range';

export class ProfitService {
  constructor(private readonly profitRepository: ProfitRepository) {}

  async getSummary(sellerId: string, range: ProfitRangeKey, now = new Date()) {
    const window = resolveProfitWindow(range, now);
    const record = await this.profitRepository.summarize(sellerId, window);
    const averageOrderValue =
      record.orderCount > 0 ? record.totalSales / record.orderCount : 0;

    return {
      range: window.range,
      timezone: window.timezone,
      currency: 'MMK',
      from: window.from?.toISOString() ?? null,
      to: window.to.toISOString(),
      totalSales: record.totalSales,
      orderCount: record.orderCount,
      unitsSold: record.unitsSold,
      averageOrderValue,
      cancelledOrderCount: record.cancelledOrderCount,
      cancelledAmount: record.cancelledAmount,
      dailySales: record.dailySales,
      productSales: record.productSales,
      recentOrders: record.recentOrders,
    };
  }
}
