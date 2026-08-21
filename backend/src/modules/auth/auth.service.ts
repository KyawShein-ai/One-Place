import bcrypt from 'bcryptjs';
import * as jwt from 'jsonwebtoken';
import type { SignOptions } from 'jsonwebtoken';
import { AppError } from '../../common/errors/app-error';
import type { EmailService } from '../../common/services/email.service';
import { createNumericOtp, createSecureToken, hashToken } from '../../common/utils/crypto';
import { createDefaultAvatarUrl, normalizeAvatarUrl } from '../../common/utils/default-avatar';
import { normalizeEmail, normalizeMyanmarPhone } from '../../common/validation/account-validation';
import { env } from '../../config/env';
import { logger } from '../../config/logger';
import { AuditLogService, type AuditContext } from '../audit/audit-log.service';
import type { UserDocument } from '../users/user.model';
import { UserRepository } from '../users/user.repository';
import type { JwtPayload } from './auth.types';
import { PendingRegistrationRepository } from './pending-registration.repository';
import { SessionRepository } from './session.repository';

interface RegisterInput {
  fullName: string;
  phone: string;
  email: string;
  password: string;
  acceptedTerms: true;
  acceptedPrivacyPolicy: true;
}

interface LoginInput {
  email: string;
  password: string;
}

interface DeviceMetadataInput {
  deviceId?: string;
  deviceName?: string;
  platform?: string;
}

interface AuthResponse {
  accessToken: string;
  refreshToken: string;
  user: {
    id: string;
    fullName: string;
    email: string;
    phone?: string;
    role: string;
    status: string;
    verifiedEmail: boolean;
    profileImageUrl: string;
    nrcVerification: UserDocument['nrcVerification'];
    sellerVerification: UserDocument['sellerVerification'];
  };
}

interface UserAuditContext extends AuditContext {
  userId: string;
}

export class AuthService {
  constructor(
    private readonly userRepository: UserRepository,
    private readonly pendingRegistrationRepository: PendingRegistrationRepository,
    private readonly sessionRepository: SessionRepository,
    private readonly emailService: EmailService,
    private readonly auditLogService: AuditLogService,
  ) {}

  private signAccessToken(payload: JwtPayload): string {
    const options: SignOptions = {
      expiresIn: env.JWT_ACCESS_EXPIRES_IN as SignOptions['expiresIn'],
      algorithm: 'HS256',
    };

    return jwt.sign(payload, env.JWT_ACCESS_SECRET, options);
  }

  private normalizeDeviceMetadata(input: DeviceMetadataInput): Required<DeviceMetadataInput> {
    return {
      deviceId: input.deviceId?.trim() || createSecureToken(12),
      deviceName: input.deviceName?.trim() || 'Unknown Device',
      platform: input.platform?.trim() || 'unknown',
    };
  }

  private mapUser(user: UserDocument) {
    // Privacy boundary: match UserService.toProfile — never return OCR rawText,
    // document paths, NRC numbers, or other verification internals on auth responses.
    return {
      id: user._id.toString(),
      fullName: user.fullName,
      email: user.email,
      phone: user.phone,
      role: user.role,
      status: this.getUserStatus(user),
      verifiedEmail: user.verifiedEmail,
      profileImageUrl:
        normalizeAvatarUrl(user.profileImageUrl) ??
        createDefaultAvatarUrl(user.email, user.fullName),
      nrcVerification: {
        status: user.nrcVerification?.status ?? 'not_submitted',
      },
      sellerVerification: {
        status: user.sellerVerification?.status ?? 'unverified',
      },
      sellerType: user.sellerType ?? (user.role === 'seller' || user.role === 'admin' ? 'personal' : undefined),
    };
  }

  private getUserStatus(user: UserDocument): 'ACTIVE' | 'INACTIVE' | 'SUSPENDED' | 'DELETED' {
    return user.status ?? 'ACTIVE';
  }

  private async recordAudit(action: Parameters<AuditLogService['record']>[0], status: Parameters<AuditLogService['record']>[1], context: AuditContext): Promise<void> {
    await this.auditLogService.record(action, status, context);
  }

  private async ensureUserCanAuthenticate(user: UserDocument, auditContext: AuditContext, auditAction: Parameters<AuditLogService['record']>[0]): Promise<void> {
    if (!user.verifiedEmail) {
      logger.warn('Authentication blocked for unverified email', {
        userId: user._id.toString(),
        ipAddress: auditContext.ipAddress,
        action: auditAction,
      });
      await this.recordAudit(auditAction, 'failure', {
        ...auditContext,
        userId: user._id.toString(),
      });
      throw new AppError('Email verification is required to continue.', 403, 'EMAIL_NOT_VERIFIED');
    }

    const status = this.getUserStatus(user);
    if (status === 'SUSPENDED' || status === 'DELETED') {
      logger.warn('Authentication blocked for unavailable account', {
        userId: user._id.toString(),
        ipAddress: auditContext.ipAddress,
        action: auditAction,
        accountStatus: status,
      });
      await this.recordAudit(auditAction, 'failure', {
        ...auditContext,
        userId: user._id.toString(),
      });
      throw new AppError('This account is not available.', 403, 'ACCOUNT_UNAVAILABLE');
    }
  }

  private async issueSession(user: UserDocument, device: DeviceMetadataInput, ipAddress: string): Promise<AuthResponse> {
    const normalizedDevice = this.normalizeDeviceMetadata(device);
    const refreshToken = createSecureToken(32);
    const refreshTokenHash = hashToken(refreshToken);
    const expiresAt = new Date(Date.now() + env.REFRESH_TOKEN_EXPIRES_DAYS * 24 * 60 * 60 * 1000);

    const session = await this.sessionRepository.upsertSession({
      userId: user._id.toString(),
      deviceId: normalizedDevice.deviceId,
      deviceName: normalizedDevice.deviceName,
      platform: normalizedDevice.platform,
      ipAddress,
      refreshTokenHash,
      expiresAt,
    });

    const accessToken = this.signAccessToken({
      sub: user._id.toString(),
      email: user.email,
      role: user.role,
      sid: session._id.toString(),
    });

    return {
      accessToken,
      refreshToken,
      user: this.mapUser(user),
    };
  }

  async register(input: RegisterInput, auditContext: AuditContext): Promise<void> {
    const normalizedEmail = normalizeEmail(input.email);
    const normalizedPhone = normalizeMyanmarPhone(input.phone);

    const existingUserByEmail = await this.userRepository.findByEmail(normalizedEmail);
    if (existingUserByEmail) {
      logger.warn('Registration rejected due to existing email', { email: 'redacted' });
      await this.recordAudit('REGISTRATION', 'failure', auditContext);
      throw new AppError('Unable to create account.', 409, 'REGISTRATION_FAILED');
    }

    const existingUserByPhone = await this.userRepository.findByPhone(normalizedPhone);
    if (existingUserByPhone) {
      logger.warn('Registration rejected due to existing phone', { phone: 'redacted' });
      await this.recordAudit('REGISTRATION', 'failure', auditContext);
      throw new AppError('Unable to create account.', 409, 'REGISTRATION_FAILED');
    }

    const pendingByEmail = await this.pendingRegistrationRepository.findByEmail(normalizedEmail);
    if (pendingByEmail && pendingByEmail.expiresAt > new Date()) {
      logger.warn('Registration rejected due to pending email verification', { email: 'redacted' });
      await this.recordAudit('REGISTRATION', 'failure', auditContext);
      throw new AppError('Unable to create account.', 409, 'REGISTRATION_FAILED');
    }
    if (pendingByEmail) {
      await this.pendingRegistrationRepository.deleteById(pendingByEmail._id.toString());
    }

    const pendingByPhone = await this.pendingRegistrationRepository.findByPhone(normalizedPhone);
    if (pendingByPhone && pendingByPhone.expiresAt > new Date()) {
      logger.warn('Registration rejected due to pending phone verification', { phone: 'redacted' });
      await this.recordAudit('REGISTRATION', 'failure', auditContext);
      throw new AppError('Unable to create account.', 409, 'REGISTRATION_FAILED');
    }
    if (pendingByPhone) {
      await this.pendingRegistrationRepository.deleteById(pendingByPhone._id.toString());
    }

    const acceptedAt = new Date();
    const passwordHash = await bcrypt.hash(input.password, 12);
    const otp = createNumericOtp();
    const otpHash = hashToken(otp);
    const expiresAt = new Date(Date.now() + env.REGISTRATION_OTP_EXPIRES_MINUTES * 60 * 1000);
    const resendAvailableAt = new Date(Date.now() + env.REGISTRATION_OTP_RESEND_SECONDS * 1000);

    await this.pendingRegistrationRepository.create({
      fullName: input.fullName.trim(),
      phone: normalizedPhone,
      email: normalizedEmail,
      passwordHash,
      otpHash,
      acceptedTermsAt: acceptedAt,
      acceptedPrivacyPolicyAt: acceptedAt,
      expiresAt,
      resendAvailableAt,
    });

    await this.emailService.sendRegistrationOtp({
      to: normalizedEmail,
      fullName: input.fullName.trim(),
      otp,
    });

    await this.recordAudit('OTP_REQUEST', 'success', auditContext);
  }

  async resendRegistrationOtp(email: string, auditContext: AuditContext): Promise<void> {
    const normalizedEmail = normalizeEmail(email);
    const pendingRegistration = await this.pendingRegistrationRepository.findByEmail(normalizedEmail);
    if (!pendingRegistration) {
      await this.recordAudit('OTP_REQUEST', 'failure', auditContext);
      throw new AppError('Registration session not found. Please register again.', 404, 'REGISTRATION_NOT_FOUND');
    }

    if (pendingRegistration.expiresAt <= new Date()) {
      await this.pendingRegistrationRepository.deleteById(pendingRegistration._id.toString());
      await this.recordAudit('OTP_REQUEST', 'failure', auditContext);
      throw new AppError('Registration session expired. Please register again.', 400, 'REGISTRATION_EXPIRED');
    }

    if (pendingRegistration.resendAvailableAt > new Date()) {
      await this.recordAudit('OTP_REQUEST', 'failure', auditContext);
      throw new AppError('Please wait before requesting another verification code.', 429, 'OTP_RESEND_NOT_ALLOWED', {
        retryAfterSeconds: Math.ceil((pendingRegistration.resendAvailableAt.getTime() - Date.now()) / 1000),
      });
    }

    const otp = createNumericOtp();
    const otpHash = hashToken(otp);
    const expiresAt = new Date(Date.now() + env.REGISTRATION_OTP_EXPIRES_MINUTES * 60 * 1000);
    const resendAvailableAt = new Date(Date.now() + env.REGISTRATION_OTP_RESEND_SECONDS * 1000);

    await this.pendingRegistrationRepository.updateOtp(pendingRegistration._id.toString(), {
      otpHash,
      expiresAt,
      resendAvailableAt,
    });

    await this.emailService.sendRegistrationOtp({
      to: pendingRegistration.email,
      fullName: pendingRegistration.fullName,
      otp,
    });

    await this.recordAudit('OTP_REQUEST', 'success', auditContext);
  }

  async verifyRegistrationOtp(email: string, otp: string, auditContext: AuditContext): Promise<{ email: string }> {
    const normalizedEmail = normalizeEmail(email);
    const pendingRegistration = await this.pendingRegistrationRepository.findByEmail(normalizedEmail);
    if (!pendingRegistration) {
      await this.recordAudit('OTP_VERIFICATION', 'failure', auditContext);
      throw new AppError('Registration session not found. Please register again.', 404, 'REGISTRATION_NOT_FOUND');
    }

    if (pendingRegistration.expiresAt <= new Date()) {
      await this.pendingRegistrationRepository.deleteById(pendingRegistration._id.toString());
      await this.recordAudit('OTP_VERIFICATION', 'failure', auditContext);
      throw new AppError('Verification code expired. Please register again.', 400, 'REGISTRATION_OTP_EXPIRED');
    }

    if (pendingRegistration.failedAttempts >= env.REGISTRATION_OTP_MAX_ATTEMPTS) {
      await this.pendingRegistrationRepository.deleteById(pendingRegistration._id.toString());
      await this.recordAudit('OTP_VERIFICATION', 'failure', auditContext);
      throw new AppError('Maximum verification attempts exceeded. Please register again.', 429, 'REGISTRATION_OTP_MAX_ATTEMPTS_EXCEEDED');
    }

    const otpHash = hashToken(otp.trim());
    if (otpHash !== pendingRegistration.otpHash) {
      const failedAttempts = pendingRegistration.failedAttempts + 1;
      if (failedAttempts >= env.REGISTRATION_OTP_MAX_ATTEMPTS) {
        await this.pendingRegistrationRepository.deleteById(pendingRegistration._id.toString());
        await this.recordAudit('OTP_VERIFICATION', 'failure', auditContext);
        throw new AppError('Maximum verification attempts exceeded. Please register again.', 429, 'REGISTRATION_OTP_MAX_ATTEMPTS_EXCEEDED');
      }

      await this.pendingRegistrationRepository.incrementAttempts(pendingRegistration._id.toString(), failedAttempts);
      await this.recordAudit('OTP_VERIFICATION', 'failure', auditContext);
      throw new AppError('Invalid verification code.', 400, 'INVALID_REGISTRATION_OTP');
    }

    const duplicateEmail = await this.userRepository.findByEmail(normalizedEmail);
    if (duplicateEmail) {
      logger.warn('Registration verification rejected due to duplicate email', { email: 'redacted' });
      await this.pendingRegistrationRepository.deleteById(pendingRegistration._id.toString());
      await this.recordAudit('REGISTRATION', 'failure', auditContext);
      throw new AppError('Unable to create account.', 409, 'REGISTRATION_FAILED');
    }

    const duplicatePhone = await this.userRepository.findByPhone(pendingRegistration.phone);
    if (duplicatePhone) {
      logger.warn('Registration verification rejected due to duplicate phone', { phone: 'redacted' });
      await this.pendingRegistrationRepository.deleteById(pendingRegistration._id.toString());
      await this.recordAudit('REGISTRATION', 'failure', auditContext);
      throw new AppError('Unable to create account.', 409, 'REGISTRATION_FAILED');
    }

    const createdUser = await this.userRepository.create({
      fullName: pendingRegistration.fullName,
      email: pendingRegistration.email,
      phone: pendingRegistration.phone,
      passwordHash: pendingRegistration.passwordHash,
      role: 'buyer',
      verifiedEmail: true,
      profileImageUrl: createDefaultAvatarUrl(pendingRegistration.email, pendingRegistration.fullName),
      acceptedTermsAt: pendingRegistration.acceptedTermsAt,
      acceptedPrivacyPolicyAt: pendingRegistration.acceptedPrivacyPolicyAt,
    });

    await this.pendingRegistrationRepository.deleteById(pendingRegistration._id.toString());

    const successContext: UserAuditContext = {
      ...auditContext,
      userId: createdUser._id.toString(),
    };
    await this.recordAudit('OTP_VERIFICATION', 'success', successContext);
    await this.recordAudit('REGISTRATION', 'success', successContext);

    return { email: normalizedEmail };
  }

  async login(input: LoginInput, device: DeviceMetadataInput, ipAddress: string, auditDevice: string) {
    const auditContext: AuditContext = {
      ipAddress,
      device: auditDevice,
    };

    const normalizedEmail = normalizeEmail(input.email);
    const user = await this.userRepository.findByEmail(normalizedEmail);
    if (!user) {
      logger.warn('Login failed: user not found', { email: 'redacted', ipAddress });
      await this.recordAudit('LOGIN', 'failure', auditContext);
      throw new AppError('Invalid email or password.', 401, 'INVALID_CREDENTIALS');
    }

    await this.ensureUserCanAuthenticate(user, {
      ...auditContext,
      userId: user._id.toString(),
    }, 'LOGIN');

    if (user.lockedUntil && user.lockedUntil > new Date()) {
      logger.warn('Login blocked due to temporary account lock', { userId: user._id.toString(), ipAddress });
      await this.recordAudit('LOGIN', 'failure', {
        ...auditContext,
        userId: user._id.toString(),
      });
      throw new AppError('Too many failed login attempts. Please try again later.', 423, 'ACCOUNT_LOCKED');
    }

    const passwordMatch = await bcrypt.compare(input.password, user.passwordHash);
    if (!passwordMatch) {
      const failedAttempts = user.failedLoginAttempts + 1;
      const lockedUntil = failedAttempts >= env.LOGIN_MAX_FAILED_ATTEMPTS
        ? new Date(Date.now() + env.LOGIN_LOCK_MINUTES * 60 * 1000)
        : undefined;
      await this.userRepository.recordFailedLoginAttempt(user._id.toString(), failedAttempts, lockedUntil);
      logger.warn('Login failed: invalid password', {
        userId: user._id.toString(),
        ipAddress,
        failedAttempts,
        accountLocked: lockedUntil != null,
      });
      await this.recordAudit('LOGIN', 'failure', {
        ...auditContext,
        userId: user._id.toString(),
      });
      throw new AppError(
        lockedUntil ? 'Too many failed login attempts. Please try again later.' : 'Invalid email or password.',
        lockedUntil ? 423 : 401,
        lockedUntil ? 'ACCOUNT_LOCKED' : 'INVALID_CREDENTIALS',
      );
    }

    await this.userRepository.recordSuccessfulLogin(user._id.toString());
    const now = new Date();
    user.status = 'ACTIVE';
    user.lastLoginAt = now;
    user.lastActiveAt = now;
    const authResponse = await this.issueSession(user, device, ipAddress);
    await this.recordAudit('LOGIN', 'success', {
      ...auditContext,
      userId: user._id.toString(),
    });
    return authResponse;
  }

  async refreshSession(refreshToken: string, device: DeviceMetadataInput, ipAddress: string, auditDevice: string) {
    const auditContext: AuditContext = {
      ipAddress,
      device: auditDevice,
    };

    const refreshTokenHash = hashToken(refreshToken);
    const session = await this.sessionRepository.findByRefreshTokenHash(refreshTokenHash);
    if (!session) {
      // Reuse of a rotated refresh token: revoke that device session so the
      // attacker's newly issued tokens for the same session cannot continue.
      const reusedSession =
        await this.sessionRepository.findByPreviousRefreshTokenHash(refreshTokenHash);
      if (reusedSession) {
        const reuseAudit: UserAuditContext = {
          ...auditContext,
          userId: reusedSession.userId.toString(),
        };
        await this.sessionRepository.deleteById(reusedSession._id.toString());
        logger.warn('Refresh token reuse detected; session revoked', {
          userId: reusedSession.userId.toString(),
          sessionId: reusedSession._id.toString(),
          ipAddress,
        });
        await this.recordAudit('REFRESH_TOKEN', 'failure', reuseAudit);
        throw new AppError('Session is invalid or expired.', 401, 'INVALID_SESSION');
      }

      await this.recordAudit('REFRESH_TOKEN', 'failure', auditContext);
      throw new AppError('Session is invalid or expired.', 401, 'INVALID_SESSION');
    }

    const sessionAuditContext: UserAuditContext = {
      ...auditContext,
      userId: session.userId.toString(),
    };

    if (session.expiresAt <= new Date()) {
      await this.sessionRepository.deleteById(session._id.toString());
      await this.recordAudit('REFRESH_TOKEN', 'failure', sessionAuditContext);
      throw new AppError('Session is invalid or expired.', 401, 'INVALID_SESSION');
    }

    const user = await this.userRepository.findById(session.userId.toString());
    if (!user) {
      await this.sessionRepository.deleteById(session._id.toString());
      await this.recordAudit('REFRESH_TOKEN', 'failure', sessionAuditContext);
      throw new AppError('Session is invalid or expired.', 401, 'INVALID_SESSION');
    }

    try {
      await this.ensureUserCanAuthenticate(user, sessionAuditContext, 'REFRESH_TOKEN');
    } catch (error) {
      await this.sessionRepository.deleteById(session._id.toString());
      throw error;
    }

    const normalizedDevice = this.normalizeDeviceMetadata(device);
    const nextRefreshToken = createSecureToken(32);
    const nextRefreshTokenHash = hashToken(nextRefreshToken);
    const nextExpiresAt = new Date(Date.now() + env.REFRESH_TOKEN_EXPIRES_DAYS * 24 * 60 * 60 * 1000);
    const previousHash = session.refreshTokenHash;

    await this.sessionRepository.rotateSession(
      session._id.toString(),
      previousHash,
      nextRefreshTokenHash,
      nextExpiresAt,
      ipAddress,
      normalizedDevice.deviceName,
      normalizedDevice.platform,
    );
    await this.userRepository.touchLastActiveAt(user._id.toString());

    const accessToken = this.signAccessToken({
      sub: user._id.toString(),
      email: user.email,
      role: user.role,
      sid: session._id.toString(),
    });

    await this.recordAudit('REFRESH_TOKEN', 'success', sessionAuditContext);

    return {
      accessToken,
      refreshToken: nextRefreshToken,
      user: this.mapUser(user),
    };
  }

  async logout(sessionId: string | undefined, auditContext: UserAuditContext): Promise<void> {
    if (sessionId) {
      await this.sessionRepository.deleteById(sessionId);
    }

    await this.recordAudit('LOGOUT', 'success', auditContext);
  }

  async logoutAll(userId: string, auditContext: UserAuditContext): Promise<void> {
    await this.sessionRepository.deleteByUserId(userId);
    await this.recordAudit('LOGOUT', 'success', auditContext);
  }

  async listSessions(userId: string, currentSessionId?: string) {
    const sessions = await this.sessionRepository.listByUserId(userId);
    return sessions.map((session) => ({
      id: session._id.toString(),
      deviceId: session.deviceId,
      deviceName: session.deviceName,
      platform: session.platform,
      ipAddress: session.ipAddress,
      createdAt: session.createdAt,
      lastActiveAt: session.lastActiveAt,
      isCurrent: currentSessionId === session._id.toString(),
    }));
  }

  async requestPasswordResetOtp(email: string, auditContext: AuditContext): Promise<void> {
    const normalizedEmail = normalizeEmail(email);
    const user = await this.userRepository.findByEmail(normalizedEmail);

    if (!user) {
      await this.recordAudit('OTP_REQUEST', 'failure', auditContext);
      return;
    }

    const userAuditContext: UserAuditContext = {
      ...auditContext,
      userId: user._id.toString(),
    };

    const existingRequest = await this.userRepository.getPasswordResetRequestByUserId(user._id.toString());
    if (existingRequest && existingRequest.otpHash && existingRequest.resendAvailableAt > new Date()) {
      await this.recordAudit('OTP_REQUEST', 'failure', userAuditContext);
      throw new AppError('Please wait before requesting another verification code.', 429, 'OTP_RESEND_NOT_ALLOWED', {
        retryAfterSeconds: Math.ceil((existingRequest.resendAvailableAt.getTime() - Date.now()) / 1000),
      });
    }

    const otp = createNumericOtp();
    const otpHash = hashToken(otp);
    const expiresAt = new Date(Date.now() + env.RESET_OTP_EXPIRES_MINUTES * 60 * 1000);
    const resendAvailableAt = new Date(Date.now() + env.RESET_OTP_RESEND_SECONDS * 1000);

    await this.userRepository.upsertPasswordResetOtp(user._id.toString(), otpHash, expiresAt, resendAvailableAt);
    await this.emailService.sendPasswordResetOtp({
      to: user.email,
      fullName: user.fullName,
      otp,
    });
    await this.recordAudit('OTP_REQUEST', 'success', userAuditContext);
  }

  async resendPasswordResetOtp(email: string, auditContext: AuditContext): Promise<void> {
    await this.requestPasswordResetOtp(email, auditContext);
  }

  async verifyPasswordResetOtp(email: string, otp: string, auditContext: AuditContext): Promise<{ resetToken: string }> {
    const normalizedEmail = normalizeEmail(email);
    const user = await this.userRepository.findByEmail(normalizedEmail);
    if (!user) {
      await this.recordAudit('OTP_VERIFICATION', 'failure', auditContext);
      throw new AppError('Verification code is invalid or expired.', 400, 'INVALID_OTP');
    }

    const userAuditContext: UserAuditContext = {
      ...auditContext,
      userId: user._id.toString(),
    };

    const request = await this.userRepository.getPasswordResetRequestByUserId(user._id.toString());
    if (!request?.otpHash || request.expiresAt <= new Date()) {
      if (request) {
        await this.userRepository.deletePasswordResetRequest(request.id);
      }
      await this.recordAudit('OTP_VERIFICATION', 'failure', userAuditContext);
      throw new AppError('Verification code is invalid or expired.', 400, 'INVALID_OTP');
    }

    if (request.failedAttempts >= env.RESET_OTP_MAX_ATTEMPTS) {
      await this.userRepository.deletePasswordResetRequest(request.id);
      await this.recordAudit('OTP_VERIFICATION', 'failure', userAuditContext);
      throw new AppError('Maximum verification attempts exceeded. Please request a new code.', 429, 'OTP_MAX_ATTEMPTS_EXCEEDED');
    }

    const otpHash = hashToken(otp);
    if (otpHash !== request.otpHash) {
      const failedAttempts = request.failedAttempts + 1;
      if (failedAttempts >= env.RESET_OTP_MAX_ATTEMPTS) {
        await this.userRepository.deletePasswordResetRequest(request.id);
        await this.recordAudit('OTP_VERIFICATION', 'failure', userAuditContext);
        throw new AppError('Maximum verification attempts exceeded. Please request a new code.', 429, 'OTP_MAX_ATTEMPTS_EXCEEDED');
      }

      await this.userRepository.incrementPasswordResetOtpAttempts(request.id, failedAttempts);
      await this.recordAudit('OTP_VERIFICATION', 'failure', userAuditContext);
      throw new AppError('Verification code is invalid or expired.', 400, 'INVALID_OTP');
    }

    const resetToken = createSecureToken(24);
    const resetTokenHash = hashToken(resetToken);
    const resetSessionExpiresAt = new Date(Date.now() + env.RESET_SESSION_EXPIRES_MINUTES * 60 * 1000);
    await this.userRepository.activatePasswordResetSession(request.id, resetTokenHash, resetSessionExpiresAt);
    await this.recordAudit('OTP_VERIFICATION', 'success', userAuditContext);

    return { resetToken };
  }

  async resetPassword(email: string, resetToken: string, password: string, auditContext: AuditContext): Promise<void> {
    const normalizedEmail = normalizeEmail(email);
    const user = await this.userRepository.findByEmail(normalizedEmail);
    if (!user) {
      await this.recordAudit('PASSWORD_RESET', 'failure', auditContext);
      throw new AppError('Password reset session is invalid or expired.', 400, 'INVALID_RESET_SESSION');
    }

    const userAuditContext: UserAuditContext = {
      ...auditContext,
      userId: user._id.toString(),
    };

    const resetTokenHash = hashToken(resetToken);
    const request = await this.userRepository.getValidPasswordResetSession(user._id.toString(), resetTokenHash);
    if (!request) {
      await this.recordAudit('PASSWORD_RESET', 'failure', userAuditContext);
      throw new AppError('Password reset session is invalid or expired.', 400, 'INVALID_RESET_SESSION');
    }

    const passwordHash = await bcrypt.hash(password, 12);
    await this.userRepository.updatePassword(user._id.toString(), passwordHash);
    await this.userRepository.deletePasswordResetRequest(request.id);
    // Invalidate all sessions so a compromised account cannot keep using old tokens.
    await this.sessionRepository.deleteByUserId(user._id.toString());
    await this.recordAudit('PASSWORD_RESET', 'success', userAuditContext);
  }
}
