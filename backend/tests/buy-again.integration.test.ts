import mongoose, { Types } from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { CartRepository } from '../src/modules/cart/cart.repository';
import { CartService } from '../src/modules/cart/cart.service';
import { FlashDropModel } from '../src/modules/flash-drops/flash-drop.model';
import { OrderModel } from '../src/modules/orders/order.model';
import { OrderRepository } from '../src/modules/orders/order.repository';
import { OrderService } from '../src/modules/orders/order.service';
import { PaymentRepository } from '../src/modules/payments/payment.repository';
import { ProductModel } from '../src/modules/products/product.model';
import { ProductRepository } from '../src/modules/products/product.repository';
import { buildVariantKey } from '../src/modules/products/product-options';
import { QueueJobModel } from '../src/modules/queue/job.model';
import '../src/modules/cart/cart.model';
import '../src/modules/users/user.model';

const buyerId = new Types.ObjectId();
const otherBuyerId = new Types.ObjectId();
const sellerId = new Types.ObjectId();

let mongo: MongoMemoryServer;
let cartService: CartService;
let orderService: OrderService;

async function createListing(overrides: Record<string, unknown> = {}) {
  return ProductModel.create({
    title: 'Buy Again Phone',
    description: 'A listing used for Buy Again cart tests',
    price: 120_000,
    category: 'electronics',
    condition: 'used',
    images: ['/uploads/test.jpg'],
    sellerId,
    status: 'active',
    quantity: 10,
    soldQuantity: 0,
    tags: [],
    ...overrides,
  });
}

async function createOwnedOrder(productId: Types.ObjectId, line: Record<string, unknown> = {}) {
  return OrderModel.create({
    orderNumber: `ORD-${new Types.ObjectId().toString().slice(-8)}`,
    buyerId,
    sellerId,
    items: [
      {
        productId,
        sellerId,
        title: 'Historical snapshot',
        unitPrice: 100_000,
        quantity: 5,
        lineTotal: 500_000,
        variantKey: '',
        selectedOptions: [],
        ...line,
      },
    ],
    delivery: {
      fullName: 'Buyer',
      phone: '0911111111',
      address: '123 Street',
      city: 'Yangon',
    },
    subtotal: 500_000,
    total: 500_000,
    currency: 'MMK',
    paymentMethod: 'card',
    paymentStatus: 'succeeded',
    paymentId: new Types.ObjectId(),
    transactionId: `txn-${new Types.ObjectId().toString()}`,
    checkoutSessionId: new Types.ObjectId(),
    status: 'delivered',
    statusHistory: [{ status: 'delivered', at: new Date() }],
  });
}

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  cartService = new CartService(new CartRepository(), new ProductRepository());
  orderService = new OrderService(new OrderRepository(), new PaymentRepository());
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});

beforeEach(async () => {
  const collections = await mongoose.connection.db!.collections();
  await Promise.all(collections.map((collection) => collection.deleteMany({})));
});

describe('Buy Again via existing cart add', () => {
  it('uses current product price instead of historical order unitPrice', async () => {
    const product = await createListing({ price: 120_000 });
    const order = await createOwnedOrder(product._id);
    const line = order.items[0];

    const cart = await cartService.addItem(buyerId.toString(), String(line.productId), 1, line.selectedOptions);

    expect(cart.items).toHaveLength(1);
    expect(cart.items[0].quantity).toBe(1);
    expect(cart.items[0].unitPrice).toBe(120_000);
    expect(cart.items[0].unitPrice).not.toBe(line.unitPrice);
    expect(cart.subtotal).toBe(120_000);
  });

  it('uses active Flash Drop flashPrice from existing cart pricing', async () => {
    const product = await createListing({ price: 120_000 });
    const order = await createOwnedOrder(product._id);
    const now = new Date();
    await FlashDropModel.create({
      sellerId,
      productId: product._id,
      packageId: new Types.ObjectId(),
      packageCode: 'flash_6h',
      packageName: 'Flash 6h',
      durationHours: 6,
      amount: 0,
      currency: 'MMK',
      originalPrice: 120_000,
      discountPercent: 25,
      discountAmount: 30_000,
      flashPrice: 90_000,
      status: 'active',
      startsAt: new Date(now.getTime() - 60_000),
      endsAt: new Date(now.getTime() + 60 * 60 * 1000),
      promotionPriority: 1,
      notificationPriority: 1,
    });

    const line = order.items[0];
    const cart = await cartService.addItem(buyerId.toString(), String(line.productId), 1, line.selectedOptions);

    expect(cart.items[0].unitPrice).toBe(90_000);
    expect(cart.items[0].unitPrice).not.toBe(line.unitPrice);
    expect(cart.items[0].unitPrice).not.toBe(120_000);
  });

  it('fails safely when the product is deleted', async () => {
    const product = await createListing();
    const order = await createOwnedOrder(product._id);
    await ProductModel.updateOne({ _id: product._id }, { $set: { status: 'deleted' } });

    await expect(
      cartService.addItem(buyerId.toString(), String(order.items[0].productId), 1, order.items[0].selectedOptions),
    ).rejects.toMatchObject({ code: 'PRODUCT_NOT_FOUND' });
  });

  it('fails safely when the product is paused', async () => {
    const product = await createListing({ status: 'paused' });
    const order = await createOwnedOrder(product._id);

    await expect(
      cartService.addItem(buyerId.toString(), String(order.items[0].productId), 1, order.items[0].selectedOptions),
    ).rejects.toMatchObject({ code: 'PRODUCT_UNAVAILABLE' });
  });

  it('rejects a retired variant without substituting another variant', async () => {
    const selectedOptions = [{ name: 'Color', value: 'Red' }];
    const redKey = buildVariantKey(selectedOptions);
    const blueKey = buildVariantKey([{ name: 'Color', value: 'Blue' }]);
    const product = await createListing({
      optionGroups: [{ name: 'Color', values: ['Red', 'Blue'] }],
      variants: [
        {
          variantKey: redKey,
          selectedOptions,
          quantity: 0,
          soldQuantity: 1,
          retired: true,
        },
        {
          variantKey: blueKey,
          selectedOptions: [{ name: 'Color', value: 'Blue' }],
          quantity: 8,
          soldQuantity: 0,
          retired: false,
        },
      ],
      quantity: 8,
    });
    const order = await createOwnedOrder(product._id, {
      variantKey: redKey,
      selectedOptions,
      unitPrice: 100_000,
      quantity: 5,
      lineTotal: 500_000,
    });

    await expect(
      cartService.addItem(buyerId.toString(), String(order.items[0].productId), 1, order.items[0].selectedOptions),
    ).rejects.toMatchObject({ code: 'VARIANT_RETIRED' });
  });

  it('rejects a missing option value without substituting another variant', async () => {
    const product = await createListing({
      optionGroups: [{ name: 'Color', values: ['Blue'] }],
      variants: [
        {
          variantKey: buildVariantKey([{ name: 'Color', value: 'Blue' }]),
          selectedOptions: [{ name: 'Color', value: 'Blue' }],
          quantity: 4,
          soldQuantity: 0,
          retired: false,
        },
      ],
      quantity: 4,
    });
    const order = await createOwnedOrder(product._id, {
      selectedOptions: [{ name: 'Color', value: 'Red' }],
      variantKey: buildVariantKey([{ name: 'Color', value: 'Red' }]),
    });

    await expect(
      cartService.addItem(buyerId.toString(), String(order.items[0].productId), 1, order.items[0].selectedOptions),
    ).rejects.toMatchObject({ code: 'INVALID_OPTION_VALUE' });
  });

  it('keeps the own-listing purchase restriction', async () => {
    const product = await createListing();
    const order = await createOwnedOrder(product._id);

    await expect(
      cartService.addItem(sellerId.toString(), String(order.items[0].productId), 1, order.items[0].selectedOptions),
    ).rejects.toMatchObject({ code: 'CANNOT_BUY_OWN_PRODUCT' });
  });

  it('merges the same product and variant using existing cart behavior', async () => {
    const product = await createListing({ quantity: 10 });
    const order = await createOwnedOrder(product._id);
    const productId = String(order.items[0].productId);

    await cartService.addItem(buyerId.toString(), productId, 1, order.items[0].selectedOptions);
    const cart = await cartService.addItem(buyerId.toString(), productId, 1, order.items[0].selectedOptions);

    expect(cart.items).toHaveLength(1);
    expect(cart.items[0].quantity).toBe(2);
    expect(cart.items[0].unitPrice).toBe(120_000);
  });

  it('does not create queue jobs', async () => {
    const product = await createListing();
    const order = await createOwnedOrder(product._id);

    await cartService.addItem(buyerId.toString(), String(order.items[0].productId), 1, order.items[0].selectedOptions);

    expect(await QueueJobModel.countDocuments()).toBe(0);
  });

  it('does not let another buyer read the owned order', async () => {
    const product = await createListing();
    const order = await createOwnedOrder(product._id);

    const mine = await orderService.getForBuyer(buyerId.toString(), String(order._id));
    expect(mine.items[0].productId).toBe(String(product._id));
    expect(mine.items[0].unitPrice).toBe(100_000);

    await expect(orderService.getForBuyer(otherBuyerId.toString(), String(order._id))).rejects.toMatchObject({
      code: 'ORDER_NOT_FOUND',
    });
  });
});
