import { Types } from 'mongoose';
import { DeviceTokenModel } from './device-token.model';

export class DeviceTokenRepository {
  async upsertToken(input: {
    userId: string;
    token: string;
    platform?: string;
    deviceId?: string;
    appVersion?: string;
  }) {
    if (input.deviceId) {
      // A physical app installation has one current FCM token. Token rotation must
      // not leave older tokens for the same installation active.
      await DeviceTokenModel.updateMany(
        {
          userId: new Types.ObjectId(input.userId),
          deviceId: input.deviceId,
          token: { $ne: input.token },
          isActive: true,
        },
        { $set: { isActive: false } },
      ).exec();
    }
    const existing = await DeviceTokenModel.findOne({ token: input.token })
      .select('userId')
      .lean()
      .exec();
    if (existing && String(existing.userId) !== String(input.userId)) {
      // Do not allow one authenticated user to claim another user's FCM token.
      throw new Error('FCM token is already registered to a different account.');
    }

    return DeviceTokenModel.findOneAndUpdate(
      { token: input.token },
      {
        $set: {
          userId: new Types.ObjectId(input.userId),
          token: input.token,
          platform: input.platform ?? 'unknown',
          deviceId: input.deviceId,
          appVersion: input.appVersion,
          lastSeenAt: new Date(),
          isActive: true,
        },
      },
      { upsert: true, returnDocument: 'after' },
    ).exec();
  }

  async listActiveTokens(userId: string): Promise<string[]> {
    const docs = await DeviceTokenModel.find({ userId, isActive: true }).select('token').lean().exec();
    return docs.map((d) => d.token).filter(Boolean);
  }

  async deactivateTokens(tokens: string[]): Promise<void> {
    if (!tokens.length) return;
    await DeviceTokenModel.updateMany({ token: { $in: tokens } }, { $set: { isActive: false } }).exec();
  }

  async removeToken(userId: string, token: string): Promise<void> {
    // Deactivate (do not hard-delete) so logout/unregister is auditable and
    // re-login can safely reactivate/upsert the same installation token.
    await DeviceTokenModel.updateOne(
      { userId, token },
      { $set: { isActive: false, lastSeenAt: new Date() } },
    ).exec();
  }
}
