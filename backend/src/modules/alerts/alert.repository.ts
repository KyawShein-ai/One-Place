import { createHash } from 'crypto';
import { Types, type ClientSession } from 'mongoose';
import { env } from '../../config/env';
import { logger } from '../../config/logger';
import { BuyerAlertModel, type BuyerAlertDocument } from './alert.model';

export type CreateAlertInput = {
  userId: string;
  name: string;
  query: string;
  category?: string;
  minPrice?: number;
  maxPrice?: number;
  longitude?: number;
  latitude?: number;
  maxDistanceMeters?: number;
  isActive?: boolean;
  notifyEnabled?: boolean;
};

export type UpdateAlertInput = Partial<Omit<CreateAlertInput, 'userId' | 'minPrice' | 'maxPrice'>> & {
  minPrice?: number | null;
  maxPrice?: number | null;
  clearLocation?: boolean;
};

export function normalizeAlertQuery(query: string): string {
  return query.trim().toLowerCase().replace(/\s+/g, ' ');
}

export class AlertRepository {
  async create(input: CreateAlertInput, session?: ClientSession): Promise<BuyerAlertDocument> {
    const location =
      input.longitude !== undefined && input.latitude !== undefined
        ? { type: 'Point' as const, coordinates: [input.longitude, input.latitude] as [number, number] }
        : undefined;

    return new BuyerAlertModel({
      userId: new Types.ObjectId(input.userId),
      name: input.name.trim(),
      query: input.query.trim(),
      queryNormalized: normalizeAlertQuery(input.query),
      category: input.category?.trim().toLowerCase() || undefined,
      minPrice: input.minPrice,
      maxPrice: input.maxPrice,
      location,
      maxDistanceMeters: input.maxDistanceMeters,
      isActive: input.isActive ?? true,
      notifyEnabled: input.notifyEnabled ?? true,
    }).save({ session });
  }

  async findByIdForUser(id: string, userId: string): Promise<BuyerAlertDocument | null> {
    if (!Types.ObjectId.isValid(id) || !Types.ObjectId.isValid(userId)) return null;
    return BuyerAlertModel.findOne({ _id: id, userId }).exec();
  }

  async listByUser(userId: string): Promise<BuyerAlertDocument[]> {
    return BuyerAlertModel.find({ userId })
      .sort({ createdAt: -1 })
      .lean()
      .exec() as unknown as Promise<BuyerAlertDocument[]>;
  }

  async countByUser(userId: string): Promise<number> {
    return BuyerAlertModel.countDocuments({ userId }).exec();
  }

  async update(
    id: string,
    userId: string,
    input: UpdateAlertInput,
    session?: ClientSession,
  ): Promise<BuyerAlertDocument | null> {
    const existing = await BuyerAlertModel.findOne({ _id: id, userId })
      .session(session ?? null)
      .exec();
    if (!existing) return null;

    if (input.name !== undefined) existing.name = input.name.trim();
    if (input.query !== undefined) {
      existing.query = input.query.trim();
      existing.queryNormalized = normalizeAlertQuery(input.query);
    }
    if (input.category !== undefined) {
      existing.category = input.category.trim() ? input.category.trim().toLowerCase() : undefined;
    }
    if (input.minPrice !== undefined) existing.minPrice = input.minPrice ?? undefined;
    if (input.maxPrice !== undefined) existing.maxPrice = input.maxPrice ?? undefined;
    if (input.maxDistanceMeters !== undefined) existing.maxDistanceMeters = input.maxDistanceMeters;
    if (input.isActive !== undefined) existing.isActive = input.isActive;
    if (input.notifyEnabled !== undefined) existing.notifyEnabled = input.notifyEnabled;

    if (input.clearLocation) {
      existing.location = undefined;
    } else if (input.longitude !== undefined && input.latitude !== undefined) {
      existing.location = {
        type: 'Point',
        coordinates: [input.longitude, input.latitude],
      };
    }

    await existing.save({ session });
    return existing;
  }

  async delete(id: string, userId: string): Promise<boolean> {
    const result = await BuyerAlertModel.deleteOne({ _id: id, userId }).exec();
    return result.deletedCount > 0;
  }

  /**
   * MongoDB pre-filter for product matching.
   * Category + price + geo run BEFORE AI. AI never sees the full alert set.
   */
  async findCandidatesForProduct(
    product: {
      _id: Types.ObjectId | string;
      sellerId: Types.ObjectId | string;
      category: string;
      price: number;
      location?: { coordinates: [number, number] } | null;
    },
    limit: number,
    targetAlertId?: string,
  ): Promise<BuyerAlertDocument[]> {
    const sellerId = String(product.sellerId);
    const eligibleFilter: Record<string, unknown> = {
      isActive: true,
      notifyEnabled: true,
      userId: { $ne: new Types.ObjectId(sellerId) },
      ...(targetAlertId && { _id: new Types.ObjectId(targetAlertId) }),
    };
    const categoryClause = {
      $or: [
        { category: { $exists: false } },
        { category: null },
        { category: '' },
        { category: product.category },
      ],
    };
    const minPriceClause = {
      $or: [{ minPrice: { $exists: false } }, { minPrice: null }, { minPrice: { $lte: product.price } }],
    };
    const maxPriceClause = {
      $or: [{ maxPrice: { $exists: false } }, { maxPrice: null }, { maxPrice: { $gte: product.price } }],
    };
    const baseFilter: Record<string, unknown> = {
      ...eligibleFilter,
      $and: [categoryClause, minPriceClause, maxPriceClause],
    };

    const diagnosticCounts = env.WEEK3_FILTER_DIAGNOSTICS
      ? await Promise.all([
          BuyerAlertModel.countDocuments(eligibleFilter).exec(),
          BuyerAlertModel.countDocuments({ ...eligibleFilter, $and: [categoryClause] }).exec(),
          BuyerAlertModel.countDocuments({
            ...eligibleFilter,
            $and: [categoryClause, minPriceClause, maxPriceClause],
          }).exec(),
        ])
      : undefined;

    logger.info('[W3][FILTER]', {
      productId: String(product._id),
      targetAlertId,
      category: product.category,
      price: product.price,
      hasProductLocation: product.location?.coordinates?.length === 2,
      ...(diagnosticCounts && {
        alertsScanned: diagnosticCounts[0],
        categoryCandidates: diagnosticCounts[1],
        priceCandidates: diagnosticCounts[2],
      }),
    });

    // Product without coordinates: only match alerts that do not require geo.
    if (!product.location?.coordinates || product.location.coordinates.length !== 2) {
      const candidates = (await BuyerAlertModel.find({
        ...baseFilter,
        $or: [{ location: { $exists: false } }, { location: null }],
      })
        .select('_id userId query category')
        .limit(limit)
        .lean()
        .exec()) as BuyerAlertDocument[];

      logger.info('[W3][MATCH] candidateAlerts', {
        productId: String(product._id),
        targetAlertId,
        candidateAlerts: candidates.length,
        mode: 'no-product-location',
      });
      return candidates;
    }

    const [longitude, latitude] = product.location.coordinates;

    const geoCandidates = (await BuyerAlertModel.aggregate([
      {
        $geoNear: {
          near: { type: 'Point', coordinates: [longitude, latitude] },
          distanceField: 'distanceMeters',
          maxDistance: 200_000,
          spherical: true,
          query: baseFilter,
        },
      },
      {
        $match: {
          $expr: {
            $lte: ['$distanceMeters', { $ifNull: ['$maxDistanceMeters', 25_000] }],
          },
        },
      },
      { $limit: limit },
      { $project: { _id: 1, userId: 1, query: 1, category: 1 } },
    ]).exec()) as BuyerAlertDocument[];

    logger.info('[W3][FILTER] geoCandidates', {
      productId: String(product._id),
      targetAlertId,
      count: geoCandidates.length,
    });

    // Cap non-geo (global) alerts separately so they cannot dominate AI budget.
    const nonGeoLimit = Math.min(limit, Math.max(5, Math.floor(limit / 5)));
    const nonGeo = (await BuyerAlertModel.find({
      ...baseFilter,
      $or: [{ location: { $exists: false } }, { location: null }],
    })
      .select('_id userId query category')
      .limit(nonGeoLimit)
      .lean()
      .exec()) as BuyerAlertDocument[];

    logger.info('[W3][FILTER] price+category+geo applied', {
      productId: String(product._id),
      targetAlertId,
      geoWithinAlertRadius: geoCandidates.length,
      nonGeoAnywhere: nonGeo.length,
    });

    const nearbyIds = new Set(geoCandidates.map((a) => String(a._id)));
    const merged = [...geoCandidates];
    for (const alert of nonGeo) {
      if (!nearbyIds.has(String(alert._id))) merged.push(alert);
      if (merged.length >= limit) break;
    }

    const result = merged.slice(0, limit);
    logger.info('[W3][MATCH] candidateAlerts', {
      productId: String(product._id),
      targetAlertId,
      candidateAlerts: result.length,
    });
    return result;
  }

  async bumpMatch(alertId: string, session?: ClientSession): Promise<void> {
    await BuyerAlertModel.updateOne(
      { _id: alertId },
      { $inc: { matchCount: 1 }, $set: { lastMatchedAt: new Date() } },
      { session },
    ).exec();
  }
}

export function alertFingerprint(userId: string, query: string, category?: string): string {
  return createHash('sha256')
    .update(`${userId}|${normalizeAlertQuery(query)}|${(category ?? '').toLowerCase()}`)
    .digest('hex');
}
