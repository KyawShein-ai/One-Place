import { Types } from 'mongoose';
import { AppError } from '../../common/errors/app-error';
import { UserModel } from '../users/user.model';
import { BusinessProfileModel } from '../business/business-profile.model';
import type { PaymentProcessInput, PaymentProviderMethod } from '../payments/providers/payment-provider';
import { PlatformPaymentService } from '../payments/platform-payment.service';
import type { PlatformPaymentDocument } from '../payments/platform-payment.model';
import { SubscriptionPlanModel } from './subscription-plan.model';
import { SubscriptionModel, type SubscriptionDocument } from './subscription.model';

const BUSINESS_NAME = 'One Place';

function addBillingPeriod(start: Date, cycle: 'monthly' | 'yearly'): Date {
  const end = new Date(start);
  if (cycle === 'yearly') {
    end.setFullYear(end.getFullYear() + 1);
  } else {
    end.setMonth(end.getMonth() + 1);
  }
  return end;
}

function mapPlan(doc: {
  _id: Types.ObjectId;
  code: string;
  name: string;
  billingCycle: string;
  price: number;
  currency: string;
  benefits: string[];
  status: string;
}) {
  return {
    id: doc._id.toString(),
    code: doc.code,
    name: doc.name,
    billingCycle: doc.billingCycle,
    price: doc.price,
    currency: doc.currency,
    benefits: doc.benefits,
    status: doc.status,
  };
}

function mapSubscription(doc: SubscriptionDocument) {
  return {
    id: doc._id.toString(),
    userId: doc.userId.toString(),
    planId: doc.planId.toString(),
    planCode: doc.planCode,
    planName: doc.planName,
    billingCycle: doc.billingCycle,
    amount: doc.amount,
    currency: doc.currency,
    status: doc.status,
    paymentId: doc.paymentId?.toString(),
    transactionId: doc.transactionId,
    paymentMethod: doc.paymentMethod,
    startsAt: doc.startsAt?.toISOString(),
    endsAt: doc.endsAt?.toISOString(),
    cancelledAt: doc.cancelledAt?.toISOString(),
    receipt: doc.receipt,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

export class SubscriptionService {
  constructor(private readonly platformPayments = new PlatformPaymentService()) {}

  async listPlans() {
    const plans = await SubscriptionPlanModel.find({ status: 'active' })
      .sort({ sortOrder: 1, price: 1 })
      .lean()
      .exec();
    return plans.map((p) => mapPlan(p as never));
  }

  async ensurePersonalSeller(userId: string): Promise<void> {
    const user = await UserModel.findById(userId).exec();
    if (!user) throw new AppError('User not found.', 404, 'USER_NOT_FOUND');
    if (user.role !== 'seller' && user.role !== 'admin') {
      throw new AppError(
        'Become a Seller and complete verification before opening a Market.',
        403,
        'SELLER_REQUIRED',
      );
    }
    if (user.sellerVerification?.status !== 'verified' && user.role !== 'admin') {
      throw new AppError('Seller verification is required.', 403, 'SELLER_NOT_VERIFIED');
    }
  }

  async startCheckout(userId: string, planId: string) {
    await this.ensurePersonalSeller(userId);
    if (!Types.ObjectId.isValid(planId)) {
      throw new AppError('Plan not found.', 404, 'PLAN_NOT_FOUND');
    }
    const plan = await SubscriptionPlanModel.findOne({
      _id: planId,
      status: 'active',
    }).exec();
    if (!plan) throw new AppError('Plan not found.', 404, 'PLAN_NOT_FOUND');

    const existingActive = await SubscriptionModel.findOne({
      userId: new Types.ObjectId(userId),
      status: 'active',
      endsAt: { $gt: new Date() },
    }).exec();
    if (existingActive) {
      return mapSubscription(existingActive);
    }

    const existingPending = await SubscriptionModel.findOne({
      userId: new Types.ObjectId(userId),
      status: 'pending',
    }).exec();
    if (existingPending) {
      existingPending.planId = plan._id as Types.ObjectId;
      existingPending.planCode = plan.code;
      existingPending.planName = plan.name;
      existingPending.billingCycle = plan.billingCycle;
      existingPending.amount = plan.price;
      existingPending.currency = plan.currency;
      await existingPending.save();
      return mapSubscription(existingPending);
    }

    try {
      const created = await SubscriptionModel.create({
        userId: new Types.ObjectId(userId),
        planId: plan._id,
        planCode: plan.code,
        planName: plan.name,
        billingCycle: plan.billingCycle,
        amount: plan.price,
        currency: plan.currency,
        status: 'pending',
      });
      return mapSubscription(created);
    } catch (error: unknown) {
      const code = (error as { code?: number })?.code;
      if (code === 11000) {
        const again = await SubscriptionModel.findOne({
          userId: new Types.ObjectId(userId),
          status: { $in: ['pending', 'active'] },
        }).exec();
        if (again) return mapSubscription(again);
      }
      throw error;
    }
  }

  async initializePayment(
    userId: string,
    subscriptionId: string,
    method: PaymentProviderMethod,
    idempotencyKey: string,
  ) {
    const subscription = await this.requireOwned(userId, subscriptionId);
    if (subscription.status === 'active') {
      throw new AppError('Subscription is already active.', 409, 'ALREADY_ACTIVE');
    }
    if (subscription.status !== 'pending' && subscription.status !== 'draft') {
      throw new AppError('This subscription cannot be paid.', 409, 'SUBSCRIPTION_NOT_PAYABLE');
    }
    subscription.status = 'pending';
    await subscription.save();

    const payment = await this.platformPayments.initialize({
      userId,
      purpose: 'subscription',
      purposeId: subscription.id,
      amount: subscription.amount,
      currency: subscription.currency,
      method,
      idempotencyKey,
    });
    subscription.paymentId = new Types.ObjectId(payment.id);
    await subscription.save();
    return { payment, subscription: mapSubscription(subscription) };
  }

  async processPayment(userId: string, paymentId: string, input: PaymentProcessInput) {
    return this.platformPayments.process(userId, paymentId, input, async (payment) => {
      await this.activateFromPayment(payment);
    });
  }

  private async activateFromPayment(payment: PlatformPaymentDocument): Promise<void> {
    const now = new Date();
    const subscription = await SubscriptionModel.findById(payment.purposeId).exec();
    if (!subscription) {
      throw new AppError('Subscription not found.', 404, 'SUBSCRIPTION_NOT_FOUND');
    }
    if (subscription.status === 'active' && subscription.paymentId?.equals(payment._id)) {
      return;
    }

    const endsAt = addBillingPeriod(now, subscription.billingCycle);
    const updated = await SubscriptionModel.findOneAndUpdate(
      {
        _id: subscription._id,
        status: { $in: ['pending', 'draft'] },
      },
      {
        $set: {
          status: 'active',
          paymentId: payment._id,
          transactionId: payment.transactionId,
          paymentMethod: payment.method,
          startsAt: now,
          endsAt,
          receipt: {
            issuedAt: now,
            businessName: BUSINESS_NAME,
            lines: [
              {
                title: `${subscription.planName} (${subscription.billingCycle})`,
                quantity: 1,
                unitPrice: subscription.amount,
                lineTotal: subscription.amount,
              },
            ],
            subtotal: subscription.amount,
            total: subscription.amount,
            paymentMethod: payment.method,
            paymentStatus: 'succeeded',
          },
        },
      },
      { returnDocument: 'after' },
    ).exec();

    if (!updated) {
      const latest = await SubscriptionModel.findById(subscription._id).exec();
      if (latest?.status === 'active') return;
      throw new AppError('Unable to activate subscription.', 409, 'SUBSCRIPTION_ACTIVATION_FAILED');
    }

    await this.refreshBadge(String(subscription.userId));
  }

  async listMine(userId: string, page = 1, limit = 20) {
    const filter = { userId: new Types.ObjectId(userId) };
    const [items, total] = await Promise.all([
      SubscriptionModel.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .exec(),
      SubscriptionModel.countDocuments(filter).exec(),
    ]);
    return {
      items: items.map(mapSubscription),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 0,
    };
  }

  async getMine(userId: string, subscriptionId: string) {
    return mapSubscription(await this.requireOwned(userId, subscriptionId));
  }

  async getReceipt(userId: string, subscriptionId: string) {
    const subscription = await this.requireOwned(userId, subscriptionId);
    if (!subscription.receipt || subscription.status === 'pending' || subscription.status === 'draft') {
      throw new AppError('Receipt is not available yet.', 409, 'RECEIPT_UNAVAILABLE');
    }
    const user = await UserModel.findById(userId).select('fullName').lean().exec();
    return {
      ...subscription.receipt,
      issuedAt:
        subscription.receipt.issuedAt instanceof Date
          ? subscription.receipt.issuedAt.toISOString()
          : subscription.receipt.issuedAt,
      businessName: subscription.receipt.businessName ?? BUSINESS_NAME,
      orderNumber: subscription.transactionId,
      transactionId: subscription.transactionId,
      planName: subscription.planName,
      billingCycle: subscription.billingCycle,
      startsAt: subscription.startsAt?.toISOString(),
      endsAt: subscription.endsAt?.toISOString(),
      status: subscription.status,
      paymentStatus: 'succeeded',
      buyerName: user?.fullName,
      sellerName: BUSINESS_NAME,
      currency: subscription.currency,
    };
  }

  async cancel(userId: string, subscriptionId: string) {
    const subscription = await this.requireOwned(userId, subscriptionId);
    if (subscription.status === 'cancelled') return mapSubscription(subscription);
    if (subscription.status !== 'active' && subscription.status !== 'pending') {
      throw new AppError('This subscription cannot be cancelled.', 409, 'NOT_CANCELLABLE');
    }
    subscription.status = 'cancelled';
    subscription.cancelledAt = new Date();
    await subscription.save();
    await this.refreshBadge(userId);
    return mapSubscription(subscription);
  }

  async expireDueSubscriptions(): Promise<number> {
    const now = new Date();
    const due = await SubscriptionModel.find({
      status: 'active',
      endsAt: { $lte: now },
    })
      .select('userId')
      .lean()
      .exec();
    if (due.length === 0) return 0;

    const result = await SubscriptionModel.updateMany(
      { status: 'active', endsAt: { $lte: now } },
      { $set: { status: 'expired' } },
    ).exec();

    const userIds = [...new Set(due.map((row) => String(row.userId)))];
    await Promise.all(userIds.map((id) => this.refreshBadge(id)));
    return result.modifiedCount;
  }

  async refreshBadge(userId: string): Promise<void> {
    const [activeSub, profile] = await Promise.all([
      SubscriptionModel.findOne({
        userId: new Types.ObjectId(userId),
        status: 'active',
        endsAt: { $gt: new Date() },
      })
        .lean()
        .exec(),
      BusinessProfileModel.findOne({ userId: new Types.ObjectId(userId) }).exec(),
    ]);
    if (!profile) return;
    const badge =
      Boolean(activeSub) && profile.verificationStatus === 'approved';
    if (profile.verifiedBadgeActive !== badge) {
      profile.verifiedBadgeActive = badge;
      await profile.save();
    }
  }

  private async requireOwned(userId: string, subscriptionId: string) {
    if (!Types.ObjectId.isValid(subscriptionId)) {
      throw new AppError('Subscription not found.', 404, 'SUBSCRIPTION_NOT_FOUND');
    }
    const subscription = await SubscriptionModel.findById(subscriptionId).exec();
    if (!subscription || String(subscription.userId) !== userId) {
      throw new AppError('Subscription not found.', 404, 'SUBSCRIPTION_NOT_FOUND');
    }
    return subscription;
  }
}
