import { Types } from 'mongoose';
import { AppError } from '../../common/errors/app-error';
import { resolveRefId } from '../../common/utils/resolve-ref-id';
import { ProductRepository } from '../products/product.repository';
import { assertLineStock, isPurchasable, remainingForLine } from '../products/product-inventory';
import {
  buildVariantKey,
  snapshotSelectedOptions,
  validateSelectedOptions,
  type SelectedOption,
} from '../products/product-options';
import { findActiveFlashDropMap } from '../flash-drops/flash-drop-pricing';
import { CartRepository } from './cart.repository';
import type { CartDocument, CartItem } from './cart.model';

export interface CartItemDto {
  productId: string;
  quantity: number;
  available: boolean;
  title?: string;
  image?: string;
  unitPrice?: number;
  lineTotal?: number;
  sellerId?: string;
  status?: string;
  variantKey: string;
  selectedOptions: SelectedOption[];
  addedAt: string;
}

export const MAX_CART_LINES = 40;

export interface CartDto {
  id: string;
  items: CartItemDto[];
  itemCount: number;
  subtotal: number;
  currency: string;
  updatedAt: string;
}

function lineVariantKey(item: CartItem): string {
  return item.variantKey ?? '';
}

function findExactCartLine(cart: CartDocument, productId: string, variantKey?: string): CartItem | undefined {
  const key = (variantKey ?? '').trim();
  return cart.items.find(
    (item) => String(item.productId) === productId && lineVariantKey(item) === key,
  );
}

export class CartService {
  constructor(
    private readonly cartRepository: CartRepository,
    private readonly productRepository: ProductRepository,
  ) {}

  async getCart(buyerId: string): Promise<CartDto> {
    const cart = await this.cartRepository.findOrCreate(buyerId);
    return this.toDto(cart);
  }

  async addItem(
    buyerId: string,
    productId: string,
    quantity: number,
    selectedOptionsInput?: unknown,
  ): Promise<CartDto> {
    if (buyerId === undefined) {
      throw new AppError('Unauthorized request.', 401, 'UNAUTHORIZED');
    }

    const product = await this.productRepository.findById(productId);
    if (!product || product.status === 'deleted') {
      throw new AppError('Product not found.', 404, 'PRODUCT_NOT_FOUND');
    }
    if (!isPurchasable(product)) {
      throw new AppError('This product is not available for purchase.', 409, 'PRODUCT_UNAVAILABLE');
    }

    const sellerId = resolveRefId(product.sellerId, 'PRODUCT_UNAVAILABLE');
    if (sellerId === buyerId) {
      throw new AppError('You cannot purchase your own listing.', 400, 'CANNOT_BUY_OWN_PRODUCT');
    }

    const selectedOptions = snapshotSelectedOptions(validateSelectedOptions(product, selectedOptionsInput));
    const variantKey = buildVariantKey(selectedOptions);
    assertLineStock(product, quantity, variantKey);

    const cart = await this.cartRepository.findOrCreate(buyerId);
    const existing = findExactCartLine(cart, productId, variantKey);
    const nextQty = (existing?.quantity ?? 0) + quantity;
    if (nextQty > 99) {
      throw new AppError('Quantity cannot exceed 99.', 400, 'INVALID_QUANTITY');
    }
    assertLineStock(product, nextQty, variantKey);
    if (existing) {
      existing.quantity = nextQty;
      existing.selectedOptions = selectedOptions;
      existing.variantKey = variantKey;
    } else {
      if (cart.items.length >= MAX_CART_LINES) {
        throw new AppError(
          `Cart cannot contain more than ${MAX_CART_LINES} items.`,
          400,
          'CART_TOO_LARGE',
        );
      }
      cart.items.push({
        productId: new Types.ObjectId(productId),
        quantity,
        variantKey,
        selectedOptions,
        addedAt: new Date(),
      });
    }

    await this.cartRepository.save(cart);
    return this.toDto(cart);
  }

  async updateQuantity(
    buyerId: string,
    productId: string,
    quantity: number,
    variantKey?: string,
  ): Promise<CartDto> {
    const cart = await this.cartRepository.findOrCreate(buyerId);
    const item = findExactCartLine(cart, productId, variantKey);
    if (!item) {
      throw new AppError('Cart item not found.', 404, 'CART_ITEM_NOT_FOUND');
    }

    const product = await this.productRepository.findById(productId);
    if (!product || !isPurchasable(product)) {
      throw new AppError('This product is not available for purchase.', 409, 'PRODUCT_UNAVAILABLE');
    }
    assertLineStock(product, quantity, lineVariantKey(item));

    item.quantity = quantity;
    await this.cartRepository.save(cart);
    return this.toDto(cart);
  }

  async removeItem(buyerId: string, productId: string, variantKey?: string): Promise<CartDto> {
    const cart = await this.cartRepository.findOrCreate(buyerId);
    const target = findExactCartLine(cart, productId, variantKey);
    if (!target) {
      throw new AppError('Cart item not found.', 404, 'CART_ITEM_NOT_FOUND');
    }
    cart.items = cart.items.filter((item) => item !== target);
    await this.cartRepository.save(cart);
    return this.toDto(cart);
  }

  async clear(buyerId: string): Promise<CartDto> {
    await this.cartRepository.clear(buyerId);
    const cart = await this.cartRepository.findOrCreate(buyerId);
    return this.toDto(cart);
  }

  private async toDto(cart: CartDocument): Promise<CartDto> {
    const items: CartItemDto[] = [];
    let subtotal = 0;
    const productIds = cart.items.map((item) => String(item.productId));
    const [promoMap, products] = await Promise.all([
      findActiveFlashDropMap(productIds),
      this.productRepository.findByIds(productIds),
    ]);

    for (const item of cart.items) {
      const productId = String(item.productId);
      const product = products.get(productId);
      const available = Boolean(
        product &&
          isPurchasable(product) &&
          remainingForLine(product, lineVariantKey(item)) >= item.quantity,
      );
      const unitPrice = available
        ? promoMap.get(productId)?.flashPrice ?? product!.price
        : undefined;
      const lineTotal = unitPrice !== undefined ? unitPrice * item.quantity : undefined;
      if (lineTotal !== undefined) {
        subtotal += lineTotal;
      }

      const sellerId = product
        ? resolveRefId(product.sellerId, 'PRODUCT_UNAVAILABLE')
        : undefined;

      items.push({
        productId,
        quantity: item.quantity,
        available,
        title: product?.title,
        image: product?.images?.[0],
        unitPrice,
        lineTotal,
        sellerId,
        status: product?.status ?? 'deleted',
        variantKey: lineVariantKey(item),
        selectedOptions: item.selectedOptions ?? [],
        addedAt: item.addedAt.toISOString(),
      });
    }

    return {
      id: cart._id.toString(),
      items,
      itemCount: items.reduce((sum, item) => sum + item.quantity, 0),
      subtotal,
      currency: 'MMK',
      updatedAt: cart.updatedAt.toISOString(),
    };
  }
}
