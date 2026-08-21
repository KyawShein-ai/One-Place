import mongoose, { Types } from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { CartRepository } from '../src/modules/cart/cart.repository';
import { CartService } from '../src/modules/cart/cart.service';
import { CheckoutRepository } from '../src/modules/checkout/checkout.repository';
import { CheckoutService } from '../src/modules/checkout/checkout.service';
import { OrderRepository } from '../src/modules/orders/order.repository';
import { OrderService } from '../src/modules/orders/order.service';
import { PaymentRepository } from '../src/modules/payments/payment.repository';
import { PaymentService } from '../src/modules/payments/payment.service';
import { MockPaymentProvider } from '../src/modules/payments/providers/mock-payment.provider';
import { ProductModel } from '../src/modules/products/product.model';
import { ProductRepository } from '../src/modules/products/product.repository';
import { ProductService } from '../src/modules/products/product.service';
import { listingStatusForQuantity } from '../src/modules/products/product-inventory';
import { createProductSchema, updateProductSchema } from '../src/modules/products/product.schemas';
import { ReviewModel } from '../src/modules/reviews/review.model';
import { ReviewService } from '../src/modules/reviews/review.service';
import '../src/modules/cart/cart.model';
import '../src/modules/checkout/checkout.model';
import '../src/modules/payments/payment.model';
import '../src/modules/orders/order.model';
import '../src/modules/users/user.model';

const buyerA = new Types.ObjectId().toString();
const buyerB = new Types.ObjectId().toString();
const sellerId = new Types.ObjectId().toString();

const delivery = {
  fullName: 'Buyer A',
  phone: '0911111111',
  address: '123 Test Street',
  city: 'Yangon',
  township: 'Bahan',
};

const card = {
  method: 'card' as const,
  cardNumber: '4111111111111111',
  expMonth: 12,
  expYear: 2030,
  cvv: '123',
  holderName: 'Buyer A',
};

let mongo: MongoMemoryServer;
let productRepository: ProductRepository;
let productService: ProductService;
let cartService: CartService;
let checkoutService: CheckoutService;
let paymentService: PaymentService;
let orderService: OrderService;
let reviewService: ReviewService;

async function createStockedProduct(quantity: number): Promise<string> {
  const product = await ProductModel.create({
    title: 'Inventory Test Item',
    description: 'A listing used for inventory tests',
    price: 10_000,
    category: 'electronics',
    condition: 'used',
    images: ['/uploads/test.jpg'],
    sellerId: new Types.ObjectId(sellerId),
    status: 'active',
    quantity,
    soldQuantity: 0,
    tags: [],
  });
  return product._id.toString();
}

async function pay(productId: string, buyerId: string, quantity: number, key: string) {
  const checkout = await checkoutService.createBuyNow(buyerId, productId, quantity, delivery, `co-${key}`);
  const init = await paymentService.initialize(buyerId, checkout.id, 'card', `pay-${key}`);
  return paymentService.process(buyerId, init.payment.id, card);
}

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  productRepository = new ProductRepository();
  productService = new ProductService(productRepository);
  const cartRepository = new CartRepository();
  const checkoutRepository = new CheckoutRepository();
  const paymentRepository = new PaymentRepository();
  const orderRepository = new OrderRepository();
  cartService = new CartService(cartRepository, productRepository);
  checkoutService = new CheckoutService(checkoutRepository, productRepository, cartRepository);
  paymentService = new PaymentService(
    paymentRepository,
    checkoutService,
    checkoutRepository,
    orderRepository,
    cartRepository,
    new MockPaymentProvider(),
  );
  orderService = new OrderService(orderRepository, paymentRepository);
  reviewService = new ReviewService();
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});

beforeEach(async () => {
  const collections = await mongoose.connection.db!.collections();
  await Promise.all(collections.map((c) => c.deleteMany({})));
});

describe('Product quantity schema', () => {
  const baseBody = {
    title: 'Item A',
    description: 'A valid product description',
    price: 10000,
    category: 'electronics',
    condition: 'used' as const,
  };

  it('accepts a valid integer quantity', () => {
    const parsed = createProductSchema.safeParse({ body: { ...baseBody, quantity: 10 }, params: {}, query: {} });
    expect(parsed.success).toBe(true);
  });

  it('rejects zero quantity on create', () => {
    const parsed = createProductSchema.safeParse({ body: { ...baseBody, quantity: 0 }, params: {}, query: {} });
    expect(parsed.success).toBe(false);
  });

  it('rejects negative quantity', () => {
    const parsed = createProductSchema.safeParse({ body: { ...baseBody, quantity: -1 }, params: {}, query: {} });
    expect(parsed.success).toBe(false);
  });

  it('rejects decimal quantity', () => {
    const parsed = createProductSchema.safeParse({ body: { ...baseBody, quantity: 1.5 }, params: {}, query: {} });
    expect(parsed.success).toBe(false);
  });

  it('rejects non-numeric quantity', () => {
    const parsed = createProductSchema.safeParse({ body: { ...baseBody, quantity: 'abc' }, params: {}, query: {} });
    expect(parsed.success).toBe(false);
  });

  it('rejects invalid quantity in ProductService before persistence', async () => {
    await expect(
      productService.createProduct(sellerId, {
        title: 'Item A',
        description: 'A valid product description',
        price: 10000,
        category: 'electronics',
        condition: 'used',
        quantity: 0,
      }),
    ).rejects.toMatchObject({ code: 'INVALID_QUANTITY' });
  });

  it('allows restock quantity of 0 on update schema (sold out)', () => {
    const parsed = updateProductSchema.safeParse({
      body: { quantity: 0 },
      params: { id: new Types.ObjectId().toString() },
      query: {},
    });
    expect(parsed.success).toBe(true);
  });
});

describe('Inventory decrement and sold out', () => {
  it('stores initial quantity and decrements by purchased units', async () => {
    const productId = await createStockedProduct(10);
    const first = await pay(productId, buyerA, 1, 'buy-1');
    expect(first.payment.status).toBe('succeeded');

    let product = await ProductModel.findById(productId).exec();
    expect(product?._id.toString()).toBe(productId);
    expect(String(product?.sellerId)).toBe(sellerId);
    expect(product?.quantity).toBe(9);
    expect(product?.soldQuantity).toBe(1);
    expect(product?.status).toBe('active');

    const second = await pay(productId, buyerA, 2, 'buy-2');
    expect(second.payment.status).toBe('succeeded');
    product = await ProductModel.findById(productId).exec();
    expect(product?.quantity).toBe(7);
    expect(product?.soldQuantity).toBe(3);
    expect(product?.status).toBe('active');
    expect(product?._id.toString()).toBe(productId);
  });

  it('lets a different buyer purchase remaining stock', async () => {
    const productId = await createStockedProduct(3);
    await pay(productId, buyerA, 1, 'a1');
    const other = await pay(productId, buyerB, 1, 'b1');
    expect(other.payment.status).toBe('succeeded');
    const product = await ProductModel.findById(productId).exec();
    expect(product?.quantity).toBe(1);
    expect(product?.soldQuantity).toBe(2);
    expect(product?.status).toBe('active');
  });

  it('marks sold out only at zero remaining and keeps the same Product', async () => {
    const productId = await createStockedProduct(2);
    await pay(productId, buyerA, 2, 'exhaust');
    const product = await ProductModel.findById(productId).exec();
    expect(product?.quantity).toBe(0);
    expect(product?.soldQuantity).toBe(2);
    expect(product?.status).toBe('sold');
    expect(product?._id.toString()).toBe(productId);
    expect(String(product?.sellerId)).toBe(sellerId);

    await expect(pay(productId, buyerB, 1, 'after-soldout')).rejects.toMatchObject({
      code: 'PRODUCT_UNAVAILABLE',
    });
  });

  it('never lets remaining quantity go negative', async () => {
    const productId = await createStockedProduct(1);
    await expect(cartService.addItem(buyerA, productId, 2)).rejects.toMatchObject({
      code: 'INSUFFICIENT_STOCK',
    });
    const product = await ProductModel.findById(productId).exec();
    expect(product?.quantity).toBe(1);
  });

  it('prevents concurrent checkout from overselling the last unit', async () => {
    const productId = await createStockedProduct(1);
    const outcomes = await Promise.allSettled([
      pay(productId, buyerA, 1, 'race-a'),
      pay(productId, buyerB, 1, 'race-b'),
    ]);
    const succeeded = outcomes.filter(
      (row) => row.status === 'fulfilled' && row.value.payment.status === 'succeeded',
    );
    expect(succeeded).toHaveLength(1);
    const product = await ProductModel.findById(productId).exec();
    expect(product?.quantity).toBe(0);
    expect(product?.soldQuantity).toBe(1);
    expect((product?.quantity ?? -1) >= 0).toBe(true);
  });

  it('restores inventory on buyer cancel without changing Product._id', async () => {
    const productId = await createStockedProduct(5);
    const paid = await pay(productId, buyerA, 2, 'cancel');
    const cancelled = await orderService.cancelByBuyer(buyerA, paid.order!.id);
    expect(cancelled.status).toBe('cancelled');
    const product = await ProductModel.findById(productId).exec();
    expect(product?._id.toString()).toBe(productId);
    expect(product?.quantity).toBe(5);
    expect(product?.soldQuantity).toBe(0);
    expect(product?.status).toBe('active');
  });
});

describe('Restock same Product', () => {
  it('makes a sold-out listing purchasable again without recreating it', async () => {
    const productId = await createStockedProduct(1);
    await pay(productId, buyerA, 1, 'soldout-once');
    expect((await ProductModel.findById(productId).exec())?.status).toBe('sold');

    await ReviewModel.create({
      productId: new Types.ObjectId(productId),
      userId: new Types.ObjectId(buyerA),
      reaction: 'like',
      comments: [{ body: 'Good item', createdAt: new Date(), updatedAt: new Date() }],
    });

    expect(listingStatusForQuantity(5, 'sold')).toBe('active');
    const restocked = await ProductModel.findByIdAndUpdate(
      productId,
      { $set: { quantity: 5, status: listingStatusForQuantity(5, 'sold') } },
      { new: true },
    ).exec();
    expect(restocked?._id.toString()).toBe(productId);
    expect(String(restocked?.sellerId)).toBe(sellerId);
    expect(restocked?.quantity).toBe(5);
    expect(restocked?.status).toBe('active');

    const again = await pay(productId, buyerA, 1, 'after-restock');
    expect(again.payment.status).toBe('succeeded');
    expect(again.order).toBeTruthy();

    const review = await ReviewModel.findOne({
      productId: new Types.ObjectId(productId),
      userId: new Types.ObjectId(buyerA),
    }).exec();
    expect(review).toBeTruthy();
    expect(String(review?.productId)).toBe(productId);

    const latestOrder = await orderService.listBuyerOrders(buyerA, 1, 20);
    expect(latestOrder.items.every((order) => order.items[0].productId === productId)).toBe(true);
  });
});

describe('Sold-out product remains visible for reviews', () => {
  it('keeps detail/reviews available after inventory reaches zero', async () => {
    const productId = await createStockedProduct(1);
    await pay(productId, buyerA, 1, 'review-soldout');
    const product = await ProductModel.findById(productId).exec();
    expect(product?.status).toBe('sold');
    expect(product?.quantity).toBe(0);

    const listed = await productRepository.findMany({ page: 1, limit: 20 });
    expect(listed.items.some((item) => String(item._id) === productId)).toBe(true);

    const detail = await productRepository.findById(productId);
    expect(detail).toBeTruthy();
    expect(String(detail?._id)).toBe(productId);

    const reviews = await reviewService.getProductReviews(productId, buyerA);
    expect(reviews.canReview).toBe(true);
    expect(reviews.productId).toBe(productId);
  });
});
