import { Types } from 'mongoose';
import { AppError } from '../../common/errors/app-error';
import { ProductModel, type ProductDocument, type ProductStatus } from './product.model';
import { buildVariantKey, type ProductOptionGroup, type SelectedOption } from './product-options';
import {
  activeConfiguredVariants,
  remainingVariantQuantity,
  usesVariantInventory,
  type ProductVariant,
} from './product-variants';

const remainingExpr = {
  $ifNull: ['$quantity', { $cond: [{ $eq: ['$status', 'sold'] }, 0, 1] }],
};

const soldExpr = {
  $ifNull: ['$soldQuantity', { $cond: [{ $eq: ['$status', 'sold'] }, 1, 0] }],
};

export interface InventoryFields {
  quantity?: number;
  soldQuantity?: number;
  status?: string;
  optionGroups?: ProductOptionGroup[] | null;
  variants?: ProductVariant[] | null;
}

export function remainingQuantity(product: InventoryFields | null | undefined): number {
  if (!product) return 0;
  if (usesVariantInventory(product)) {
    return activeConfiguredVariants(product).reduce(
      (sum, variant) => sum + Math.max(0, Math.trunc(variant.quantity ?? 0)),
      0,
    );
  }
  if (typeof product.quantity === 'number' && Number.isFinite(product.quantity)) {
    return Math.max(0, Math.trunc(product.quantity));
  }
  return product.status === 'sold' ? 0 : 1;
}

export function soldQuantityOf(product: InventoryFields | null | undefined): number {
  if (!product) return 0;
  if (typeof product.soldQuantity === 'number' && Number.isFinite(product.soldQuantity)) {
    return Math.max(0, Math.trunc(product.soldQuantity));
  }
  return product.status === 'sold' ? 1 : 0;
}

export function isSoldOut(product: InventoryFields | null | undefined): boolean {
  return remainingQuantity(product) <= 0;
}

export function isPurchasable(product: InventoryFields | null | undefined): boolean {
  if (!product) return false;
  if (product.status === 'deleted' || product.status === 'paused') return false;
  if (usesVariantInventory(product) && activeConfiguredVariants(product).length === 0) {
    return false;
  }
  return remainingQuantity(product) > 0;
}

export function listingStatusForQuantity(
  quantity: number,
  currentStatus?: ProductStatus,
  requestedStatus?: ProductStatus,
): ProductStatus {
  if (currentStatus === 'deleted') return 'deleted';
  if (requestedStatus === 'paused') return 'paused';
  if (currentStatus === 'paused' && requestedStatus !== 'active') return 'paused';
  return quantity > 0 ? 'active' : 'sold';
}

export function assertLineStock(
  product: InventoryFields,
  requested: number,
  variantKey = '',
): void {
  if (!Number.isInteger(requested) || requested < 1) {
    throw new AppError('Invalid quantity.', 400, 'INVALID_QUANTITY');
  }
  if (usesVariantInventory(product)) {
    if (!variantKey) {
      throw new AppError('Select a value for every product option.', 400, 'OPTIONS_REQUIRED');
    }
    if (activeConfiguredVariants(product).length === 0) {
      throw new AppError(
        'This listing needs variant stock before it can be purchased.',
        409,
        'VARIANT_REQUIRED',
      );
    }
    const variant = activeConfiguredVariants(product).find((item) => item.variantKey === variantKey);
    if (!variant) {
      const retired = (product.variants ?? []).find((item) => item.variantKey === variantKey);
      if (retired?.retired) {
        throw new AppError('This option is no longer available.', 409, 'VARIANT_RETIRED');
      }
      throw new AppError('Selected option is not available.', 404, 'VARIANT_NOT_FOUND');
    }
    if (variant.quantity <= 0) {
      throw new AppError('This option is sold out.', 409, 'VARIANT_SOLD_OUT');
    }
    if (variant.quantity < requested) {
      throw new AppError('Not enough stock for this option.', 409, 'INSUFFICIENT_VARIANT_STOCK');
    }
    return;
  }
  if (remainingQuantity(product) < requested) {
    throw new AppError('Not enough stock for this product.', 409, 'INSUFFICIENT_STOCK');
  }
}

export function remainingForLine(product: InventoryFields, variantKey = ''): number {
  if (usesVariantInventory(product)) {
    return remainingVariantQuantity(product, variantKey);
  }
  return remainingQuantity(product);
}

export function inventoryKeyForLine(item: {
  variantKey?: string | null;
  selectedOptions?: SelectedOption[] | null;
}): string {
  const key = (item.variantKey ?? '').trim();
  if (key) return key;
  return buildVariantKey(item.selectedOptions ?? []);
}

function variantQuantityExpr(variantKey: string, requested: number, incrementSold: boolean) {
  return {
    $map: {
      input: { $ifNull: ['$variants', []] },
      as: 'variant',
      in: {
        $cond: [
          { $eq: ['$$variant.variantKey', variantKey] },
          {
            $mergeObjects: [
              '$$variant',
              {
                quantity: incrementSold
                  ? {
                      $max: [0, { $subtract: [{ $ifNull: ['$$variant.quantity', 0] }, requested] }],
                    }
                  : { $add: [{ $ifNull: ['$$variant.quantity', 0] }, requested] },
                soldQuantity: incrementSold
                  ? { $add: [{ $ifNull: ['$$variant.soldQuantity', 0] }, requested] }
                  : { $max: [0, { $subtract: [{ $ifNull: ['$$variant.soldQuantity', 0] }, requested] }] },
              },
            ],
          },
          '$$variant',
        ],
      },
    },
  };
}

const activeRemainingSum = {
  $sum: {
    $map: {
      input: {
        $filter: {
          input: { $ifNull: ['$variants', []] },
          as: 'variant',
          cond: { $ne: ['$$variant.retired', true] },
        },
      },
      as: 'variant',
      in: { $ifNull: ['$$variant.quantity', 0] },
    },
  },
};

function variantStatusExpr() {
  return {
    $cond: [
      { $eq: ['$status', 'paused'] },
      'paused',
      { $cond: [{ $gt: [activeRemainingSum, 0] }, 'active', 'sold'] },
    ],
  };
}

export async function claimProductInventory(
  productId: Types.ObjectId,
  requested: number,
  variantKey = '',
): Promise<ProductDocument | null> {
  if (!Number.isInteger(requested) || requested < 1) {
    throw new AppError('Invalid quantity.', 400, 'INVALID_QUANTITY');
  }

  if (variantKey) {
    return ProductModel.findOneAndUpdate(
      {
        _id: productId,
        status: { $nin: ['deleted', 'paused'] },
        'optionGroups.0': { $exists: true },
        variants: {
          $elemMatch: {
            variantKey,
            retired: { $ne: true },
            quantity: { $gte: requested },
          },
        },
      },
      [
        { $set: { variants: variantQuantityExpr(variantKey, requested, true) } },
        {
          $set: {
            quantity: activeRemainingSum,
            soldQuantity: { $add: [soldExpr, requested] },
            status: { $cond: [{ $gt: [activeRemainingSum, 0] }, 'active', 'sold'] },
          },
        },
      ],
      { returnDocument: 'after', updatePipeline: true },
    ).exec();
  }

  return ProductModel.findOneAndUpdate(
    {
      _id: productId,
      status: { $nin: ['deleted', 'paused'] },
      $or: [{ optionGroups: { $exists: false } }, { optionGroups: { $size: 0 } }, { optionGroups: null }],
      $expr: { $gte: [remainingExpr, requested] },
    },
    [
      {
        $set: {
          quantity: { $max: [0, { $subtract: [remainingExpr, requested] }] },
          soldQuantity: { $add: [soldExpr, requested] },
        },
      },
      {
        $set: {
          status: { $cond: [{ $lte: ['$quantity', 0] }, 'sold', 'active'] },
        },
      },
    ],
    { returnDocument: 'after', updatePipeline: true },
  ).exec();
}

export async function restoreProductInventory(
  productId: Types.ObjectId,
  requested: number,
  variantKey = '',
): Promise<void> {
  if (!Number.isInteger(requested) || requested < 1) return;

  if (variantKey) {
    await ProductModel.findOneAndUpdate(
      {
        _id: productId,
        status: { $ne: 'deleted' },
        'variants.variantKey': variantKey,
      },
      [
        { $set: { variants: variantQuantityExpr(variantKey, requested, false) } },
        {
          $set: {
            quantity: activeRemainingSum,
            soldQuantity: { $max: [0, { $subtract: [{ $ifNull: ['$soldQuantity', 0] }, requested] }] },
            status: variantStatusExpr(),
          },
        },
      ],
      { updatePipeline: true },
    ).exec();
    return;
  }

  await ProductModel.findOneAndUpdate(
    {
      _id: productId,
      status: { $ne: 'deleted' },
      $or: [{ optionGroups: { $exists: false } }, { optionGroups: { $size: 0 } }, { optionGroups: null }],
    },
    [
      {
        $set: {
          quantity: { $add: [{ $ifNull: ['$quantity', 0] }, requested] },
          soldQuantity: {
            $max: [0, { $subtract: [{ $ifNull: ['$soldQuantity', 0] }, requested] }],
          },
        },
      },
      {
        $set: {
          status: {
            $cond: [
              { $eq: ['$status', 'paused'] },
              'paused',
              { $cond: [{ $gt: ['$quantity', 0] }, 'active', 'sold'] },
            ],
          },
        },
      },
    ],
    { updatePipeline: true },
  ).exec();
}
