import { AuthThrottleModel, type AuthThrottleDocument } from './auth-throttle.model';

interface ConsumeThrottleInput {
  action: string;
  scopeType: 'ip' | 'email' | 'phone';
  scopeValue: string;
  maxAttempts: number;
  windowMs: number;
}

export class AuthThrottleRepository {
  async consume(input: ConsumeThrottleInput): Promise<{ allowed: boolean; retryAfterSeconds: number }> {
    const now = new Date();
    const existing = await AuthThrottleModel.findOne({
      action: input.action,
      scopeType: input.scopeType,
      scopeValue: input.scopeValue,
    }).exec();

    if (!existing || existing.windowExpiresAt <= now) {
      await AuthThrottleModel.findOneAndUpdate(
        {
          action: input.action,
          scopeType: input.scopeType,
          scopeValue: input.scopeValue,
        },
        {
          $set: {
            attemptCount: 1,
            windowExpiresAt: new Date(now.getTime() + input.windowMs),
          },
          $setOnInsert: {
            action: input.action,
            scopeType: input.scopeType,
            scopeValue: input.scopeValue,
          },
        },
        { upsert: true, returnDocument: 'after', runValidators: true, setDefaultsOnInsert: true },
      ).exec();

      return { allowed: true, retryAfterSeconds: 0 };
    }

    if (existing.attemptCount >= input.maxAttempts) {
      return {
        allowed: false,
        retryAfterSeconds: Math.max(1, Math.ceil((existing.windowExpiresAt.getTime() - now.getTime()) / 1000)),
      };
    }

    await AuthThrottleModel.findByIdAndUpdate(
      existing._id,
      { $set: { attemptCount: existing.attemptCount + 1 } },
      { runValidators: true },
    ).exec();

    return { allowed: true, retryAfterSeconds: 0 };
  }

  async clear(action: string, scopeType: 'ip' | 'email' | 'phone', scopeValue: string): Promise<void> {
    await AuthThrottleModel.deleteOne({ action, scopeType, scopeValue }).exec();
  }

  async find(action: string, scopeType: 'ip' | 'email' | 'phone', scopeValue: string): Promise<AuthThrottleDocument | null> {
    return AuthThrottleModel.findOne({ action, scopeType, scopeValue }).exec();
  }
}
