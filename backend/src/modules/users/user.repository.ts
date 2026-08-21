import { Types } from 'mongoose';
import { PasswordResetTokenModel } from './password-reset.model';
import { UserModel, type SellerVerificationStatus, type UserAccountStatus, type UserDocument } from './user.model';
import type { UserRole } from '../auth/auth.types';

interface CreateUserInput {
  fullName: string;
  email: string;
  phone?: string;
  passwordHash: string;
  role?: UserRole;
  status?: UserAccountStatus;
  verifiedEmail?: boolean;
  profileImageUrl?: string;
  acceptedTermsAt?: Date;
  acceptedPrivacyPolicyAt?: Date;
}

interface UpdateUserProfileInput {
  fullName?: string;
  phone?: string;
  profileImageUrl?: string;
}

export class UserRepository {
  async create(input: CreateUserInput): Promise<UserDocument> {
    return UserModel.create(input);
  }

  async findById(userId: string): Promise<UserDocument | null> {
    return UserModel.findById(userId).exec();
  }

  async findByEmail(email: string): Promise<UserDocument | null> {
    return UserModel.findOne({ email: email.toLowerCase() }).exec();
  }

  async findByPhone(phone: string): Promise<UserDocument | null> {
    return UserModel.findOne({ phone }).exec();
  }

  async updateProfile(userId: string, input: UpdateUserProfileInput): Promise<UserDocument | null> {
    return UserModel.findByIdAndUpdate(
      userId,
      { $set: input },
      { returnDocument: 'after', runValidators: true },
    ).exec();
  }

  async updatePassword(userId: string, passwordHash: string): Promise<void> {
    await UserModel.findByIdAndUpdate(userId, { $set: { passwordHash } }, { runValidators: true }).exec();
  }

  async recordFailedLoginAttempt(userId: string, failedAttempts: number, lockedUntil?: Date): Promise<void> {
    await UserModel.findByIdAndUpdate(
      userId,
      {
        $set: {
          failedLoginAttempts: failedAttempts,
          ...(lockedUntil ? { lockedUntil } : {}),
        },
        ...(lockedUntil ? {} : { $unset: { lockedUntil: 1 } }),
      },
      { runValidators: true },
    ).exec();
  }

  async resetLoginAttempts(userId: string): Promise<void> {
    await UserModel.findByIdAndUpdate(
      userId,
      {
        $set: { failedLoginAttempts: 0 },
        $unset: { lockedUntil: 1 },
      },
      { runValidators: true },
    ).exec();
  }

  async recordSuccessfulLogin(userId: string): Promise<void> {
    const now = new Date();
    await UserModel.findByIdAndUpdate(
      userId,
      {
        $set: {
          failedLoginAttempts: 0,
          lastLoginAt: now,
          lastActiveAt: now,
          status: 'ACTIVE',
        },
        $unset: { lockedUntil: 1 },
      },
      { runValidators: true },
    ).exec();
  }

  async touchLastActiveAt(userId: string): Promise<void> {
    await UserModel.findByIdAndUpdate(
      userId,
      {
        $set: {
          lastActiveAt: new Date(),
        },
      },
      { runValidators: true },
    ).exec();
  }

  async touchLastActiveAtAndGet(userId: string): Promise<UserDocument | null> {
    return UserModel.findByIdAndUpdate(
      userId,
      {
        $set: {
          lastActiveAt: new Date(),
        },
      },
      { returnDocument: 'after', runValidators: true },
    ).exec();
  }

  async markInactiveAccounts(cutoffDate: Date): Promise<number> {
    const result = await UserModel.updateMany(
      {
        $and: [
          {
            $or: [
              { status: 'ACTIVE' },
              { status: { $exists: false } },
            ],
          },
          {
            $or: [
              {
                $and: [
                  {
                    $or: [
                      { lastLoginAt: { $exists: false } },
                      { lastLoginAt: null },
                    ],
                  },
                  { createdAt: { $lt: cutoffDate } },
                ],
              },
              {
                $and: [
                  {
                    $or: [
                      { lastActiveAt: { $exists: false } },
                      { lastActiveAt: null },
                    ],
                  },
                  { lastLoginAt: { $lt: cutoffDate } },
                ],
              },
              { lastActiveAt: { $lt: cutoffDate } },
            ],
          },
        ],
      },
      {
        $set: {
          status: 'INACTIVE',
        },
      },
      { runValidators: true },
    ).exec();

    return result.modifiedCount ?? 0;
  }

  async attachNrcImagePath(userId: string, nrcImagePath: string): Promise<void> {
    await UserModel.findByIdAndUpdate(
      userId,
      { $set: { 'nrcVerification.nrcImagePath': nrcImagePath } },
      { runValidators: true },
    ).exec();
  }

  async markNrcVerificationPending(
    userId: string,
    rawText: string,
    nrcNumber: string,
    confidence: number,
    nrcImagePath?: string,
    extractedName?: string,
    extractedNrcId?: string,
  ): Promise<void> {
    await UserModel.findByIdAndUpdate(userId, {
      $set: {
        'nrcVerification.status': 'pending',
        'nrcVerification.rawText': rawText,
        'nrcVerification.nrcNumber': nrcNumber,
        'nrcVerification.confidence': confidence,
        ...(nrcImagePath ? { 'nrcVerification.nrcImagePath': nrcImagePath } : {}),
        ...(extractedName ? { 'nrcVerification.extractedName': extractedName } : {}),
        ...(extractedNrcId ? { 'nrcVerification.extractedNrcId': extractedNrcId } : {}),
      },
      $unset: {
        'nrcVerification.rejectionReason': 1,
        'nrcVerification.verifiedAt': 1,
      },
    }, { runValidators: true }).exec();
  }

  async setNrcVerificationResult(userId: string, approved: boolean, note?: string): Promise<void> {
    await UserModel.findByIdAndUpdate(userId, {
      $set: {
        'nrcVerification.status': approved ? 'verified' : 'rejected',
        ...(approved
          ? { 'nrcVerification.verifiedAt': new Date() }
          : { 'nrcVerification.rejectionReason': note ?? 'Rejected by admin review' }),
      },
      ...(approved ? { $unset: { 'nrcVerification.rejectionReason': 1 } } : { $unset: { 'nrcVerification.verifiedAt': 1 } }),
    }, { runValidators: true }).exec();
  }

  async setSellerVerificationStatus(
    userId: string,
    status: SellerVerificationStatus,
    note?: string,
    extras?: {
      faceImagePath?: string;
      longitude?: number;
      latitude?: number;
    },
  ): Promise<void> {
    const update: Record<string, unknown> = {
      'sellerVerification.status': status,
    };

    if (status === 'pending') {
      update['sellerVerification.requestedAt'] = new Date();
    } else {
      update['sellerVerification.reviewedAt'] = new Date();
      update['sellerVerification.reviewNote'] = note ?? null;
    }
    const current = await UserModel.findById(userId).select('role sellerType').lean().exec();
    if (status === 'verified') {
      update.role = 'seller';
      if (current?.sellerType !== 'business') {
        update.sellerType = 'personal';
      }
    }
    if (status === 'unverified' || status === 'rejected') {
      if (current?.role !== 'seller' || current?.sellerType !== 'business') {
        update.role = 'buyer';
        update.sellerType = 'personal';
      }
    }
    if (extras?.faceImagePath) {
      update['sellerVerification.faceImagePath'] = extras.faceImagePath;
    }
    if (
      typeof extras?.longitude === 'number' &&
      typeof extras?.latitude === 'number' &&
      Number.isFinite(extras.longitude) &&
      Number.isFinite(extras.latitude)
    ) {
      update['sellerVerification.location'] = {
        type: 'Point',
        coordinates: [extras.longitude, extras.latitude],
      };
    }

    await UserModel.findByIdAndUpdate(userId, {
      $set: update,
      ...(status === 'pending'
        ? {
            $unset: {
              'sellerVerification.reviewedAt': 1,
              'sellerVerification.reviewNote': 1,
            },
          }
        : {}),
    }, { runValidators: true }).exec();
  }

  async upsertPasswordResetOtp(
    userId: string,
    otpHash: string,
    expiresAt: Date,
    resendAvailableAt: Date,
  ): Promise<void> {
    await PasswordResetTokenModel.findOneAndUpdate(
      { userId: new Types.ObjectId(userId) },
      {
        $set: {
          userId: new Types.ObjectId(userId),
          otpHash,
          expiresAt,
          resendAvailableAt,
          failedAttempts: 0,
        },
        $unset: {
          resetTokenHash: 1,
        },
      },
      { upsert: true, returnDocument: 'after', runValidators: true },
    ).exec();
  }

  async getPasswordResetRequestByUserId(userId: string): Promise<{
    id: string;
    otpHash?: string;
    resetTokenHash?: string;
    expiresAt: Date;
    resendAvailableAt: Date;
    failedAttempts: number;
  } | null> {
    const request = await PasswordResetTokenModel.findOne({ userId: new Types.ObjectId(userId) }).lean().exec();

    if (!request) {
      return null;
    }

    return {
      id: request._id.toString(),
      otpHash: request.otpHash,
      resetTokenHash: request.resetTokenHash,
      expiresAt: request.expiresAt,
      resendAvailableAt: request.resendAvailableAt,
      failedAttempts: request.failedAttempts,
    };
  }

  async incrementPasswordResetOtpAttempts(requestId: string, failedAttempts: number): Promise<void> {
    await PasswordResetTokenModel.findByIdAndUpdate(
      requestId,
      { $set: { failedAttempts } },
      { runValidators: true },
    ).exec();
  }

  async activatePasswordResetSession(requestId: string, resetTokenHash: string, expiresAt: Date): Promise<void> {
    await PasswordResetTokenModel.findByIdAndUpdate(
      requestId,
      {
        $set: {
          resetTokenHash,
          expiresAt,
          failedAttempts: 0,
        },
        $unset: {
          otpHash: 1,
        },
      },
      { runValidators: true },
    ).exec();
  }

  async getValidPasswordResetSession(userId: string, resetTokenHash: string): Promise<{ id: string } | null> {
    const request = await PasswordResetTokenModel.findOne({
      userId: new Types.ObjectId(userId),
      resetTokenHash,
      expiresAt: { $gt: new Date() },
    }).lean().exec();

    if (!request) {
      return null;
    }

    return { id: request._id.toString() };
  }

  async deletePasswordResetRequest(requestId: string): Promise<void> {
    await PasswordResetTokenModel.findByIdAndDelete(requestId).exec();
  }
}
