import { Types } from 'mongoose';
import { AppError } from '../../common/errors/app-error';
import { ProductModel } from '../products/product.model';
import { UserModel } from '../users/user.model';
import type { PaymentProcessInput, PaymentProviderMethod } from '../payments/providers/payment-provider';
import { PlatformPaymentService } from '../payments/platform-payment.service';
import type { PlatformPaymentDocument } from '../payments/platform-payment.model';
import { FlashDropPackageModel } from './flash-drop-package.model';
import { FlashDropModel, type FlashDropDocument } from './flash-drop.model';
import { calculateFlashDropPricing } from './flash-drop-pricing';
import { enqueueWatchProductEval } from '../watches/watch-queue';

const BUSINESS_NAME = 'One Place';

function mapPackage(doc: {
  _id: Types.ObjectId;
  code: string;
  name: string;
  durationHours: number;
  price: number;
  currency: string;
  notificationPriority: number;
  promotionPriority: number;
  description?: string;
  status: string;
}) {
  return {
    id: doc._id.toString(),
    code: doc.code,
    name: doc.name,
    durationHours: doc.durationHours,
    price: doc.price,
    currency: doc.currency,
    notificationPriority: doc.notificationPriority,
    promotionPriority: doc.promotionPriority,
    description: doc.description,
    status: doc.status,
  };
}

function mapFlashDrop(doc: FlashDropDocument) {
  return {
    id: doc._id.toString(),
    sellerId: doc.sellerId.toString(),
    productId: doc.productId.toString(),
    packageId: doc.packageId.toString(),
    packageCode: doc.packageCode,
    packageName: doc.packageName,
    durationHours: doc.durationHours,
    amount: doc.amount,
    currency: doc.currency,
    originalPrice: doc.originalPrice,
    discountPercent: doc.discountPercent,
    discountAmount: doc.discountAmount,
    flashPrice: doc.flashPrice,
    status: doc.status,
    paymentId: doc.paymentId?.toString(),
    transactionId: doc.transactionId,
    paymentMethod: doc.paymentMethod,
    startsAt: doc.startsAt?.toISOString(),
    endsAt: doc.endsAt?.toISOString(),
    promotionPriority: doc.promotionPriority,
    notificationPriority: doc.notificationPriority,
    receipt: doc.receipt,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

export class FlashDropService {
  constructor(private readonly platformPayments = new PlatformPaymentService()) {}

  async listPackages() {
    const packages = await FlashDropPackageModel.find({ status: 'active' })
      .sort({ sortOrder: 1, price: 1 })
      .lean()
      .exec();
    return packages.map((p) => mapPackage(p as never));
  }

  async create(sellerId: string, productId: string, packageId: string, discountPercent: number) {
    if (!Types.ObjectId.isValid(productId) || !Types.ObjectId.isValid(packageId)) {
      throw new AppError('Invalid request.', 400, 'INVALID_REQUEST');
    }
    const product = await ProductModel.findById(productId).exec();
    if (!product || product.status === 'deleted') {
      throw new AppError('Product not found.', 404, 'PRODUCT_NOT_FOUND');
    }
    const ownerId =
      typeof product.sellerId === 'object' && product.sellerId && '_id' in (product.sellerId as object)
        ? String((product.sellerId as { _id: Types.ObjectId })._id)
        : String(product.sellerId);
    if (ownerId !== sellerId) {
      throw new AppError('Product not found.', 404, 'PRODUCT_NOT_FOUND');
    }
    if (product.status !== 'active') {
      throw new AppError('Only active products can use Flash Drop.', 409, 'PRODUCT_NOT_ACTIVE');
    }

    const pricing = calculateFlashDropPricing(product.price, discountPercent);

    const pkg = await FlashDropPackageModel.findOne({ _id: packageId, status: 'active' }).exec();
    if (!pkg) throw new AppError('Package not found.', 404, 'PACKAGE_NOT_FOUND');

    try {
      const created = await FlashDropModel.create({
        sellerId: new Types.ObjectId(sellerId),
        productId: new Types.ObjectId(productId),
        packageId: pkg._id,
        packageCode: pkg.code,
        packageName: pkg.name,
        durationHours: pkg.durationHours,
        amount: pkg.price,
        currency: pkg.currency,
        originalPrice: pricing.originalPrice,
        discountPercent: pricing.discountPercent,
        discountAmount: pricing.discountAmount,
        flashPrice: pricing.flashPrice,
        status: 'pending_payment',
        promotionPriority: pkg.promotionPriority,
        notificationPriority: pkg.notificationPriority,
      });
      return mapFlashDrop(created);
    } catch (error: unknown) {
      const code = (error as { code?: number })?.code;
      if (code === 11000) {
        throw new AppError(
          'This product already has an active or pending Flash Drop.',
          409,
          'FLASH_DROP_EXISTS',
        );
      }
      throw error;
    }
  }

  async initializePayment(
    sellerId: string,
    flashDropId: string,
    method: PaymentProviderMethod,
    idempotencyKey: string,
  ) {
    const flashDrop = await this.requireOwned(sellerId, flashDropId);
    if (flashDrop.status !== 'pending_payment' && flashDrop.status !== 'draft') {
      throw new AppError('This Flash Drop cannot be paid.', 409, 'FLASH_DROP_NOT_PAYABLE');
    }
    flashDrop.status = 'pending_payment';
    await flashDrop.save();

    const payment = await this.platformPayments.initialize({
      userId: sellerId,
      purpose: 'flash_drop',
      purposeId: flashDrop.id,
      amount: flashDrop.amount,
      currency: flashDrop.currency,
      method,
      idempotencyKey,
    });
    flashDrop.paymentId = new Types.ObjectId(payment.id);
    await flashDrop.save();
    return { payment, flashDrop: mapFlashDrop(flashDrop) };
  }

  async processPayment(sellerId: string, paymentId: string, input: PaymentProcessInput) {
    return this.platformPayments.process(sellerId, paymentId, input, async (payment) => {
      await this.activateFromPayment(payment);
    });
  }

  private async activateFromPayment(payment: PlatformPaymentDocument): Promise<void> {
    const now = new Date();
    const flashDrop = await FlashDropModel.findById(payment.purposeId).exec();
    if (!flashDrop) {
      throw new AppError('Flash Drop not found.', 404, 'FLASH_DROP_NOT_FOUND');
    }
    if (flashDrop.status === 'active' && flashDrop.paymentId?.equals(payment._id)) {
      return;
    }

    const product = await ProductModel.findById(flashDrop.productId).select('price status').exec();
    if (!product || product.status === 'deleted' || product.status !== 'active') {
      throw new AppError('Product is no longer available for Flash Drop.', 409, 'PRODUCT_NOT_ACTIVE');
    }
    const pricing =
      typeof flashDrop.discountPercent === 'number' && flashDrop.discountPercent > 0
        ? calculateFlashDropPricing(product.price, flashDrop.discountPercent)
        : {
            originalPrice: Math.round(product.price),
            discountPercent: 0,
            discountAmount: 0,
            flashPrice: Math.round(product.price),
          };

    const endsAt = new Date(now.getTime() + flashDrop.durationHours * 60 * 60 * 1000);
    const updated = await FlashDropModel.findOneAndUpdate(
      {
        _id: flashDrop._id,
        status: { $in: ['pending_payment', 'draft'] },
      },
      {
        $set: {
          status: 'active',
          paymentId: payment._id,
          transactionId: payment.transactionId,
          paymentMethod: payment.method,
          startsAt: now,
          endsAt,
          originalPrice: pricing.originalPrice,
          discountPercent: pricing.discountPercent,
          discountAmount: pricing.discountAmount,
          flashPrice: pricing.flashPrice,
          receipt: {
            issuedAt: now,
            businessName: BUSINESS_NAME,
            lines: [
              {
                title: `Flash Drop — ${flashDrop.packageName}`,
                quantity: 1,
                unitPrice: flashDrop.amount,
                lineTotal: flashDrop.amount,
              },
            ],
            subtotal: flashDrop.amount,
            total: flashDrop.amount,
            paymentMethod: payment.method,
            paymentStatus: 'succeeded',
          },
        },
      },
      { returnDocument: 'after' },
    ).exec();

    if (!updated) {
      const latest = await FlashDropModel.findById(flashDrop._id).exec();
      if (latest?.status === 'active') return;
      throw new AppError('Unable to activate Flash Drop.', 409, 'FLASH_DROP_ACTIVATION_FAILED');
    }
    enqueueWatchProductEval(String(updated.productId));
  }

  async listMine(sellerId: string, page = 1, limit = 20) {
    const filter = { sellerId: new Types.ObjectId(sellerId) };
    const [items, total] = await Promise.all([
      FlashDropModel.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .exec(),
      FlashDropModel.countDocuments(filter).exec(),
    ]);
    return {
      items: items.map(mapFlashDrop),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 0,
    };
  }

  async getMine(sellerId: string, flashDropId: string) {
    return mapFlashDrop(await this.requireOwned(sellerId, flashDropId));
  }

  async getReceipt(sellerId: string, flashDropId: string) {
    const flashDrop = await this.requireOwned(sellerId, flashDropId);
    if (!flashDrop.receipt || flashDrop.status === 'pending_payment' || flashDrop.status === 'draft') {
      throw new AppError('Receipt is not available yet.', 409, 'RECEIPT_UNAVAILABLE');
    }
    const [seller, product] = await Promise.all([
      UserModel.findById(sellerId).select('fullName').lean().exec(),
      ProductModel.findById(flashDrop.productId).select('title').lean().exec(),
    ]);
    return {
      ...flashDrop.receipt,
      issuedAt:
        flashDrop.receipt.issuedAt instanceof Date
          ? flashDrop.receipt.issuedAt.toISOString()
          : flashDrop.receipt.issuedAt,
      businessName: flashDrop.receipt.businessName ?? BUSINESS_NAME,
      transactionId: flashDrop.transactionId,
      orderNumber: flashDrop.transactionId,
      packageName: flashDrop.packageName,
      productId: flashDrop.productId.toString(),
      startsAt: flashDrop.startsAt?.toISOString(),
      endsAt: flashDrop.endsAt?.toISOString(),
      status: flashDrop.status,
      paymentStatus: 'succeeded',
      buyerName: seller?.fullName,
      sellerName: BUSINESS_NAME,
      currency: flashDrop.currency,
      lines: flashDrop.receipt.lines?.length
        ? flashDrop.receipt.lines
        : [
            {
              title: product?.title
                ? `Flash Drop — ${product.title}`
                : `Flash Drop — ${flashDrop.packageName}`,
              quantity: 1,
              unitPrice: flashDrop.amount,
              lineTotal: flashDrop.amount,
            },
          ],
    };
  }

  async cancel(sellerId: string, flashDropId: string) {
    const flashDrop = await this.requireOwned(sellerId, flashDropId);
    if (flashDrop.status === 'cancelled') return mapFlashDrop(flashDrop);
    if (flashDrop.status === 'expired') {
      throw new AppError('Expired Flash Drops cannot be cancelled.', 409, 'ALREADY_EXPIRED');
    }
    if (flashDrop.status === 'active') {
      flashDrop.status = 'cancelled';
      await flashDrop.save();
      enqueueWatchProductEval(String(flashDrop.productId));
      return mapFlashDrop(flashDrop);
    }
    if (flashDrop.status === 'pending_payment' || flashDrop.status === 'draft') {
      flashDrop.status = 'cancelled';
      await flashDrop.save();
      return mapFlashDrop(flashDrop);
    }
    throw new AppError('This Flash Drop cannot be cancelled.', 409, 'NOT_CANCELLABLE');
  }

  async expireDue(): Promise<number> {
    const now = new Date();
    const due = await FlashDropModel.find({ status: 'active', endsAt: { $lte: now } })
      .select('productId')
      .lean()
      .exec();
    const result = await FlashDropModel.updateMany(
      { status: 'active', endsAt: { $lte: now } },
      { $set: { status: 'expired' } },
    ).exec();
    const productIds = [...new Set(due.map((row) => String(row.productId)))];
    for (const productId of productIds) {
      enqueueWatchProductEval(productId);
    }
    return result.modifiedCount;
  }

  async listActiveForFeed(limit = 20) {
    const now = new Date();
    const items = await FlashDropModel.find({
      status: 'active',
      startsAt: { $lte: now },
      endsAt: { $gt: now },
    })
      .sort({ promotionPriority: -1, startsAt: -1 })
      .limit(limit)
      .lean()
      .exec();
    const productIds = items.map((row) => row.productId);
    const sellerIds = items.map((row) => row.sellerId);
    const [products, sellers] = await Promise.all([
      productIds.length
        ? ProductModel.find({ _id: { $in: productIds } })
            .select('title price images sellerId')
            .lean()
            .exec()
        : [],
      sellerIds.length
        ? UserModel.find({ _id: { $in: sellerIds } })
            .select('fullName sellerType sellerVerification.status')
            .lean()
            .exec()
        : [],
    ]);
    const productById = new Map(products.map((p) => [String(p._id), p]));
    const sellerById = new Map(sellers.map((s) => [String(s._id), s]));
    return items.map((row) => {
      const mapped = mapFlashDrop(row as never);
      const product = productById.get(String(row.productId));
      const seller = sellerById.get(String(row.sellerId));
      return {
        ...mapped,
        productTitle: product?.title,
        productPrice: product?.price,
        originalPrice: row.originalPrice ?? product?.price,
        discountPercent: row.discountPercent,
        discountAmount: row.discountAmount,
        flashPrice: row.flashPrice,
        productImage: Array.isArray(product?.images) ? product.images[0] : undefined,
        sellerName: seller?.fullName,
        sellerType: seller?.sellerType,
      };
    });
  }

  private async requireOwned(sellerId: string, flashDropId: string) {
    if (!Types.ObjectId.isValid(flashDropId)) {
      throw new AppError('Flash Drop not found.', 404, 'FLASH_DROP_NOT_FOUND');
    }
    const flashDrop = await FlashDropModel.findById(flashDropId).exec();
    if (!flashDrop || String(flashDrop.sellerId) !== sellerId) {
      throw new AppError('Flash Drop not found.', 404, 'FLASH_DROP_NOT_FOUND');
    }
    return flashDrop;
  }
}
