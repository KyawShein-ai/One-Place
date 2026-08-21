import { Types } from 'mongoose';
import { AppError } from '../../common/errors/app-error';
import { resolveRefId } from '../../common/utils/resolve-ref-id';
import { CartRepository } from '../cart/cart.repository';
import { MAX_CART_LINES } from '../cart/cart.service';
import { ProductRepository } from '../products/product.repository';
import { assertLineStock, isPurchasable } from '../products/product-inventory';
import type { CheckoutSessionDocument, DeliverySnapshot } from './checkout.model';
import { CheckoutRepository } from './checkout.repository';
import { findActiveFlashDropMap } from '../flash-drops/flash-drop-pricing';
import {
  buildVariantKey,
  snapshotSelectedOptions,
  validateSelectedOptions,
  type SelectedOption,
} from '../products/product-options';

const CHECKOUT_TTL_MS = 30 * 60 * 1000;

export interface CheckoutDto {
  id: string;
  source: string;
  status: string;
  sellerId: string;
  items: Array<{
    productId: string;
    sellerId: string;
    title: string;
    image?: string;
    unitPrice: number;
    quantity: number;
    lineTotal: number;
    variantKey: string;
    selectedOptions: SelectedOption[];
  }>;
  delivery: DeliverySnapshot;
  subtotal: number;
  total: number;
  currency: string;
  expiresAt: string;
  createdAt: string;
}

function mapCheckout(session: CheckoutSessionDocument): CheckoutDto {
  return {
    id: session._id.toString(),
    source: session.source,
    status: session.status,
    sellerId: session.sellerId.toString(),
    items: session.items.map((item) => ({
      productId: item.productId.toString(),
      sellerId: item.sellerId.toString(),
      title: item.title,
      image: item.image,
      unitPrice: item.unitPrice,
      quantity: item.quantity,
      lineTotal: item.lineTotal,
      variantKey: item.variantKey ?? '',
      selectedOptions: item.selectedOptions ?? [],
    })),
    delivery: session.delivery,
    subtotal: session.subtotal,
    total: session.total,
    currency: session.currency,
    expiresAt: session.expiresAt.toISOString(),
    createdAt: session.createdAt.toISOString(),
  };
}

export class CheckoutService {
  constructor(
    private readonly checkoutRepository: CheckoutRepository,
    private readonly productRepository: ProductRepository,
    private readonly cartRepository: CartRepository,
  ) {}

  async createBuyNow(
    buyerId: string,
    productId: string,
    quantity: number,
    delivery: DeliverySnapshot,
    idempotencyKey?: string,
    selectedOptions?: unknown,
  ): Promise<CheckoutDto> {
    if (idempotencyKey) {
      const existing = await this.checkoutRepository.findByIdempotencyKey(buyerId, idempotencyKey);
      if (existing) {
        this.assertOpen(existing);
        return mapCheckout(existing);
      }
    }

    const priced = await this.priceLines(buyerId, [{ productId, quantity, selectedOptions }]);
    return this.persistSession({
      buyerId,
      source: 'buy_now',
      priced,
      delivery,
      idempotencyKey,
    });
  }

  async createFromCart(
    buyerId: string,
    delivery: DeliverySnapshot,
    idempotencyKey?: string,
  ): Promise<CheckoutDto> {
    if (idempotencyKey) {
      const existing = await this.checkoutRepository.findByIdempotencyKey(buyerId, idempotencyKey);
      if (existing) {
        this.assertOpen(existing);
        return mapCheckout(existing);
      }
    }

    const cart = await this.cartRepository.findOrCreate(buyerId);
    if (!cart.items.length) {
      throw new AppError('Your cart is empty.', 400, 'CART_EMPTY');
    }
    if (cart.items.length > MAX_CART_LINES) {
      throw new AppError(
        `Cart cannot contain more than ${MAX_CART_LINES} items.`,
        400,
        'CART_TOO_LARGE',
      );
    }

    const priced = await this.priceLines(
      buyerId,
      cart.items.map((item) => ({
        productId: String(item.productId),
        quantity: item.quantity,
        selectedOptions: item.selectedOptions,
      })),
    );

    return this.persistSession({
      buyerId,
      source: 'cart',
      priced,
      delivery,
      idempotencyKey,
    });
  }

  async getCheckout(buyerId: string, checkoutId: string): Promise<CheckoutDto> {
    const session = await this.requireOwnedOpenOrCompleted(buyerId, checkoutId);
    return mapCheckout(session);
  }

  async requireOwnedOpen(buyerId: string, checkoutId: string): Promise<CheckoutSessionDocument> {
    const session = await this.requireOwnedOpenOrCompleted(buyerId, checkoutId);
    this.assertOpen(session);
    return session;
  }

  async requireOwnedSession(buyerId: string, checkoutId: string): Promise<CheckoutSessionDocument> {
    const session = await this.checkoutRepository.findById(checkoutId);
    if (!session || String(session.buyerId) !== buyerId) {
      throw new AppError('Checkout session not found.', 404, 'CHECKOUT_NOT_FOUND');
    }
    if (session.status === 'open' && session.expiresAt.getTime() <= Date.now()) {
      session.status = 'expired';
      await this.checkoutRepository.save(session);
    }
    return session;
  }

  private async requireOwnedOpenOrCompleted(
    buyerId: string,
    checkoutId: string,
  ): Promise<CheckoutSessionDocument> {
    const session = await this.checkoutRepository.findById(checkoutId);
    if (!session) {
      throw new AppError('Checkout session not found.', 404, 'CHECKOUT_NOT_FOUND');
    }
    if (String(session.buyerId) !== buyerId) {
      throw new AppError('Checkout session not found.', 404, 'CHECKOUT_NOT_FOUND');
    }
    if (session.status === 'open' && session.expiresAt.getTime() <= Date.now()) {
      session.status = 'expired';
      await this.checkoutRepository.save(session);
      throw new AppError('Checkout session has expired.', 409, 'CHECKOUT_EXPIRED');
    }
    return session;
  }

  private assertOpen(session: CheckoutSessionDocument): void {
    if (session.status !== 'open') {
      throw new AppError('Checkout session is no longer available.', 409, 'CHECKOUT_NOT_OPEN');
    }
    if (session.expiresAt.getTime() <= Date.now()) {
      throw new AppError('Checkout session has expired.', 409, 'CHECKOUT_EXPIRED');
    }
  }

  private async priceLines(
    buyerId: string,
    lines: Array<{ productId: string; quantity: number; selectedOptions?: unknown }>,
  ): Promise<{
    items: CheckoutSessionDocument['items'];
    sellerId: Types.ObjectId;
    subtotal: number;
  }> {
    const productIds = lines.map((line) => line.productId);
    if (lines.length > MAX_CART_LINES) {
      throw new AppError(
        `Checkout cannot contain more than ${MAX_CART_LINES} items.`,
        400,
        'CART_TOO_LARGE',
      );
    }
    const [promoMap, products] = await Promise.all([
      findActiveFlashDropMap(productIds),
      this.productRepository.findByIds(productIds),
    ]);
    const items: CheckoutSessionDocument['items'] = [];
    let sellerId: Types.ObjectId | undefined;
    let subtotal = 0;
    const quantityByVariant = new Map<string, number>();

    for (const line of lines) {
      const product = products.get(line.productId);
      if (!product || product.status === 'deleted') {
        throw new AppError('Product not found.', 404, 'PRODUCT_NOT_FOUND');
      }
      if (!isPurchasable(product)) {
        throw new AppError(
          `"${product.title}" is not available for purchase.`,
          409,
          'PRODUCT_UNAVAILABLE',
        );
      }
      const selectedOptions = snapshotSelectedOptions(validateSelectedOptions(product, line.selectedOptions));
      const variantKey = buildVariantKey(selectedOptions);
      const stockKey = `${line.productId}\0${variantKey}`;
      const combinedQty = (quantityByVariant.get(stockKey) ?? 0) + line.quantity;
      assertLineStock(product, combinedQty, variantKey);
      quantityByVariant.set(stockKey, combinedQty);

      const productSellerId = new Types.ObjectId(
        resolveRefId(product.sellerId, 'PRODUCT_UNAVAILABLE'),
      );
      if (String(productSellerId) === buyerId) {
        throw new AppError('You cannot purchase your own listing.', 400, 'CANNOT_BUY_OWN_PRODUCT');
      }
      if (!sellerId) {
        sellerId = productSellerId;
      } else if (String(sellerId) !== String(productSellerId)) {
        throw new AppError(
          'Checkout currently supports items from one seller at a time. Please remove other sellers’ items.',
          400,
          'MIXED_SELLERS',
        );
      }

      if (!Number.isInteger(line.quantity) || line.quantity < 1 || line.quantity > 99) {
        throw new AppError('Invalid quantity.', 400, 'INVALID_QUANTITY');
      }

      const unitPrice = promoMap.get(line.productId)?.flashPrice ?? product.price;
      const lineTotal = unitPrice * line.quantity;
      subtotal += lineTotal;
      items.push({
        productId: new Types.ObjectId(line.productId),
        sellerId: productSellerId,
        title: product.title,
        image: product.images?.[0],
        unitPrice,
        quantity: line.quantity,
        lineTotal,
        variantKey,
        selectedOptions,
      });
    }

    if (!sellerId || !items.length) {
      throw new AppError('No purchasable items found.', 400, 'NO_ITEMS');
    }

    return { items, sellerId, subtotal };
  }

  private async persistSession(input: {
    buyerId: string;
    source: 'buy_now' | 'cart';
    priced: {
      items: CheckoutSessionDocument['items'];
      sellerId: Types.ObjectId;
      subtotal: number;
    };
    delivery: DeliverySnapshot;
    idempotencyKey?: string;
  }): Promise<CheckoutDto> {
    try {
      const session = await this.checkoutRepository.create({
        buyerId: new Types.ObjectId(input.buyerId),
        source: input.source,
        items: input.priced.items,
        delivery: input.delivery,
        sellerId: input.priced.sellerId,
        subtotal: input.priced.subtotal,
        total: input.priced.subtotal,
        currency: 'MMK',
        status: 'open',
        expiresAt: new Date(Date.now() + CHECKOUT_TTL_MS),
        idempotencyKey: input.idempotencyKey,
      });
      return mapCheckout(session);
    } catch (error: unknown) {
      const code = (error as { code?: number })?.code;
      if (code === 11000 && input.idempotencyKey) {
        const existing = await this.checkoutRepository.findByIdempotencyKey(
          input.buyerId,
          input.idempotencyKey,
        );
        if (existing) {
          return mapCheckout(existing);
        }
      }
      throw error;
    }
  }
}

export { mapCheckout };
