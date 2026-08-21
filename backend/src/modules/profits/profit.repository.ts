import { Types } from 'mongoose';
import { OrderModel } from '../orders/order.model';
import {
  PROFIT_TIMEZONE,
  RECOGNIZED_ORDER_STATUSES,
  fillDailySales,
  type ProfitWindow,
} from './profit.range';

export interface ProfitProductRow {
  productId: string;
  title: string;
  unitsSold: number;
  salesAmount: number;
}

export interface ProfitRecentOrder {
  id: string;
  orderNumber: string;
  total: number;
  currency: string;
  status: string;
  createdAt: string;
}

export interface ProfitSummaryRecord {
  totalSales: number;
  orderCount: number;
  unitsSold: number;
  cancelledOrderCount: number;
  cancelledAmount: number;
  dailySales: Array<{ date: string; sales: number }>;
  productSales: ProfitProductRow[];
  recentOrders: ProfitRecentOrder[];
}

interface FacetTotals {
  _id: null;
  totalSales: number;
  orderCount: number;
  unitsSold: number;
}

interface FacetCancelled {
  _id: null;
  count: number;
  amount: number;
}

interface FacetDaily {
  _id: string;
  sales: number;
}

interface FacetProduct {
  _id: Types.ObjectId;
  title: string;
  unitsSold: number;
  salesAmount: number;
}

interface FacetRecent {
  _id: Types.ObjectId;
  orderNumber: string;
  total: number;
  currency: string;
  status: string;
  createdAt: Date;
}

export class ProfitRepository {
  async summarize(sellerId: string, window: ProfitWindow): Promise<ProfitSummaryRecord> {
    const createdAt: Record<string, Date> = { $lt: window.to };
    if (window.from) {
      createdAt.$gte = window.from;
    }

    const match = {
      sellerId: new Types.ObjectId(sellerId),
      createdAt,
    };

    const recognizedMatch = {
      paymentStatus: 'succeeded',
      status: { $in: [...RECOGNIZED_ORDER_STATUSES] },
    };

    const [facet] = await OrderModel.aggregate<{
      recognized: FacetTotals[];
      cancelled: FacetCancelled[];
      daily: FacetDaily[];
      products: FacetProduct[];
      recent: FacetRecent[];
    }>([
      { $match: match },
      {
        $facet: {
          recognized: [
            { $match: recognizedMatch },
            {
              $group: {
                _id: null,
                totalSales: { $sum: '$total' },
                orderCount: { $sum: 1 },
                unitsSold: { $sum: { $sum: '$items.quantity' } },
              },
            },
          ],
          cancelled: [
            { $match: { status: 'cancelled' } },
            {
              $group: {
                _id: null,
                count: { $sum: 1 },
                amount: { $sum: '$total' },
              },
            },
          ],
          daily: [
            { $match: recognizedMatch },
            {
              $group: {
                _id: {
                  $dateToString: {
                    format: '%Y-%m-%d',
                    date: '$createdAt',
                    timezone: PROFIT_TIMEZONE,
                  },
                },
                sales: { $sum: '$total' },
              },
            },
          ],
          products: [
            { $match: recognizedMatch },
            { $unwind: '$items' },
            {
              $group: {
                _id: '$items.productId',
                title: { $last: '$items.title' },
                unitsSold: { $sum: '$items.quantity' },
                salesAmount: { $sum: '$items.lineTotal' },
              },
            },
            { $sort: { salesAmount: -1, unitsSold: -1 } },
          ],
          recent: [
            { $match: recognizedMatch },
            { $sort: { createdAt: -1 } },
            { $limit: 5 },
            {
              $project: {
                orderNumber: 1,
                total: 1,
                currency: 1,
                status: 1,
                createdAt: 1,
              },
            },
          ],
        },
      },
    ]).exec();

    const totals = facet?.recognized[0];
    const cancelled = facet?.cancelled[0];
    const dailyMap = new Map((facet?.daily ?? []).map((row) => [row._id, row.sales]));

    return {
      totalSales: totals?.totalSales ?? 0,
      orderCount: totals?.orderCount ?? 0,
      unitsSold: totals?.unitsSold ?? 0,
      cancelledOrderCount: cancelled?.count ?? 0,
      cancelledAmount: cancelled?.amount ?? 0,
      dailySales: fillDailySales(window.days, dailyMap),
      productSales: (facet?.products ?? []).map((row) => ({
        productId: String(row._id),
        title: row.title,
        unitsSold: row.unitsSold,
        salesAmount: row.salesAmount,
      })),
      recentOrders: (facet?.recent ?? []).map((row) => ({
        id: String(row._id),
        orderNumber: row.orderNumber,
        total: row.total,
        currency: row.currency ?? 'MMK',
        status: row.status,
        createdAt: row.createdAt.toISOString(),
      })),
    };
  }
}
