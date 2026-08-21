import { RevenueTransactionModel } from './revenue.model';
import { SubscriptionModel } from '../subscriptions/subscription.model';
import { FlashDropModel } from '../flash-drops/flash-drop.model';
import { PlatformPaymentModel } from '../payments/platform-payment.model';
import { PaymentModel } from '../payments/payment.model';

export class RevenueService {
  async getAnalytics() {
    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const startOfYear = new Date(now.getFullYear(), 0, 1);

    const [
      revenueBySource,
      monthlyRevenue,
      yearlyRevenue,
      platformPaymentStats,
      orderPaymentStats,
      subscriptionStatusCounts,
      activeSubscriptions,
      subscriptionsByPlan,
      flashDropCounts,
    ] = await Promise.all([
      RevenueTransactionModel.aggregate([
        { $match: { status: 'recognized' } },
        {
          $group: {
            _id: '$source',
            total: { $sum: '$amount' },
            count: { $sum: 1 },
          },
        },
      ]).exec(),
      RevenueTransactionModel.aggregate([
        { $match: { status: 'recognized', recognizedAt: { $gte: startOfMonth } } },
        { $group: { _id: null, total: { $sum: '$amount' }, count: { $sum: 1 } } },
      ]).exec(),
      RevenueTransactionModel.aggregate([
        { $match: { status: 'recognized', recognizedAt: { $gte: startOfYear } } },
        { $group: { _id: null, total: { $sum: '$amount' }, count: { $sum: 1 } } },
      ]).exec(),
      PlatformPaymentModel.aggregate([
        {
          $group: {
            _id: '$status',
            count: { $sum: 1 },
            amount: { $sum: '$amount' },
          },
        },
      ]).exec(),
      PaymentModel.aggregate([
        {
          $group: {
            _id: '$status',
            count: { $sum: 1 },
            amount: { $sum: '$amount' },
          },
        },
      ]).exec(),
      SubscriptionModel.aggregate([
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ]).exec(),
      SubscriptionModel.countDocuments({
        status: 'active',
        endsAt: { $gt: now },
      }).exec(),
      SubscriptionModel.aggregate([
        { $match: { status: 'active', endsAt: { $gt: now } } },
        { $group: { _id: '$planCode', count: { $sum: 1 } } },
      ]).exec(),
      FlashDropModel.aggregate([
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ]).exec(),
    ]);

    const sourceMap = Object.fromEntries(
      revenueBySource.map((r) => [r._id, { total: r.total, count: r.count }]),
    );
    const subscriptionRevenue = sourceMap.subscription?.total ?? 0;
    const flashDropRevenue = sourceMap.flash_drop?.total ?? 0;

    const platformStatus = Object.fromEntries(
      platformPaymentStats.map((s) => [s._id, { count: s.count, amount: s.amount }]),
    );
    const orderStatus = Object.fromEntries(
      orderPaymentStats.map((s) => [s._id, { count: s.count, amount: s.amount }]),
    );

    const subscriptionStatus = Object.fromEntries(
      subscriptionStatusCounts.map((s) => [s._id, s.count]),
    );
    const flashStatus = Object.fromEntries(
      flashDropCounts.map((f) => [f._id, f.count]),
    );

    return {
      totalRevenue: subscriptionRevenue + flashDropRevenue,
      subscriptionRevenue,
      flashDropRevenue,
      monthlyRevenue: monthlyRevenue[0]?.total ?? 0,
      yearlyRevenue: yearlyRevenue[0]?.total ?? 0,
      successfulPayments:
        (platformStatus.succeeded?.count ?? 0) + (orderStatus.succeeded?.count ?? 0),
      failedPayments: (platformStatus.failed?.count ?? 0) + (orderStatus.failed?.count ?? 0),
      cancelledPayments:
        (platformStatus.cancelled?.count ?? 0) + (orderStatus.cancelled?.count ?? 0),
      activeSubscriptions,
      expiredSubscriptions: subscriptionStatus.expired ?? 0,
      cancelledSubscriptions: subscriptionStatus.cancelled ?? 0,
      subscriptionsByPlan: Object.fromEntries(
        subscriptionsByPlan.map((s) => [s._id, s.count]),
      ),
      flashDropCount: flashStatus,
      activeFlashDrops: flashStatus.active ?? 0,
      expiredFlashDrops: flashStatus.expired ?? 0,
      cancelledFlashDrops: flashStatus.cancelled ?? 0,
      currency: 'MMK',
      generatedAt: now.toISOString(),
    };
  }

  async listTransactions(page = 1, limit = 20, source?: 'subscription' | 'flash_drop') {
    const filter: Record<string, unknown> = { status: 'recognized' };
    if (source) filter.source = source;
    const [items, total] = await Promise.all([
      RevenueTransactionModel.find(filter)
        .sort({ recognizedAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean()
        .exec(),
      RevenueTransactionModel.countDocuments(filter).exec(),
    ]);
    return {
      items: items.map((r) => ({
        id: String(r._id),
        source: r.source,
        sourceId: String(r.sourceId),
        paymentId: String(r.paymentId),
        userId: String(r.userId),
        amount: r.amount,
        currency: r.currency,
        transactionId: r.transactionId,
        status: r.status,
        recognizedAt: r.recognizedAt.toISOString(),
      })),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 0,
    };
  }
}
