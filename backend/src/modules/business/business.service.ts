import { Types } from 'mongoose';
import { AppError } from '../../common/errors/app-error';
import { calculatePopularity } from '../../common/utils/popularity';
import { isHexObjectId } from '../../common/utils/object-id';
import { UserModel } from '../users/user.model';
import { ProductModel } from '../products/product.model';
import { SubscriptionService } from '../subscriptions/subscription.service';
import { assertOwnedPrivatePath, DocumentsService } from '../documents/documents.service';
import {
  BusinessProfileModel,
  type BusinessVerificationStatus,
} from './business-profile.model';

function isPublicImagePath(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  return !trimmed.includes('/uploads/private/') && !trimmed.includes('uploads/private/');
}

/**
 * Public Store discovery must never return `/uploads/private/...`.
 * Approved store photos are served by GET /business/stores/:sellerId/photo.
 * Product listing images are never used as the business Store image.
 */
async function publicStorePhotoUrl(
  documents: DocumentsService,
  sellerId: string,
  storePhotoPath?: unknown,
): Promise<string | undefined> {
  if (typeof storePhotoPath !== 'string' || !storePhotoPath.trim()) return undefined;
  try {
    documents.resolveOwnedPrivateAbsolute(sellerId, storePhotoPath.trim());
    if (!(await documents.isUsablePrivateImage(sellerId, storePhotoPath.trim()))) return undefined;
    return `/api/v1/business/stores/${sellerId}/photo`;
  } catch {
    return undefined;
  }
}

function publicProfileImageUrl(value?: unknown): string | undefined {
  if (typeof value !== 'string' || !value.trim()) return undefined;
  const trimmed = value.trim();
  if (trimmed.toLowerCase().includes('dicebear.com')) return undefined;
  return isPublicImagePath(trimmed) ? trimmed : undefined;
}

function safePage(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.min(500, Math.max(1, Math.trunc(value)));
}

function safeLimit(value: number): number {
  if (!Number.isFinite(value)) return 20;
  return Math.min(50, Math.max(1, Math.trunc(value)));
}

function assertSafeUploadPath(userId: string, path?: string): void {
  assertOwnedPrivatePath(userId, path);
}

function mapProfile(doc: InstanceType<typeof BusinessProfileModel>) {
  return {
    id: doc._id.toString(),
    userId: doc.userId.toString(),
    storeName: doc.storeName,
    storeAddress: doc.storeAddress,
    city: doc.city,
    township: doc.township,
    location:
      doc.location?.type === 'Point' &&
      Array.isArray(doc.location.coordinates) &&
      doc.location.coordinates.length === 2
        ? {
            longitude: doc.location.coordinates[0],
            latitude: doc.location.coordinates[1],
          }
        : undefined,
    storePhotoPath: doc.storePhotoPath,
    businessLicensePath: doc.businessLicensePath,
    nrcImagePath: doc.nrcImagePath,
    phone: doc.phone,
    verificationStatus: doc.verificationStatus,
    submittedAt: doc.submittedAt?.toISOString(),
    reviewedAt: doc.reviewedAt?.toISOString(),
    reviewNote: doc.reviewNote,
    rejectionReason: doc.rejectionReason,
    verifiedBadgeActive: doc.verifiedBadgeActive,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

export class BusinessService {
  constructor(private readonly subscriptions = new SubscriptionService()) {}

  async getMine(userId: string) {
    const profile = await BusinessProfileModel.findOne({
      userId: new Types.ObjectId(userId),
    }).exec();
    return profile ? mapProfile(profile) : null;
  }

  async upsertDraft(
    userId: string,
    input: {
      storeName: string;
      storeAddress: string;
      city?: string;
      township?: string;
      longitude?: number;
      latitude?: number;
      storePhotoPath?: string;
      businessLicensePath?: string;
      nrcImagePath?: string;
      phone?: string;
    },
  ) {
    await this.subscriptions.ensurePersonalSeller(userId);
    assertSafeUploadPath(userId, input.storePhotoPath);
    assertSafeUploadPath(userId, input.businessLicensePath);
    assertSafeUploadPath(userId, input.nrcImagePath);

    const hasGps =
      typeof input.longitude === 'number' &&
      typeof input.latitude === 'number' &&
      Number.isFinite(input.longitude) &&
      Number.isFinite(input.latitude);
    const location = hasGps
      ? {
          type: 'Point' as const,
          coordinates: [input.longitude!, input.latitude!] as [number, number],
        }
      : undefined;

    const existing = await BusinessProfileModel.findOne({
      userId: new Types.ObjectId(userId),
    }).exec();

    if (existing && ['submitted', 'under_review', 'approved'].includes(existing.verificationStatus)) {
      if (existing.verificationStatus === 'approved') {
        // Allow updating store details without resetting approval
      } else {
        throw new AppError(
          'Business verification is already submitted for review.',
          409,
          'ALREADY_SUBMITTED',
        );
      }
    }

    const profile = await BusinessProfileModel.findOneAndUpdate(
      { userId: new Types.ObjectId(userId) },
      {
        $set: {
          storeName: input.storeName.trim(),
          storeAddress: input.storeAddress.trim(),
          city: input.city?.trim(),
          township: input.township?.trim(),
          phone: input.phone?.trim(),
          storePhotoPath: input.storePhotoPath,
          businessLicensePath: input.businessLicensePath,
          nrcImagePath: input.nrcImagePath,
          ...(location ? { location } : {}),
          ...(existing?.verificationStatus === 'approved'
            ? {}
            : { verificationStatus: 'draft' as BusinessVerificationStatus }),
        },
        ...(location ? {} : { $unset: { location: 1 } }),
        $setOnInsert: {
          userId: new Types.ObjectId(userId),
          verifiedBadgeActive: false,
        },
      },
      { returnDocument: 'after', upsert: true },
    ).exec();

    return mapProfile(profile!);
  }

  async submit(userId: string) {
    await this.subscriptions.ensurePersonalSeller(userId);
    const profile = await BusinessProfileModel.findOne({
      userId: new Types.ObjectId(userId),
    }).exec();
    if (!profile) {
      throw new AppError('Complete business onboarding first.', 400, 'PROFILE_REQUIRED');
    }
    if (!profile.storeName || !profile.storeAddress) {
      throw new AppError('Store name and address are required.', 400, 'INCOMPLETE_PROFILE');
    }
    if (!profile.nrcImagePath) {
      const owner = await UserModel.findById(userId)
        .select('nrcVerification.nrcImagePath')
        .lean()
        .exec();
      if (owner?.nrcVerification?.nrcImagePath) {
        profile.nrcImagePath = owner.nrcVerification.nrcImagePath;
      }
    }
    if (!profile.businessLicensePath || !profile.storePhotoPath) {
      throw new AppError(
        'Business license and store photo are required.',
        400,
        'DOCUMENTS_REQUIRED',
      );
    }
    const hasGps =
      profile.location?.type === 'Point' &&
      Array.isArray(profile.location.coordinates) &&
      profile.location.coordinates.length === 2;
    if (!hasGps) {
      throw new AppError(
        'Store GPS location is required.',
        400,
        'LOCATION_REQUIRED',
      );
    }
    if (['submitted', 'under_review', 'approved'].includes(profile.verificationStatus)) {
      return mapProfile(profile);
    }

    profile.verificationStatus = 'submitted';
    profile.submittedAt = new Date();
    profile.rejectionReason = undefined;
    await profile.save();
    return mapProfile(profile);
  }

  async listPublicStores(input: {
    page: number;
    limit: number;
    category?: string;
    city?: string;
    verifiedOnly?: boolean;
  }) {
    const page = safePage(input.page);
    const limit = safeLimit(input.limit);
    const category = input.category?.trim().toLowerCase();
    const city = input.city?.trim();

    const match: Record<string, unknown> = { verificationStatus: 'approved' };
    if (input.verifiedOnly) {
      match.verifiedBadgeActive = true;
    }
    if (city) {
      const escaped = city.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      match.$or = [
        { city: { $regex: escaped, $options: 'i' } },
        { storeAddress: { $regex: escaped, $options: 'i' } },
      ];
    }

    const listingMatch: Record<string, unknown> = {
      status: { $in: ['active', 'sold'] },
    };
    if (category) {
      listingMatch.category = category;
    }

    const pipeline = [
      { $match: match },
      {
        $project: {
          userId: 1,
          storeName: 1,
          storeAddress: 1,
          city: 1,
          township: 1,
          location: 1,
          storePhotoPath: 1,
          verifiedBadgeActive: 1,
        },
      },
      {
        $lookup: {
          from: ProductModel.collection.name,
          localField: 'userId',
          foreignField: 'sellerId',
          pipeline: [
            { $match: listingMatch },
            {
              $group: {
                _id: null,
                totalViews: { $sum: { $ifNull: ['$viewCount', 0] } },
                totalLikes: { $sum: { $ifNull: ['$favoritesCount', 0] } },
                soldCount: { $sum: { $ifNull: ['$soldQuantity', 0] } },
                activeProductCount: {
                  $sum: { $cond: [{ $eq: ['$status', 'active'] }, 1, 0] },
                },
              },
            },
          ],
          as: 'metrics',
        },
      },
      ...(category ? [{ $match: { 'metrics.0': { $exists: true } } }] : []),
      {
        $lookup: {
          from: UserModel.collection.name,
          localField: 'userId',
          foreignField: '_id',
          pipeline: [{ $project: { fullName: 1, profileImageUrl: 1 } }],
          as: 'owner',
        },
      },
      { $unwind: { path: '$owner', preserveNullAndEmptyArrays: true } },
      {
        $addFields: {
          totalViews: {
            $max: [0, { $ifNull: [{ $arrayElemAt: ['$metrics.totalViews', 0] }, 0] }],
          },
          totalLikes: {
            $max: [0, { $ifNull: [{ $arrayElemAt: ['$metrics.totalLikes', 0] }, 0] }],
          },
          activeProductCount: {
            $ifNull: [{ $arrayElemAt: ['$metrics.activeProductCount', 0] }, 0],
          },
          soldCount: {
            $max: [0, { $ifNull: [{ $arrayElemAt: ['$metrics.soldCount', 0] }, 0] }],
          },
        },
      },
      {
        $addFields: {
          popularity: {
            $add: [{ $ifNull: ['$totalViews', 0] }, { $ifNull: ['$totalLikes', 0] }],
          },
        },
      },
      { $sort: { popularity: -1 as const, storeName: 1 as const, userId: 1 as const } },
      {
        $project: {
          userId: 1,
          storeName: 1,
          storeAddress: 1,
          city: 1,
          township: 1,
          location: 1,
          storePhotoPath: 1,
          verifiedBadgeActive: 1,
          owner: 1,
          totalViews: 1,
          totalLikes: 1,
          activeProductCount: 1,
          soldCount: 1,
          popularity: 1,
        },
      },
      {
        $facet: {
          metadata: [{ $count: 'total' }],
          items: [{ $skip: (page - 1) * limit }, { $limit: limit }],
        },
      },
    ];

    const [result] = await BusinessProfileModel.aggregate<{
      metadata: Array<{ total: number }>;
      items: Array<{
        userId: Types.ObjectId;
        storeName: string;
        storeAddress: string;
        city?: string;
        township?: string;
        location?: { type: string; coordinates: [number, number] };
        storePhotoPath?: string;
        verifiedBadgeActive?: boolean;
        owner?: { fullName?: string; profileImageUrl?: string };
        totalViews?: number;
        totalLikes?: number;
        activeProductCount?: number;
        soldCount?: number;
        popularity?: number;
      }>;
    }>(pipeline)
      .allowDiskUse(true)
      .exec();

    const total = result?.metadata[0]?.total ?? 0;
    const documents = new DocumentsService();
    const mapped = await Promise.all(
      (result?.items ?? []).map(async (row) => {
        const sellerId = row.userId ? String(row.userId) : '';
        if (!isHexObjectId(sellerId)) return null;
        const views = Math.max(0, Math.trunc(row.totalViews ?? 0));
        const likes = Math.max(0, Math.trunc(row.totalLikes ?? 0));
        const coords =
          row.location?.type === 'Point' &&
          Array.isArray(row.location.coordinates) &&
          row.location.coordinates.length === 2
            ? row.location.coordinates
            : undefined;
        const longitude = coords?.[0];
        const latitude = coords?.[1];
        const hasLocation =
          typeof longitude === 'number' &&
          typeof latitude === 'number' &&
          Number.isFinite(longitude) &&
          Number.isFinite(latitude) &&
          Math.abs(latitude) <= 90 &&
          Math.abs(longitude) <= 180 &&
          !(longitude === 0 && latitude === 0);

        return {
          id: sellerId,
          storeName: row.storeName || row.owner?.fullName || 'Store',
          address: [row.storeAddress, row.township, row.city].filter(Boolean).join(', '),
          city: row.city,
          storeImageUrl: await publicStorePhotoUrl(documents, sellerId, row.storePhotoPath),
          profileImageUrl: publicProfileImageUrl(row.owner?.profileImageUrl),
          verified: Boolean(row.verifiedBadgeActive),
          totalViews: views,
          totalLikes: likes,
          popularity: calculatePopularity(views, likes),
          activeProductCount: Math.max(0, Math.trunc(row.activeProductCount ?? 0)),
          soldCount: Math.max(0, Math.trunc(row.soldCount ?? 0)),
          location: hasLocation ? { longitude, latitude } : undefined,
        };
      }),
    );
    const items = mapped.filter((item): item is NonNullable<typeof item> => item != null);

    return {
      items,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 0,
    };
  }

  /**
   * Loads the Open-a-Market store photo for an approved business.
   * Never serves NRC, license, or another user's private files.
   */
  async resolvePublicStorePhoto(
    sellerId: string,
  ): Promise<{ body: Buffer; contentType: string }> {
    if (!isHexObjectId(sellerId)) {
      throw new AppError('The requested item was not found.', 404, 'NOT_FOUND');
    }
    const profile = await BusinessProfileModel.findOne({
      userId: new Types.ObjectId(sellerId),
      verificationStatus: 'approved',
    })
      .select('userId storePhotoPath')
      .lean()
      .exec();

    const storePhotoPath = profile?.storePhotoPath;
    if (!storePhotoPath) {
      throw new AppError('The requested item was not found.', 404, 'NOT_FOUND');
    }

    try {
      const documents = new DocumentsService();
      documents.resolveOwnedPrivateAbsolute(sellerId, storePhotoPath);
      if (!(await documents.isUsablePrivateImage(sellerId, storePhotoPath))) {
        throw new AppError('The requested item was not found.', 404, 'NOT_FOUND');
      }
      const body = await documents.readAuthorizedFile(sellerId, 'seller', storePhotoPath);
      return { body, contentType: documents.mimeForPath(storePhotoPath) };
    } catch (error) {
      if (error instanceof AppError && error.statusCode < 500) {
        throw new AppError('The requested item was not found.', 404, 'NOT_FOUND');
      }
      throw error;
    }
  }

  async listForAdmin(status?: BusinessVerificationStatus, page = 1, limit = 20) {
    const filter: Record<string, unknown> = {};
    if (status) filter.verificationStatus = status;
    const [items, total] = await Promise.all([
      BusinessProfileModel.find(filter)
        .sort({ updatedAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .exec(),
      BusinessProfileModel.countDocuments(filter).exec(),
    ]);
    const userIds = items.map((doc) => doc.userId);
    const users = userIds.length
      ? await UserModel.find({ _id: { $in: userIds } })
          .select('fullName email phone sellerVerification.faceImagePath nrcVerification.nrcImagePath')
          .lean()
          .exec()
      : [];
    const userById = new Map(users.map((u) => [String(u._id), u]));
    return {
      items: items.map((doc) => {
        const owner = userById.get(String(doc.userId));
        const mapped = mapProfile(doc);
        return {
          ...mapped,
          ownerName: owner?.fullName || '—',
          businessMail: owner?.email || '',
          businessPhone: mapped.phone || owner?.phone || '',
          faceImagePath: owner?.sellerVerification?.faceImagePath,
          nrcImagePath: mapped.nrcImagePath || owner?.nrcVerification?.nrcImagePath,
        };
      }),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 0,
    };
  }

  async review(
    adminId: string,
    profileId: string,
    decision: 'approved' | 'rejected',
    note?: string,
  ) {
    if (!Types.ObjectId.isValid(profileId)) {
      throw new AppError('Verification request not found.', 404, 'NOT_FOUND');
    }
    const profile = await BusinessProfileModel.findById(profileId).exec();
    if (!profile) {
      throw new AppError('Verification request not found.', 404, 'NOT_FOUND');
    }
    if (!['submitted', 'under_review'].includes(profile.verificationStatus)) {
      throw new AppError('This request cannot be reviewed.', 409, 'NOT_REVIEWABLE');
    }

    profile.verificationStatus = decision === 'approved' ? 'approved' : 'rejected';
    profile.reviewedAt = new Date();
    profile.reviewedBy = new Types.ObjectId(adminId);
    profile.reviewNote = note;
    if (decision === 'rejected') {
      profile.rejectionReason = note || 'Rejected by admin';
      profile.verifiedBadgeActive = false;
    }
    await profile.save();

    if (decision === 'approved') {
      await UserModel.updateOne(
        { _id: profile.userId },
        { $set: { sellerType: 'business' } },
      ).exec();
      await this.subscriptions.refreshBadge(String(profile.userId));
    }

    return mapProfile(profile);
  }

  async markUnderReview(profileId: string) {
    await BusinessProfileModel.updateOne(
      { _id: profileId, verificationStatus: 'submitted' },
      { $set: { verificationStatus: 'under_review' } },
    ).exec();
  }
}
