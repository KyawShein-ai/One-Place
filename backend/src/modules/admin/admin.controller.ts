import type { Request, Response } from 'express';
import { Types } from 'mongoose';
import { AppError } from '../../common/errors/app-error';
import { activityCutoff, resolveActivityStatus, sellerTypeLabel } from '../../common/utils/activity-status';
import { normalizeAvatarUrl } from '../../common/utils/default-avatar';
import { UserModel } from '../users/user.model';
import { ProductModel } from '../products/product.model';
import { PlatformPaymentModel } from '../payments/platform-payment.model';
import { PaymentModel } from '../payments/payment.model';
import { SubscriptionModel } from '../subscriptions/subscription.model';
import { FlashDropModel } from '../flash-drops/flash-drop.model';
import { ReportModel } from '../reports/report.model';
import { RevenueService } from '../revenue/revenue.service';
import { BusinessProfileModel } from '../business/business-profile.model';
import { ReviewService } from '../reviews/review.service';
import { escapeRegex } from './admin.schemas';

function unauthorized(res: Response): void {
  res.status(401).json({
    success: false,
    error: { code: 'UNAUTHORIZED', message: 'Unauthorized request.' },
  });
}

function asId(value: unknown): string {
  if (!value) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'object' && value && '_id' in value) {
    return String((value as { _id: Types.ObjectId })._id);
  }
  return String(value);
}

function geoOf(doc?: { location?: { type?: string; coordinates?: number[] } }) {
  const coords = doc?.location?.coordinates;
  if (!Array.isArray(coords) || coords.length !== 2) return undefined;
  const longitude = Number(coords[0]);
  const latitude = Number(coords[1]);
  if (!Number.isFinite(longitude) || !Number.isFinite(latitude)) return undefined;
  if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return undefined;
  return { longitude, latitude };
}

function pageParams(req: Request) {
  const q = req.query as Record<string, string | undefined>;
  const page = q.page ? Number(q.page) : 1;
  const limit = Math.min(q.limit ? Number(q.limit) : 20, 50);
  return { q, page, limit };
}

export class AdminController {
  private readonly revenueService = new RevenueService();
  private readonly reviewService = new ReviewService();

  users = async (req: Request, res: Response): Promise<void> => {
    const { q, page, limit } = pageParams(req);
    const cutoff = activityCutoff();
    const base: Record<string, unknown> = { status: { $ne: 'DELETED' } };
    if (q.search) {
      const safeSearch = escapeRegex(q.search);
      base.$and = [
        {
          $or: [
            { fullName: { $regex: safeSearch, $options: 'i' } },
            { email: { $regex: safeSearch, $options: 'i' } },
          ],
        },
      ];
    }
    const activeClause = {
      $or: [
        { lastActiveAt: { $gte: cutoff } },
        {
          $and: [
            { $or: [{ lastActiveAt: null }, { lastActiveAt: { $exists: false } }] },
            { lastLoginAt: { $gte: cutoff } },
          ],
        },
        {
          $and: [
            { $or: [{ lastActiveAt: null }, { lastActiveAt: { $exists: false } }] },
            { $or: [{ lastLoginAt: null }, { lastLoginAt: { $exists: false } }] },
            { createdAt: { $gte: cutoff } },
          ],
        },
      ],
    };
    const filter: Record<string, unknown> = { ...base };
    if (q.activityStatus === 'active') {
      filter.$and = [...((base.$and as unknown[]) ?? []), activeClause];
    } else if (q.activityStatus === 'unactive') {
      filter.$and = [...((base.$and as unknown[]) ?? []), { $nor: [activeClause] }];
    }
    const [rows, total, totalAll, activeUsers] = await Promise.all([
      UserModel.find(filter)
        .select('fullName email lastActiveAt lastLoginAt createdAt')
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean()
        .exec(),
      UserModel.countDocuments(filter).exec(),
      UserModel.countDocuments({ status: { $ne: 'DELETED' } }).exec(),
      UserModel.countDocuments({ status: { $ne: 'DELETED' }, ...activeClause }).exec(),
    ]);
    res.status(200).json({
      success: true,
      data: {
        items: rows.map((u) => ({
          id: String(u._id),
          fullName: u.fullName,
          email: u.email,
          activityStatus: resolveActivityStatus(u),
        })),
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit) || 0,
        counts: {
          totalUsers: totalAll,
          activeUsers,
          unactiveUsers: Math.max(0, totalAll - activeUsers),
        },
      },
    });
  };

  userDetail = async (req: Request, res: Response): Promise<void> => {
    const id = String(req.params.id);
    if (!Types.ObjectId.isValid(id)) {
      throw new AppError('User not found.', 404, 'USER_NOT_FOUND');
    }
    const user = await UserModel.findById(id).select('-passwordHash -nrcVerification.rawText').lean().exec();
    if (!user) throw new AppError('User not found.', 404, 'USER_NOT_FOUND');
    res.status(200).json({
      success: true,
      data: {
        id: String(user._id),
        fullName: user.fullName,
        email: user.email,
        phone: user.phone,
        role: user.role,
        sellerType: user.sellerType,
        typeLabel: sellerTypeLabel(user.role, user.sellerType, user.sellerVerification?.status),
        status: user.status ?? 'ACTIVE',
        activityStatus: resolveActivityStatus(user),
        verifiedEmail: user.verifiedEmail,
        sellerStatus: user.sellerVerification?.status,
        nrcStatus: user.nrcVerification?.status,
        profileImageUrl: normalizeAvatarUrl(user.profileImageUrl),
        createdAt: user.createdAt,
        updatedAt: user.updatedAt,
        lastLoginAt: user.lastLoginAt,
        lastActiveAt: user.lastActiveAt,
      },
    });
  };

  updateUserStatus = async (req: Request, res: Response): Promise<void> => {
    const adminId = req.user?.sub;
    if (!adminId) return unauthorized(res);
    const id = String(req.params.id);
    const status = (req.body as { status: string }).status;
    if (!Types.ObjectId.isValid(id)) {
      throw new AppError('User not found.', 404, 'USER_NOT_FOUND');
    }
    const user = await UserModel.findByIdAndUpdate(
      id,
      { $set: { status } },
      { returnDocument: 'after' },
    )
      .select('-passwordHash')
      .lean()
      .exec();
    if (!user) throw new AppError('User not found.', 404, 'USER_NOT_FOUND');
    res.status(200).json({ success: true, data: { id: String(user._id), status: user.status } });
  };

  sellers = async (req: Request, res: Response): Promise<void> => {
    const { q, page, limit } = pageParams(req);
    const view = q.view === 'request' ? 'request' : 'approved';
    const filter: Record<string, unknown> =
      view === 'request'
        ? { 'sellerVerification.status': 'pending' }
        : { 'sellerVerification.status': 'verified' };
    if (q.sellerType) filter.sellerType = q.sellerType;

    const [items, total] = await Promise.all([
      UserModel.find(filter)
        .select('-passwordHash -nrcVerification.rawText')
        .sort({ updatedAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean()
        .exec(),
      UserModel.countDocuments(filter).exec(),
    ]);
    const ids = items.map((u) => u._id);
    const profiles = ids.length
      ? await BusinessProfileModel.find({ userId: { $in: ids } })
          .select('userId phone storeAddress location storePhotoPath nrcImagePath')
          .lean()
          .exec()
      : [];
    const profileByUser = new Map(profiles.map((p) => [String(p.userId), p]));

    res.status(200).json({
      success: true,
      data: {
        view,
        items: items.map((u) => {
          const profile = profileByUser.get(String(u._id));
          const gps = geoOf(u.sellerVerification) ?? geoOf(profile);
          return {
            id: String(u._id),
            ownerName: u.fullName,
            businessPhone: profile?.phone || u.phone || '',
            businessMail: u.email,
            nrcImagePath: u.nrcVerification?.nrcImagePath || profile?.nrcImagePath,
            faceImagePath: u.sellerVerification?.faceImagePath,
            location: gps,
            address: profile?.storeAddress || '',
            typeLabel: sellerTypeLabel(u.role, u.sellerType, u.sellerVerification?.status),
            sellerType: u.sellerType ?? 'personal',
            verification: u.sellerVerification?.status === 'verified' ? 'Verified' : 'Unverified',
            sellerStatus: u.sellerVerification?.status,
          };
        }),
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit) || 0,
      },
    });
  };

  products = async (req: Request, res: Response): Promise<void> => {
    const { q, page, limit } = pageParams(req);
    const view = q.view === 'business' ? 'business' : 'personal';
    const sellers = await UserModel.find({
      'sellerVerification.status': 'verified',
      sellerType: view === 'business' ? 'business' : { $ne: 'business' },
    })
      .select('_id sellerVerification.faceImagePath sellerType fullName')
      .lean()
      .exec();
    const sellerIds = sellers.map((s) => s._id);
    const sellerById = new Map(sellers.map((s) => [String(s._id), s]));
    const filter: Record<string, unknown> = { sellerId: { $in: sellerIds } };
    if (q.status) filter.status = q.status;
    if (q.search) filter.title = { $regex: escapeRegex(q.search), $options: 'i' };

    const [items, total, profiles] = await Promise.all([
      ProductModel.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean()
        .exec(),
      ProductModel.countDocuments(filter).exec(),
      view === 'business' && sellerIds.length
        ? BusinessProfileModel.find({ userId: { $in: sellerIds } })
            .select('userId storePhotoPath')
            .lean()
            .exec()
        : Promise.resolve([]),
    ]);
    const storeByUser = new Map(profiles.map((p) => [String(p.userId), p.storePhotoPath]));

    res.status(200).json({
      success: true,
      data: {
        view,
        items: items.map((p) => {
          const seller = sellerById.get(asId(p.sellerId));
          return {
            id: String(p._id),
            title: p.title,
            price: p.price,
            status: p.status,
            optionGroups: Array.isArray(p.optionGroups) ? p.optionGroups : [],
            variants: Array.isArray(p.variants) ? p.variants : [],
            quantity: typeof p.quantity === 'number' ? p.quantity : 0,
            soldQuantity: typeof p.soldQuantity === 'number' ? p.soldQuantity : 0,
            sellerId: asId(p.sellerId),
            sellerFacePath: seller?.sellerVerification?.faceImagePath,
            storeImagePath: storeByUser.get(asId(p.sellerId)),
            createdAt: p.createdAt,
          };
        }),
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit) || 0,
      },
    });
  };

  payments = async (req: Request, res: Response): Promise<void> => {
    const { q, page, limit } = pageParams(req);
    const filter: Record<string, unknown> = {};
    if (q.status) filter.status = q.status;
    const [platform, orders, platformTotal] = await Promise.all([
      PlatformPaymentModel.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean()
        .exec(),
      PaymentModel.find(filter)
        .sort({ createdAt: -1 })
        .limit(limit)
        .lean()
        .exec(),
      PlatformPaymentModel.countDocuments(filter).exec(),
    ]);
    const ownerIds = [
      ...platform.map((p) => p.userId),
      ...orders.map((p) => p.buyerId),
    ].filter(Boolean);
    const owners = ownerIds.length
      ? await UserModel.find({ _id: { $in: ownerIds } })
          .select('fullName')
          .lean()
          .exec()
      : [];
    const nameById = new Map(owners.map((u) => [String(u._id), u.fullName]));

    const items = [
      ...platform.map((p) => ({
        id: String(p._id),
        ownerName: nameById.get(String(p.userId)) || '—',
        purpose: p.purpose,
        category: p.purpose === 'subscription' ? 'Subscription' : 'Flash Drop',
        method: p.method,
        amount: p.amount,
        currency: p.currency,
        status: p.status,
        transactionId: p.transactionId,
        createdAt: p.createdAt,
        cardLast4: p.cardLast4,
        cardBrand: p.cardBrand,
      })),
      ...orders.map((p) => ({
        id: String(p._id),
        ownerName: nameById.get(String(p.buyerId)) || '—',
        purpose: 'order',
        category: 'Order',
        method: p.method,
        amount: p.amount,
        currency: p.currency,
        status: p.status,
        transactionId: p.transactionId,
        createdAt: p.createdAt,
        cardLast4: p.cardLast4,
        cardBrand: p.cardBrand,
      })),
    ].sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt));

    res.status(200).json({
      success: true,
      data: { items, total: platformTotal, page, limit },
    });
  };

  subscriptions = async (req: Request, res: Response): Promise<void> => {
    const { q, page, limit } = pageParams(req);
    const filter: Record<string, unknown> = {};
    if (q.status) filter.status = q.status;
    const [items, total] = await Promise.all([
      SubscriptionModel.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean()
        .exec(),
      SubscriptionModel.countDocuments(filter).exec(),
    ]);
    const userIds = items.map((s) => s.userId);
    const [users, profiles] = await Promise.all([
      userIds.length
        ? UserModel.find({ _id: { $in: userIds } }).select('fullName').lean().exec()
        : [],
      userIds.length
        ? BusinessProfileModel.find({ userId: { $in: userIds } })
            .select('userId storePhotoPath')
            .lean()
            .exec()
        : [],
    ]);
    const nameById = new Map(users.map((u) => [String(u._id), u.fullName]));
    const storeById = new Map(profiles.map((p) => [String(p.userId), p.storePhotoPath]));

    res.status(200).json({
      success: true,
      data: {
        items: items.map((s) => ({
          id: String(s._id),
          ownerName: nameById.get(String(s.userId)) || '—',
          planName: s.planName,
          billingCycle: s.billingCycle,
          amount: s.amount,
          status: s.status,
          storeImagePath: storeById.get(String(s.userId)),
          startsAt: s.startsAt,
          endsAt: s.endsAt,
          transactionId: s.transactionId,
        })),
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit) || 0,
      },
    });
  };

  flashDrops = async (req: Request, res: Response): Promise<void> => {
    const { q, page, limit } = pageParams(req);
    const filter: Record<string, unknown> = {};
    if (q.status) filter.status = q.status;
    const [items, total] = await Promise.all([
      FlashDropModel.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean()
        .exec(),
      FlashDropModel.countDocuments(filter).exec(),
    ]);
    const sellerIds = items.map((f) => f.sellerId);
    const users = sellerIds.length
      ? await UserModel.find({ _id: { $in: sellerIds } }).select('fullName').lean().exec()
      : [];
    const nameById = new Map(users.map((u) => [String(u._id), u.fullName]));

    res.status(200).json({
      success: true,
      data: {
        items: items.map((f) => ({
          id: String(f._id),
          ownerName: nameById.get(String(f.sellerId)) || '—',
          packageName: f.packageName,
          amount: f.amount,
          status: f.status,
          startsAt: f.startsAt,
          endsAt: f.endsAt,
          transactionId: f.transactionId,
        })),
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit) || 0,
      },
    });
  };

  reports = async (req: Request, res: Response): Promise<void> => {
    const { q, page, limit } = pageParams(req);
    const filter: Record<string, unknown> = {};
    if (q.status) filter.status = q.status;
    const [items, total] = await Promise.all([
      ReportModel.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean()
        .exec(),
      ReportModel.countDocuments(filter).exec(),
    ]);
    res.status(200).json({
      success: true,
      data: {
        items: items.map((r) => ({
          id: String(r._id),
          reporterId: String(r.reporterId),
          targetType: r.targetType,
          targetId: String(r.targetId),
          reason: r.reason,
          status: r.status,
          createdAt: r.createdAt,
        })),
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit) || 0,
      },
    });
  };

  resolveReport = async (req: Request, res: Response): Promise<void> => {
    const adminId = req.user?.sub;
    if (!adminId) return unauthorized(res);
    const id = String(req.params.id);
    const body = req.body as { status: 'resolved' | 'dismissed'; note?: string };
    if (!Types.ObjectId.isValid(id)) {
      throw new AppError('Report not found.', 404, 'REPORT_NOT_FOUND');
    }
    const report = await ReportModel.findByIdAndUpdate(
      id,
      {
        $set: {
          status: body.status,
          resolutionNote: body.note,
          resolvedBy: new Types.ObjectId(adminId),
          resolvedAt: new Date(),
        },
      },
      { returnDocument: 'after' },
    ).exec();
    if (!report) throw new AppError('Report not found.', 404, 'REPORT_NOT_FOUND');
    res.status(200).json({ success: true, data: { id: report.id, status: report.status } });
  };

  getRevenue = async (_req: Request, res: Response): Promise<void> => {
    const data = await this.revenueService.getAnalytics();
    res.status(200).json({ success: true, data });
  };

  revenueTransactions = async (req: Request, res: Response): Promise<void> => {
    const q = req.query as Record<string, string | undefined>;
    const data = await this.revenueService.listTransactions(
      q.page ? Number(q.page) : 1,
      q.limit ? Number(q.limit) : 20,
      q.source as 'subscription' | 'flash_drop' | undefined,
    );
    res.status(200).json({ success: true, data });
  };

  reviews = async (req: Request, res: Response): Promise<void> => {
    const { page, limit } = pageParams(req);
    const data = await this.reviewService.listForAdmin(page, limit);
    res.status(200).json({ success: true, data });
  };
}
