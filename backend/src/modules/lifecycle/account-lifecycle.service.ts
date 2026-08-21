import { env } from '../../config/env';
import { logger } from '../../config/logger';
import { UserRepository } from '../users/user.repository';

export class AccountLifecycleService {
  private intervalHandle?: NodeJS.Timeout;

  constructor(private readonly userRepository: UserRepository) {}

  start(): void {
    if (this.intervalHandle || env.NODE_ENV === 'test') {
      return;
    }

    const intervalMs = env.ACCOUNT_INACTIVITY_JOB_MINUTES * 60 * 1000;
    this.intervalHandle = setInterval(() => {
      void this.runInactiveAccountCheck();
    }, intervalMs);
    this.intervalHandle.unref();
  }

  stop(): void {
    if (!this.intervalHandle) {
      return;
    }
    clearInterval(this.intervalHandle);
    this.intervalHandle = undefined;
  }

  async runInactiveAccountCheck(referenceDate = new Date()): Promise<number> {
    const cutoffDate = new Date(referenceDate.getTime() - (env.ACCOUNT_INACTIVITY_DAYS * 24 * 60 * 60 * 1000));
    const updatedCount = await this.userRepository.markInactiveAccounts(cutoffDate);

    if (updatedCount > 0) {
      logger.info('Inactive account policy applied', {
        updatedCount,
        cutoffDate: cutoffDate.toISOString(),
      });
    }

    return updatedCount;
  }
}
