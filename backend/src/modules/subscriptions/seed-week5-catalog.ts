import { SubscriptionPlanModel } from '../subscriptions/subscription-plan.model';
import { FlashDropPackageModel } from '../flash-drops/flash-drop-package.model';
import { logger } from '../../config/logger';

/** Idempotent seed of Week 5 catalog data (plans + flash packages). */
export async function seedWeek5Catalog(): Promise<void> {
  const plans = [
    {
      code: 'market_monthly',
      name: 'Market Monthly',
      billingCycle: 'monthly' as const,
      price: 10_000,
      currency: 'MMK',
      benefits: [
        'Business Seller storefront',
        'Verified badge eligibility after admin approval',
        'Expanded listing capacity',
        'Priority ranking support',
      ],
      status: 'active' as const,
      sortOrder: 1,
    },
    {
      code: 'market_yearly',
      name: 'Market Yearly',
      billingCycle: 'yearly' as const,
      price: 100_000,
      currency: 'MMK',
      benefits: [
        'Everything in Monthly',
        'Two months free vs monthly billing',
        'Business Seller storefront',
        'Verified badge eligibility after admin approval',
      ],
      status: 'active' as const,
      sortOrder: 2,
    },
  ];

  for (const plan of plans) {
    await SubscriptionPlanModel.updateOne(
      { code: plan.code },
      { $set: plan },
      { upsert: true },
    ).exec();
  }

  const packages = [
    {
      code: 'flash_6h',
      name: 'Flash 6 Hours',
      durationHours: 6,
      price: 3_000,
      currency: 'MMK',
      notificationPriority: 2,
      promotionPriority: 2,
      description: 'Promote your listing to nearby buyers for 6 hours.',
      status: 'active' as const,
      sortOrder: 1,
    },
    {
      code: 'flash_24h',
      name: 'Flash 24 Hours',
      durationHours: 24,
      price: 8_000,
      currency: 'MMK',
      notificationPriority: 3,
      promotionPriority: 3,
      description: 'Full-day urgent promotion for your product.',
      status: 'active' as const,
      sortOrder: 2,
    },
    {
      code: 'flash_72h',
      name: 'Flash 3 Days',
      durationHours: 72,
      price: 18_000,
      currency: 'MMK',
      notificationPriority: 4,
      promotionPriority: 4,
      description: 'Extended Flash Drop with highest promotion priority.',
      status: 'active' as const,
      sortOrder: 3,
    },
  ];

  for (const pkg of packages) {
    await FlashDropPackageModel.updateOne(
      { code: pkg.code },
      { $set: pkg },
      { upsert: true },
    ).exec();
  }

  logger.info('Week 5 catalog seeded.', {
    plans: plans.length,
    flashPackages: packages.length,
  });
}
