import { env } from '../../config/env';
import { logger } from '../../config/logger';
import { FlashDropService } from '../flash-drops/flash-drop.service';
import { SubscriptionService } from '../subscriptions/subscription.service';

/** Periodic expiry for subscriptions and flash drops. */
export class MonetizationLifecycleService {
  private intervalHandle?: NodeJS.Timeout;

  constructor(
    private readonly subscriptions = new SubscriptionService(),
    private readonly flashDrops = new FlashDropService(),
  ) {}

  start(): void {
    if (this.intervalHandle || env.NODE_ENV === 'test') {
      return;
    }
    const intervalMs = 60_000;
    this.intervalHandle = setInterval(() => {
      void this.runExpiryPass();
    }, intervalMs);
    this.intervalHandle.unref();
  }

  stop(): void {
    if (!this.intervalHandle) return;
    clearInterval(this.intervalHandle);
    this.intervalHandle = undefined;
  }

  async runExpiryPass(): Promise<void> {
    try {
      const [subs, flashes] = await Promise.all([
        this.subscriptions.expireDueSubscriptions(),
        this.flashDrops.expireDue(),
      ]);
      if (subs > 0 || flashes > 0) {
        logger.info('Monetization expiry pass completed', {
          expiredSubscriptions: subs,
          expiredFlashDrops: flashes,
        });
      }
    } catch (error) {
      logger.error('Monetization expiry pass failed', {
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }
}
