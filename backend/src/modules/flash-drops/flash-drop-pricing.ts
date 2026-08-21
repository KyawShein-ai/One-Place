import { Types } from 'mongoose';
import { AppError } from '../../common/errors/app-error';
import { FlashDropModel } from './flash-drop.model';

export interface FlashDropPricing {
  originalPrice: number;
  discountPercent: number;
  discountAmount: number;
  flashPrice: number;
}

export interface ActiveFlashDropOverlay {
  id: string;
  discountPercent: number;
  discountAmount: number;
  flashPrice: number;
  originalPrice: number;
  startsAt: string;
  endsAt: string;
}

export function calculateFlashDropPricing(
  originalPrice: number,
  discountPercent: number,
): FlashDropPricing {
  if (!Number.isFinite(originalPrice) || originalPrice < 0) {
    throw new AppError('Invalid product price.', 400, 'INVALID_PRODUCT_PRICE');
  }
  const percent = Number(discountPercent);
  if (!Number.isInteger(percent) || percent <= 0 || percent >= 100) {
    throw new AppError('Discount must be an integer between 1% and 99%.', 400, 'INVALID_DISCOUNT');
  }
  const original = Math.round(originalPrice);
  const discountAmount = Math.round((original * percent) / 100);
  const flashPrice = original - discountAmount;
  if (flashPrice < 0) {
    throw new AppError('Discounted price cannot be negative.', 400, 'INVALID_FLASH_PRICE');
  }
  return {
    originalPrice: original,
    discountPercent: percent,
    discountAmount,
    flashPrice,
  };
}

export function isFlashDropLive(
  row: { status?: string; startsAt?: Date; endsAt?: Date },
  now = new Date(),
): boolean {
  return (
    row.status === 'active' &&
    row.startsAt instanceof Date &&
    row.endsAt instanceof Date &&
    row.startsAt <= now &&
    row.endsAt > now
  );
}

export async function findActiveFlashDropMap(
  productIds: string[],
): Promise<Map<string, ActiveFlashDropOverlay>> {
  const ids = productIds.filter((id) => Types.ObjectId.isValid(id)).map((id) => new Types.ObjectId(id));
  const map = new Map<string, ActiveFlashDropOverlay>();
  if (!ids.length) return map;

  const now = new Date();
  const rows = await FlashDropModel.find({
    productId: { $in: ids },
    status: 'active',
    startsAt: { $lte: now },
    endsAt: { $gt: now },
  })
    .select('productId discountPercent discountAmount flashPrice originalPrice startsAt endsAt')
    .lean()
    .exec();

  for (const row of rows) {
    const productId = String(row.productId);
    if (!row.startsAt || !row.endsAt) continue;
    const originalPrice = Math.round(Number(row.originalPrice ?? 0));
    const discountPercent = Math.round(Number(row.discountPercent ?? 0));
    const discountAmount = Math.round(Number(row.discountAmount ?? 0));
    const flashPrice = Math.round(Number(row.flashPrice ?? originalPrice));
    map.set(productId, {
      id: String(row._id),
      discountPercent,
      discountAmount,
      flashPrice,
      originalPrice,
      startsAt: row.startsAt.toISOString(),
      endsAt: row.endsAt.toISOString(),
    });
  }
  return map;
}

export async function resolveSaleUnitPrice(
  productId: string,
  catalogPrice: number,
): Promise<number> {
  const overlay = (await findActiveFlashDropMap([productId])).get(productId);
  if (!overlay) return catalogPrice;
  return overlay.flashPrice;
}
