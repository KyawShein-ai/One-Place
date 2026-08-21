import { Types } from 'mongoose';
import { UserSessionModel, type UserSessionDocument } from './session.model';

interface UpsertSessionInput {
  userId: string;
  deviceId: string;
  deviceName: string;
  platform: string;
  ipAddress: string;
  refreshTokenHash: string;
  expiresAt: Date;
}

export class SessionRepository {
  async upsertSession(input: UpsertSessionInput): Promise<UserSessionDocument> {
    return UserSessionModel.findOneAndUpdate(
      {
        userId: new Types.ObjectId(input.userId),
        deviceId: input.deviceId,
      },
      {
        $set: {
          deviceName: input.deviceName,
          platform: input.platform,
          ipAddress: input.ipAddress,
          refreshTokenHash: input.refreshTokenHash,
          expiresAt: input.expiresAt,
          lastActiveAt: new Date(),
        },
        $setOnInsert: {
          userId: new Types.ObjectId(input.userId),
          deviceId: input.deviceId,
        },
      },
      { upsert: true, returnDocument: 'after', runValidators: true, setDefaultsOnInsert: true },
    ).exec();
  }

  async findById(sessionId: string): Promise<UserSessionDocument | null> {
    return UserSessionModel.findById(sessionId).exec();
  }

  async findByRefreshTokenHash(refreshTokenHash: string): Promise<UserSessionDocument | null> {
    return UserSessionModel.findOne({ refreshTokenHash }).exec();
  }

  async findByPreviousRefreshTokenHash(
    previousRefreshTokenHash: string,
  ): Promise<UserSessionDocument | null> {
    return UserSessionModel.findOne({ previousRefreshTokenHash }).exec();
  }

  async touchSession(sessionId: string, ipAddress: string): Promise<void> {
    await UserSessionModel.findByIdAndUpdate(
      sessionId,
      {
        $set: {
          lastActiveAt: new Date(),
          ipAddress,
        },
      },
      { runValidators: true },
    ).exec();
  }

  async rotateSession(
    sessionId: string,
    previousRefreshTokenHash: string,
    refreshTokenHash: string,
    expiresAt: Date,
    ipAddress: string,
    deviceName?: string,
    platform?: string,
  ): Promise<void> {
    await UserSessionModel.findByIdAndUpdate(
      sessionId,
      {
        $set: {
          previousRefreshTokenHash,
          refreshTokenHash,
          expiresAt,
          ipAddress,
          lastActiveAt: new Date(),
          ...(deviceName ? { deviceName } : {}),
          ...(platform ? { platform } : {}),
        },
      },
      { runValidators: true },
    ).exec();
  }

  async deleteById(sessionId: string): Promise<void> {
    await UserSessionModel.findByIdAndDelete(sessionId).exec();
  }

  async deleteByUserId(userId: string): Promise<void> {
    await UserSessionModel.deleteMany({ userId: new Types.ObjectId(userId) }).exec();
  }

  async listByUserId(userId: string): Promise<UserSessionDocument[]> {
    return UserSessionModel.find({
      userId: new Types.ObjectId(userId),
      expiresAt: { $gt: new Date() },
    }).sort({ lastActiveAt: -1 }).exec();
  }
}
