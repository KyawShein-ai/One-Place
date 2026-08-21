import mongoose, { Types } from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AppError } from '../src/common/errors/app-error';
import { CartRepository } from '../src/modules/cart/cart.repository';
import { CheckoutRepository } from '../src/modules/checkout/checkout.repository';
import { CheckoutService } from '../src/modules/checkout/checkout.service';
import { OrderRepository } from '../src/modules/orders/order.repository';
import { OrderService } from '../src/modules/orders/order.service';
import { PaymentModel } from '../src/modules/payments/payment.model';
import { PaymentRepository } from '../src/modules/payments/payment.repository';
import { PaymentService } from '../src/modules/payments/payment.service';
import { MockPaymentProvider } from '../src/modules/payments/providers/mock-payment.provider';
import {
  PAYMENT_PROVIDER_UNAVAILABLE_CODE,
  UnavailablePaymentProvider,
} from '../src/modules/payments/providers/unavailable-payment.provider';
import { ProductModel } from '../src/modules/products/product.model';
import { ProductRepository } from '../src/modules/products/product.repository';
import '../src/modules/cart/cart.model';
import '../src/modules/checkout/checkout.model';
import '../src/modules/payments/payment.model';
import '../src/modules/orders/order.model';
import '../src/modules/users/user.model';

const buyerId = new Types.ObjectId().toString();
const sellerId = new Types.ObjectId().toString();

const delivery = {
  fullName: 'Buyer One',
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
  holderName: 'Buyer One',
};

let mongo: MongoMemoryServer;
let checkoutService: CheckoutService;
let mockPaymentService: PaymentService;
let unavailablePaymentService: PaymentService;
let orderService: OrderService;
let productId: string;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  const productRepository = new ProductRepository();
  const cartRepository = new CartRepository();
  const checkoutRepository = new CheckoutRepository();
  const paymentRepository = new PaymentRepository();
  const orderRepository = new OrderRepository();
  checkoutService = new CheckoutService(checkoutRepository, productRepository, cartRepository);
  mockPaymentService = new PaymentService(
    paymentRepository,
    checkoutService,
    checkoutRepository,
    orderRepository,
    cartRepository,
    new MockPaymentProvider(),
  );
  unavailablePaymentService = new PaymentService(
    paymentRepository,
    checkoutService,
    checkoutRepository,
    orderRepository,
    cartRepository,
    new UnavailablePaymentProvider(),
  );
  orderService = new OrderService(orderRepository, paymentRepository);
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});

beforeEach(async () => {
  const collections = await mongoose.connection.db!.collections();
  await Promise.all(collections.map((c) => c.deleteMany({})));

  const product = await ProductModel.create({
    title: 'Boundary Test Phone',
    description: 'Used to prove production payment fail-closed behavior',
    price: 150_000,
    category: 'electronics',
    condition: 'used',
    images: ['/uploads/test.jpg'],
    sellerId: new Types.ObjectId(sellerId),
    status: 'active',
    quantity: 10,
    soldQuantity: 0,
    tags: [],
  });
  productId = product._id.toString();
});

describe('Payment production boundary', () => {
  it('does not create a payment, order, or consume inventory when the provider is unavailable', async () => {
    const checkout = await checkoutService.createBuyNow(
      buyerId,
      productId,
      1,
      delivery,
      'idem-unavailable-init',
    );

    await expect(
      unavailablePaymentService.initialize(buyerId, checkout.id, 'card', 'idem-unavailable-pay'),
    ).rejects.toMatchObject({
      code: PAYMENT_PROVIDER_UNAVAILABLE_CODE,
      statusCode: 503,
    });
    await expect(
      unavailablePaymentService.initialize(buyerId, checkout.id, 'card', 'idem-unavailable-pay'),
    ).rejects.toBeInstanceOf(AppError);

    expect(await PaymentModel.countDocuments()).toBe(0);
    const orders = await orderService.listBuyerOrders(buyerId, 1, 20);
    expect(orders.total).toBe(0);
    const product = await ProductModel.findById(productId).exec();
    expect(product?.quantity).toBe(10);
    expect(product?.soldQuantity).toBe(0);
  });

  it('fails a pending payment without creating an order or consuming inventory', async () => {
    const checkout = await checkoutService.createBuyNow(
      buyerId,
      productId,
      1,
      delivery,
      'idem-unavailable-process',
    );
    const init = await mockPaymentService.initialize(
      buyerId,
      checkout.id,
      'card',
      'idem-unavailable-process-pay',
    );

    const processed = await unavailablePaymentService.process(buyerId, init.payment.id, card);
    expect(processed.payment.status).toBe('failed');
    expect(processed.payment.failureCode).toBe(PAYMENT_PROVIDER_UNAVAILABLE_CODE);
    expect(processed.order).toBeUndefined();

    const orders = await orderService.listBuyerOrders(buyerId, 1, 20);
    expect(orders.total).toBe(0);
    const product = await ProductModel.findById(productId).exec();
    expect(product?.quantity).toBe(10);
    expect(product?.soldQuantity).toBe(0);
  });

  it('does not consume inventory when a mock card is declined', async () => {
    const checkout = await checkoutService.createBuyNow(
      buyerId,
      productId,
      1,
      delivery,
      'idem-decline-boundary',
    );
    const init = await mockPaymentService.initialize(
      buyerId,
      checkout.id,
      'card',
      'idem-decline-boundary-pay',
    );
    const processed = await mockPaymentService.process(buyerId, init.payment.id, {
      ...card,
      cardNumber: '4000000000000002',
    });
    expect(processed.payment.status).toBe('failed');
    expect(processed.order).toBeUndefined();
    const orders = await orderService.listBuyerOrders(buyerId, 1, 20);
    expect(orders.total).toBe(0);
    const product = await ProductModel.findById(productId).exec();
    expect(product?.quantity).toBe(10);
    expect(product?.soldQuantity).toBe(0);
  });

  it('does not persist raw card number or CVV after a successful mock payment', async () => {
    const checkout = await checkoutService.createBuyNow(
      buyerId,
      productId,
      1,
      delivery,
      'idem-no-pan',
    );
    const init = await mockPaymentService.initialize(buyerId, checkout.id, 'card', 'idem-no-pan-pay');
    const processed = await mockPaymentService.process(buyerId, init.payment.id, card);
    expect(processed.payment.status).toBe('succeeded');
    expect(processed.payment.cardLast4).toBe('1111');

    const stored = await PaymentModel.findById(processed.payment.id).lean().exec();
    expect(stored).toBeTruthy();
    expect(stored).not.toHaveProperty('cardNumber');
    expect(stored).not.toHaveProperty('cvv');
    const raw = JSON.stringify(stored);
    expect(raw).not.toContain('4111111111111111');
    expect(raw).not.toMatch(/"cvv"/i);
  });
});
