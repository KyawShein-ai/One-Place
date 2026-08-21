import mongoose, { Types } from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { CartRepository } from '../src/modules/cart/cart.repository';
import { CartService } from '../src/modules/cart/cart.service';
import { CheckoutRepository } from '../src/modules/checkout/checkout.repository';
import { CheckoutService } from '../src/modules/checkout/checkout.service';
import { ChatRepository } from '../src/modules/chat/chat.repository';
import { ChatService } from '../src/modules/chat/chat.service';
import { OrderRepository } from '../src/modules/orders/order.repository';
import { OrderService } from '../src/modules/orders/order.service';
import { PaymentRepository } from '../src/modules/payments/payment.repository';
import { PaymentService } from '../src/modules/payments/payment.service';
import { MockPaymentProvider } from '../src/modules/payments/providers/mock-payment.provider';
import { ProductModel } from '../src/modules/products/product.model';
import { ProductRepository } from '../src/modules/products/product.repository';
import '../src/modules/cart/cart.model';
import '../src/modules/checkout/checkout.model';
import '../src/modules/payments/payment.model';
import '../src/modules/orders/order.model';
import '../src/modules/chat/chat.model';
import '../src/modules/users/user.model';

const buyerId = new Types.ObjectId().toString();
const sellerId = new Types.ObjectId().toString();
const otherBuyerId = new Types.ObjectId().toString();

const delivery = {
  fullName: 'Buyer One',
  phone: '0911111111',
  address: '123 Test Street',
  city: 'Yangon',
  township: 'Bahan',
};

let mongo: MongoMemoryServer;
let productRepository: ProductRepository;
let cartService: CartService;
let checkoutService: CheckoutService;
let paymentService: PaymentService;
let orderService: OrderService;
let chatService: ChatService;
let productId: string;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  productRepository = new ProductRepository();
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
  chatService = new ChatService(new ChatRepository(), productRepository, orderRepository);
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});

beforeEach(async () => {
  const collections = await mongoose.connection.db!.collections();
  await Promise.all(collections.map((c) => c.deleteMany({})));

  const product = await ProductModel.create({
    title: 'Week4 Test Phone',
    description: 'A phone used for Week 4 commerce tests',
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

describe('Week 4 commerce flow', () => {
  it('rejects buying own product', async () => {
    await expect(
      cartService.addItem(sellerId, productId, 1),
    ).rejects.toMatchObject({ code: 'CANNOT_BUY_OWN_PRODUCT' });
  });

  it('adds to cart with server-side pricing and checks out', async () => {
    const cart = await cartService.addItem(buyerId, productId, 2);
    expect(cart.items).toHaveLength(1);
    expect(cart.subtotal).toBe(300_000);

    const checkout = await checkoutService.createFromCart(buyerId, delivery, 'idem-cart-1');
    expect(checkout.total).toBe(300_000);
    expect(checkout.sellerId).toBe(sellerId);
    expect(checkout.items[0].unitPrice).toBe(150_000);
  });

  it('ignores client-side price by re-reading product price on buy-now', async () => {
    const checkout = await checkoutService.createBuyNow(
      buyerId,
      productId,
      1,
      delivery,
      'idem-buynow-1',
    );
    expect(checkout.total).toBe(150_000);
  });

  it('completes payment and creates a single order (idempotent)', async () => {
    const checkout = await checkoutService.createBuyNow(
      buyerId,
      productId,
      1,
      delivery,
      'idem-pay-checkout',
    );

    const init = await paymentService.initialize(
      buyerId,
      checkout.id,
      'card',
      'idem-pay-init',
    );
    expect(init.payment.status).toBe('pending');
    expect(init.payment.amount).toBe(150_000);

    const processed = await paymentService.process(buyerId, init.payment.id, {
      method: 'card',
      cardNumber: '4111111111111111',
      expMonth: 12,
      expYear: 2030,
      cvv: '123',
      holderName: 'Buyer One',
    });
    expect(processed.payment.status).toBe('succeeded');
    expect(processed.order?.orderNumber).toBeTruthy();

    const again = await paymentService.process(buyerId, init.payment.id, {
      method: 'card',
      cardNumber: '4111111111111111',
      expMonth: 12,
      expYear: 2030,
      cvv: '123',
      holderName: 'Buyer One',
    });
    expect(again.order?.id).toBe(processed.order?.id);

    const product = await ProductModel.findById(productId).exec();
    expect(product?.status).toBe('active');
    expect(product?.quantity).toBe(9);
    expect(product?.soldQuantity).toBe(1);

    const orders = await orderService.listBuyerOrders(buyerId, 1, 20);
    expect(orders.total).toBe(1);
    expect(orders.items[0].paymentStatus).toBe('succeeded');

    const sellerOrders = await orderService.listSellerOrders(sellerId, 1, 20);
    expect(sellerOrders.total).toBe(1);

    await expect(orderService.getForBuyer(otherBuyerId, orders.items[0].id)).rejects.toMatchObject({
      code: 'ORDER_NOT_FOUND',
    });
  });

  it('does not create an order when card is declined', async () => {
    const checkout = await checkoutService.createBuyNow(
      buyerId,
      productId,
      1,
      delivery,
      'idem-decline',
    );
    const init = await paymentService.initialize(
      buyerId,
      checkout.id,
      'card',
      'idem-decline-pay',
    );
    const processed = await paymentService.process(buyerId, init.payment.id, {
      method: 'card',
      cardNumber: '4000000000000002',
      expMonth: 12,
      expYear: 2030,
      cvv: '123',
      holderName: 'Buyer One',
    });
    expect(processed.payment.status).toBe('failed');
    expect(processed.order).toBeUndefined();
    const orders = await orderService.listBuyerOrders(buyerId, 1, 20);
    expect(orders.total).toBe(0);
  });

  it('allows seller status transitions and blocks buyers from seller list leakage', async () => {
    const checkout = await checkoutService.createBuyNow(
      buyerId,
      productId,
      1,
      delivery,
      'idem-status',
    );
    const init = await paymentService.initialize(
      buyerId,
      checkout.id,
      'mobile',
      'idem-status-pay',
    );
    const processed = await paymentService.process(buyerId, init.payment.id, {
      method: 'mobile',
      wallet: 'wave',
      phone: '0999999999',
      confirmationCode: '123456',
    });
    const orderId = processed.order!.id;

    const updated = await orderService.updateSellerStatus(sellerId, orderId, 'processing');
    expect(updated.status).toBe('processing');

    await expect(
      orderService.updateSellerStatus(sellerId, orderId, 'delivered'),
    ).rejects.toMatchObject({ code: 'INVALID_STATUS_TRANSITION' });

    const shipped = await orderService.updateSellerStatus(sellerId, orderId, 'shipped');
    expect(shipped.status).toBe('shipped');
    const delivered = await orderService.updateSellerStatus(sellerId, orderId, 'delivered');
    expect(delivered.tracking.find((t) => t.key === 'delivered')?.completed).toBe(true);

    await expect(orderService.updateSellerStatus(otherBuyerId, orderId, 'processing')).rejects.toMatchObject({
      code: 'ORDER_NOT_FOUND',
    });
  });
});

describe('Week 4 chat', () => {
  it('opens buyer-seller conversation and supports idempotent messages', async () => {
    const conversation = await chatService.openConversation(buyerId, { productId });
    expect(conversation.buyerId).toBe(buyerId);
    expect(conversation.sellerId).toBe(sellerId);

    const first = await chatService.sendTextMessage(
      buyerId,
      conversation.id,
      'Is this available?',
      'client-msg-1',
    );
    const dup = await chatService.sendTextMessage(
      buyerId,
      conversation.id,
      'Is this available?',
      'client-msg-1',
    );
    expect(dup.id).toBe(first.id);

    await expect(
      chatService.listMessages(otherBuyerId, conversation.id, { limit: 20 }),
    ).rejects.toMatchObject({ code: 'CONVERSATION_NOT_FOUND' });

    const image = await chatService.sendImageMessage(
      sellerId,
      conversation.id,
      '/uploads/2026-03/chat.jpg',
      'client-img-1',
    );
    expect(image.type).toBe('image');

    await expect(
      chatService.sendImageMessage(sellerId, conversation.id, '../etc/passwd', 'bad'),
    ).rejects.toMatchObject({ code: 'INVALID_IMAGE_PATH' });
  });
});

describe('Week 4 payment hardening', () => {
  it('restocks product when seller cancels a confirmed order', async () => {
    const checkout = await checkoutService.createBuyNow(
      buyerId,
      productId,
      1,
      delivery,
      'idem-cancel-restock',
    );
    const init = await paymentService.initialize(
      buyerId,
      checkout.id,
      'card',
      'idem-cancel-restock-pay',
    );
    const processed = await paymentService.process(buyerId, init.payment.id, {
      method: 'card',
      cardNumber: '4111111111111111',
      expMonth: 12,
      expYear: 2030,
      cvv: '123',
      holderName: 'Buyer One',
    });
    expect(processed.payment.status).toBe('succeeded');
    expect((await ProductModel.findById(productId).exec())?.quantity).toBe(9);

    await orderService.updateSellerStatus(sellerId, processed.order!.id, 'cancelled');
    const restored = await ProductModel.findById(productId).exec();
    expect(restored?.status).toBe('active');
    expect(restored?.quantity).toBe(10);
  });

  it('rejects cancel once payment has succeeded', async () => {
    const checkout = await checkoutService.createBuyNow(
      buyerId,
      productId,
      1,
      delivery,
      'idem-cancel-race',
    );
    const init = await paymentService.initialize(
      buyerId,
      checkout.id,
      'card',
      'idem-cancel-race-pay',
    );
    const processed = await paymentService.process(buyerId, init.payment.id, {
      method: 'card',
      cardNumber: '4111111111111111',
      expMonth: 12,
      expYear: 2030,
      cvv: '123',
      holderName: 'Buyer One',
    });
    expect(processed.payment.status).toBe('succeeded');
    await expect(paymentService.cancel(buyerId, init.payment.id)).rejects.toMatchObject({
      code: 'ALREADY_PAID',
    });
  });
});
