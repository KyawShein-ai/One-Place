import { AppError } from '../../common/errors/app-error';
import { createDefaultAvatarUrl, normalizeAvatarUrl } from '../../common/utils/default-avatar';
import type { UserDocument } from './user.model';
import { UserRepository } from './user.repository';

interface UpdateProfileInput {
  fullName?: string;
  phone?: string;
  profileImageUrl?: string;
}

function isDuplicateKeyError(error: unknown): boolean {
  return Boolean(
    error &&
      typeof error === 'object' &&
      'code' in error &&
      (error as { code?: unknown }).code === 11000,
  );
}

function isPhoneDuplicateKeyError(error: unknown): boolean {
  if (!isDuplicateKeyError(error)) {
    return false;
  }

  const keyPattern = (error as { keyPattern?: Record<string, unknown> }).keyPattern;
  if (keyPattern && Object.prototype.hasOwnProperty.call(keyPattern, 'phone')) {
    return true;
  }

  const keyValue = (error as { keyValue?: Record<string, unknown> }).keyValue;
  if (keyValue && Object.prototype.hasOwnProperty.call(keyValue, 'phone')) {
    return true;
  }

  const message = error instanceof Error ? error.message : '';
  return /phone/i.test(message);
}

function phoneAlreadyInUse(): AppError {
  return new AppError('This phone number is already in use.', 409, 'PHONE_ALREADY_IN_USE');
}

export class UserService {
  constructor(private readonly userRepository: UserRepository) {}

  toProfile(user: UserDocument) {
    return {
      id: user._id.toString(),
      fullName: user.fullName,
      email: user.email,
      phone: user.phone,
      role: user.role,
      status: user.status ?? 'ACTIVE',
      verifiedEmail: user.verifiedEmail,
      profileImageUrl:
        normalizeAvatarUrl(user.profileImageUrl) ??
        createDefaultAvatarUrl(user.email, user.fullName),
      lastLoginAt: user.lastLoginAt,
      lastActiveAt: user.lastActiveAt,
      nrcVerification: {
        status: user.nrcVerification?.status ?? 'not_submitted',
      },
      sellerVerification: {
        status: user.sellerVerification?.status ?? 'unverified',
      },
      sellerType: user.sellerType ?? (user.role === 'seller' || user.role === 'admin' ? 'personal' : undefined),
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    };
  }

  async getById(userId: string) {
    const user = await this.userRepository.findById(userId);
    if (!user) {
      throw new AppError('User not found.', 404, 'USER_NOT_FOUND');
    }

    return this.toProfile(user);
  }

  async updateProfile(userId: string, input: UpdateProfileInput) {
    const sanitizedInput: UpdateProfileInput = Object.fromEntries(
      Object.entries(input).filter(([, value]) => value !== undefined),
    ) as UpdateProfileInput;

    if (sanitizedInput.phone) {
      const existing = await this.userRepository.findByPhone(sanitizedInput.phone);
      if (existing && existing._id.toString() !== userId) {
        throw phoneAlreadyInUse();
      }
    }

    let user: UserDocument | null;
    try {
      user = await this.userRepository.updateProfile(userId, sanitizedInput);
    } catch (error: unknown) {
      if (isPhoneDuplicateKeyError(error)) {
        throw phoneAlreadyInUse();
      }
      throw error;
    }

    if (!user) {
      throw new AppError('User not found.', 404, 'USER_NOT_FOUND');
    }

    return this.toProfile(user);
  }
}
