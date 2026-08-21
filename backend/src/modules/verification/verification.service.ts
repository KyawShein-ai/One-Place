import { AppError } from '../../common/errors/app-error';
import { logger } from '../../config/logger';
import { AuditLogService, type AuditContext } from '../audit/audit-log.service';
import { assertOwnedPrivatePath, readOwnedPrivateFile } from '../documents/documents.service';
import { UserRepository } from '../users/user.repository';
import { parseNrcFromText } from './nrc-parser';
import type { OcrProvider } from './ocr/ocr-provider';

export class VerificationService {
  constructor(
    private readonly userRepository: UserRepository,
    private readonly ocrProvider: OcrProvider,
    private readonly auditLogService: AuditLogService,
  ) {}

  async submitNrc(
    userId: string,
    _auditContext?: AuditContext,
    nrcImagePath?: string,
  ) {
    const user = await this.userRepository.findById(userId);
    if (!user) {
      throw new AppError('User not found.', 404, 'USER_NOT_FOUND');
    }
    if (!nrcImagePath) {
      throw new AppError('NRC image is required.', 400, 'NRC_IMAGE_REQUIRED');
    }
    assertOwnedPrivatePath(userId, nrcImagePath);

    const fileBytes = await readOwnedPrivateFile(userId, nrcImagePath);
    const jpeg = fileBytes.length >= 3 && fileBytes[0] === 0xff && fileBytes[1] === 0xd8;
    const png = fileBytes.length >= 4 && fileBytes[0] === 0x89 && fileBytes[1] === 0x50;
    const riff = fileBytes.length >= 4 && fileBytes[0] === 0x52 && fileBytes[1] === 0x49;
    if (!jpeg && !png && !riff) {
      throw new AppError('NRC OCR requires a real image file.', 400, 'INVALID_OCR_IMAGE');
    }
    logger.info('NRC OCR will use private file bytes.', {
      userId,
      bytes: fileBytes.length,
      pathOwned: nrcImagePath.startsWith(`/uploads/private/${userId}/`),
    });
    const ocrImageBase64 = fileBytes.toString('base64');

    try {
      const ocrResult = await this.ocrProvider.extractTextFromImage({ imageBase64: ocrImageBase64 });
      const parsed = parseNrcFromText(ocrResult.text);
      const nrcNumber = parsed.formattedNrcNumber.trim();
      const extractedName = parsed.extractedName?.trim();
      if (!nrcNumber) {
        throw new AppError('Unable to parse a valid NRC number from OCR text.', 400, 'INVALID_NRC_TEXT');
      }
      if (!extractedName) {
        throw new AppError(
          'OCR could not read the Myanmar name on the NRC. Choose a clearer front-side photo.',
          400,
          'NRC_NAME_NOT_FOUND',
        );
      }

      const finalConfidence = Math.max(parsed.confidence || 0, ocrResult.confidence || 0);

      await this.userRepository.markNrcVerificationPending(
        userId,
        ocrResult.text,
        nrcNumber,
        finalConfidence,
        nrcImagePath,
        extractedName,
        nrcNumber,
      );

      return {
        status: 'pending',
        nrcNumber,
        extractedName,
        extractedNrcId: nrcNumber,
        confidence: finalConfidence,
        ocrPendingReview: true,
      };
    } catch (error) {
      if (nrcImagePath) {
        await this.userRepository.attachNrcImagePath(userId, nrcImagePath);
      }
      throw error;
    }
  }

  async reviewNrc(userId: string, approved: boolean, note?: string, _auditContext?: AuditContext): Promise<void> {
    const user = await this.userRepository.findById(userId);
    if (!user) {
      throw new AppError('User not found.', 404, 'USER_NOT_FOUND');
    }

    if (user.nrcVerification.status !== 'pending') {
      throw new AppError('NRC verification is not in pending state.', 400, 'NRC_REVIEW_INVALID_STATE');
    }

    await this.userRepository.setNrcVerificationResult(userId, approved, note);
    if (!approved) {
      await this.userRepository.setSellerVerificationStatus(userId, 'unverified');
    }
  }

  async requestSellerVerification(
    userId: string,
    auditContext: AuditContext,
    input?: {
      faceImagePath?: string;
      nrcImagePath?: string;
      longitude?: number;
      latitude?: number;
    },
  ): Promise<void> {
    const user = await this.userRepository.findById(userId);
    if (!user) {
      await this.auditLogService.record('SELLER_VERIFICATION', 'failure', auditContext);
      throw new AppError('User not found.', 404, 'USER_NOT_FOUND');
    }

    const nrcReady =
      user.nrcVerification.status === 'verified' ||
      (user.nrcVerification.status === 'pending' &&
        Boolean(user.nrcVerification.nrcNumber) &&
        Boolean(user.nrcVerification.extractedName) &&
        Boolean(user.nrcVerification.nrcImagePath || input?.nrcImagePath));
    if (!nrcReady) {
      await this.auditLogService.record('SELLER_VERIFICATION', 'failure', auditContext);
      throw new AppError('NRC verification must be submitted before seller request.', 400, 'NRC_NOT_VERIFIED');
    }

    if (user.sellerVerification.status === 'verified') {
      await this.auditLogService.record('SELLER_VERIFICATION', 'failure', auditContext);
      throw new AppError('Seller verification is already approved.', 409, 'SELLER_ALREADY_VERIFIED');
    }

    if (user.sellerVerification.status === 'pending') {
      await this.auditLogService.record('SELLER_VERIFICATION', 'failure', auditContext);
      throw new AppError('Seller verification request is already pending.', 409, 'SELLER_VERIFICATION_ALREADY_PENDING');
    }

    if (input?.faceImagePath) assertOwnedPrivatePath(userId, input.faceImagePath);
    if (input?.nrcImagePath) assertOwnedPrivatePath(userId, input.nrcImagePath);

    const facePath = input?.faceImagePath ?? user.sellerVerification.faceImagePath;
    const hasGps =
      (typeof input?.longitude === 'number' && typeof input?.latitude === 'number') ||
      user.sellerVerification.location?.type === 'Point';
    const legacyVerifiedNrc = user.nrcVerification.status === 'verified';
    if (!legacyVerifiedNrc && (!facePath || !hasGps)) {
      await this.auditLogService.record('SELLER_VERIFICATION', 'failure', auditContext);
      throw new AppError(
        'Face scan and GPS location are required to become a Seller.',
        400,
        'SELLER_APPLICATION_INCOMPLETE',
      );
    }

    if (input?.nrcImagePath) {
      await this.userRepository.markNrcVerificationPending(
        userId,
        user.nrcVerification.rawText ?? '',
        user.nrcVerification.nrcNumber ?? '',
        user.nrcVerification.confidence ?? 0,
        input.nrcImagePath,
        user.nrcVerification.extractedName,
        user.nrcVerification.extractedNrcId ?? user.nrcVerification.nrcNumber,
      );
    }

    await this.userRepository.setSellerVerificationStatus(userId, 'pending', undefined, {
      faceImagePath: facePath,
      longitude: input?.longitude,
      latitude: input?.latitude,
    });
    await this.auditLogService.record('SELLER_VERIFICATION', 'success', auditContext);
  }

  async reviewSellerVerification(userId: string, approved: boolean, note?: string, auditContext?: AuditContext): Promise<void> {
    const user = await this.userRepository.findById(userId);
    if (!user) {
      if (auditContext) {
        await this.auditLogService.record('SELLER_VERIFICATION', 'failure', auditContext);
      }
      throw new AppError('User not found.', 404, 'USER_NOT_FOUND');
    }

    if (user.sellerVerification.status !== 'pending') {
      if (auditContext) {
        await this.auditLogService.record('SELLER_VERIFICATION', 'failure', auditContext);
      }
      throw new AppError('Seller verification is not in pending state.', 400, 'SELLER_REVIEW_INVALID_STATE');
    }

    await this.userRepository.setSellerVerificationStatus(
      userId,
      approved ? 'verified' : 'unverified',
      note,
    );
    if (approved && user.nrcVerification.status === 'pending') {
      await this.userRepository.setNrcVerificationResult(userId, true, note);
    }
    if (auditContext) {
      await this.auditLogService.record('SELLER_VERIFICATION', 'success', auditContext);
    }
  }

  async getVerificationStatus(userId: string) {
    const user = await this.userRepository.findById(userId);
    if (!user) {
      throw new AppError('User not found.', 404, 'USER_NOT_FOUND');
    }

    const { rawText: _rawText, ...safeNrc } = user.nrcVerification ?? { status: 'not_submitted' };
    return {
      nrcVerification: safeNrc,
      sellerVerification: {
        status: user.sellerVerification.status,
        requestedAt: user.sellerVerification.requestedAt,
        reviewedAt: user.sellerVerification.reviewedAt,
        faceImagePath: user.sellerVerification.faceImagePath,
        location:
          user.sellerVerification.location?.type === 'Point'
            ? {
                longitude: user.sellerVerification.location.coordinates[0],
                latitude: user.sellerVerification.location.coordinates[1],
              }
            : undefined,
      },
    };
  }
}
