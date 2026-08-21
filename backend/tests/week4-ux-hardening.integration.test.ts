import mongoose, { Types } from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { CartRepository } from '../src/modules/cart/cart.repository';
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
import { ProductService } from '../src/modules/products/product.service';
import { UserModel } from '../src/modules/users/user.model';
import '../src/modules/cart/cart.model';
import '../src/modules/checkout/checkout.model';
import '../src/modules/payments/payment.model';
import '../src/modules/orders/order.model';
import '../src/modules/chat/chat.model';

const buyerId = new Types.ObjectId().toString();
const sellerId = new Types.ObjectId().toString();
const otherSellerId = new Types.ObjectId().toString();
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
let productService: ProductService;
let checkoutService: CheckoutService;
let paymentService: PaymentService;
let orderService: OrderService;
let chatService: ChatService;
let productId: string;
let otherProductId: string;

async function seedUsers(): Promise<void> {
  await UserModel.create([
    {
      _id: new Types.ObjectId(buyerId),
      fullName: 'Buyer One',
      email: 'buyer@test.com',
      passwordHash: 'hash',
      role: 'buyer',
      status: 'ACTIVE',
      verifiedEmail: true,
    },
    {
      _id: new Types.ObjectId(sellerId),
      fullName: 'Seller One',
      email: 'seller@test.com',
      passwordHash: 'hash',
      role: 'seller',
      status: 'ACTIVE',
      verifiedEmail: true,
      sellerVerification: { status: 'verified' },
      profileImageUrl: '/uploads/seller.png',
    },
    {
      _id: new Types.ObjectId(otherSellerId),
      fullName: 'Seller Two',
      email: 'seller2@test.com',
      passwordHash: 'hash',
      role: 'seller',
      status: 'ACTIVE',
      verifiedEmail: true,
      sellerVerification: { status: 'verified' },
    },
  ]);
}

async function payForProduct(targetProductId: string, idem: string) {
  const checkout = await checkoutService.createBuyNow(
    buyerId,
    targetProductId,
    1,
    delivery,
    `idem-co-${idem}`,
  );
  const init = await paymentService.initialize(
    buyerId,
    checkout.id,
    'card',
    `idem-pay-${idem}`,
  );
  return paymentService.process(buyerId, init.payment.id, {
    method: 'card',
    cardNumber: '4111111111111111',
    expMonth: 12,
    expYear: 2030,
    cvv: '123',
    holderName: 'Buyer One',
  });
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
  await seedUsers();

  const product = await ProductModel.create({
    title: 'Seller One Phone',
    description: 'Owned by seller one',
    price: 150_000,
    category: 'electronics',
    condition: 'used',
    images: ['/uploads/test.jpg'],
    sellerId: new Types.ObjectId(sellerId),
    status: 'active',
    quantity: 10,
    soldQuantity: 0,
    tags: [],
    location: { type: 'Point', coordinates: [96.1951, 16.8409] },
  });
  productId = product._id.toString();

  const other = await ProductModel.create({
    title: 'Seller Two Laptop',
    description: 'Owned by seller two',
    price: 200_000,
    category: 'electronics',
    condition: 'used',
    images: ['/uploads/other.jpg'],
    sellerId: new Types.ObjectId(otherSellerId),
    status: 'active',
    quantity: 10,
    soldQuantity: 0,
    tags: [],
    location: { type: 'Point', coordinates: [96.1955, 16.8412] },
  });
  otherProductId = other._id.toString();
});

describe('Week 4 UX — chat identity & media', () => {
  it('enriches conversation with participant names/avatars and product context', async () => {
    const conversation = await chatService.openConversation(buyerId, { productId });
    expect(conversation.buyer?.fullName).toBe('Buyer One');
    expect(conversation.seller?.fullName).toBe('Seller One');
    expect(conversation.seller?.profileImageUrl).toContain('/uploads/seller.png');
    expect(conversation.product?.title).toBe('Seller One Phone');

    const fetched = await chatService.getConversation(buyerId, conversation.id);
    expect(fetched.seller?.fullName).toBe('Seller One');
  });

  it('supports text+image media messages with timestamps and enforces 3-image max', async () => {
    const conversation = await chatService.openConversation(buyerId, { productId });
    const text = await chatService.sendTextMessage(buyerId, conversation.id, 'Still available?');
    expect(text.createdAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);

    const media = await chatService.sendMediaMessage(buyerId, conversation.id, {
      text: 'Are these available in black?',
      imagePaths: ['/uploads/a.jpg', '/uploads/b.jpg'],
      clientMessageId: 'media-1',
    });
    expect(media.type).toBe('image');
    expect(media.text).toBe('Are these available in black?');
    expect(media.imagePaths).toHaveLength(2);
    expect(media.createdAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);

    await expect(
      chatService.sendMediaMessage(buyerId, conversation.id, {
        imagePaths: ['/uploads/1.jpg', '/uploads/2.jpg', '/uploads/3.jpg', '/uploads/4.jpg'],
      }),
    ).rejects.toMatchObject({ code: 'INVALID_IMAGE_COUNT' });

    await expect(
      chatService.sendMediaMessage(otherBuyerId, conversation.id, {
        imagePaths: ['/uploads/x.jpg'],
      }),
    ).rejects.toMatchObject({ code: 'CONVERSATION_NOT_FOUND' });
  });
});

describe('Week 4 UX — buyer cancel & delivered terminal', () => {
  it('allows buyer cancel before delivered and restores inventory', async () => {
    const paid = await payForProduct(productId, 'buyer-cancel');
    const orderId = paid.order!.id;
    expect((await ProductModel.findById(productId).exec())?.quantity).toBe(9);

    const cancelled = await orderService.cancelByBuyer(buyerId, orderId);
    expect(cancelled.status).toBe('cancelled');
    expect(cancelled.canBuyerCancel).toBe(false);
    expect((await ProductModel.findById(productId).exec())?.quantity).toBe(10);

    const again = await orderService.cancelByBuyer(buyerId, orderId);
    expect(again.status).toBe('cancelled');
  });

  it('blocks buyer cancel after delivered and blocks other buyers', async () => {
    const paid = await payForProduct(productId, 'delivered-lock');
    const orderId = paid.order!.id;
    await orderService.updateSellerStatus(sellerId, orderId, 'processing');
    await orderService.updateSellerStatus(sellerId, orderId, 'shipped');
    await orderService.updateSellerStatus(sellerId, orderId, 'delivered');

    await expect(orderService.cancelByBuyer(buyerId, orderId)).rejects.toMatchObject({
      code: 'ORDER_ALREADY_DELIVERED',
    });
    await expect(
      orderService.updateSellerStatus(sellerId, orderId, 'cancelled'),
    ).rejects.toMatchObject({ code: 'ORDER_LOCKED' });

    await expect(orderService.getForBuyer(otherBuyerId, orderId)).rejects.toMatchObject({
      code: 'ORDER_NOT_FOUND',
    });
    await expect(orderService.cancelByBuyer(otherBuyerId, orderId)).rejects.toMatchObject({
      code: 'ORDER_NOT_FOUND',
    });
  });

  it('does not let seller status overwrite a concurrent buyer cancellation', async () => {
    const paid = await payForProduct(productId, 'seller-race');
    const orderId = paid.order!.id;
    await orderService.updateSellerStatus(sellerId, orderId, 'processing');

    const cancelled = await orderService.cancelByBuyer(buyerId, orderId);
    expect(cancelled.status).toBe('cancelled');

    await expect(
      orderService.updateSellerStatus(sellerId, orderId, 'shipped'),
    ).rejects.toMatchObject({ code: 'ORDER_LOCKED' });

    const latest = await orderService.getForBuyer(buyerId, orderId);
    expect(latest.status).toBe('cancelled');
  });

  it('blocks buyer cancel while shipped and does not restore inventory', async () => {
    const paid = await payForProduct(productId, 'shipped-cancel');
    const orderId = paid.order!.id;
    await orderService.updateSellerStatus(sellerId, orderId, 'processing');
    await orderService.updateSellerStatus(sellerId, orderId, 'shipped');
    const qtyAfterShip = (await ProductModel.findById(productId).exec())?.quantity;
    const dto = await orderService.getForBuyer(buyerId, orderId);
    expect(dto.canBuyerCancel).toBe(false);
    await expect(orderService.cancelByBuyer(buyerId, orderId)).rejects.toMatchObject({
      code: 'ORDER_NOT_CANCELLABLE',
    });
    expect((await ProductModel.findById(productId).exec())?.quantity).toBe(qtyAfterShip);

    const paid2 = await payForProduct(otherProductId, 'delivered-hist');
    const order2 = paid2.order!.id;
    await orderService.updateSellerStatus(otherSellerId, order2, 'processing');
    await orderService.updateSellerStatus(otherSellerId, order2, 'shipped');
    await orderService.updateSellerStatus(otherSellerId, order2, 'delivered');

    const history = await orderService.listBuyerOrders(buyerId, 1, 20, 'delivered_history');
    expect(history.items.every((o) => o.status === 'delivered')).toBe(true);
    expect(history.items.some((o) => o.id === order2)).toBe(true);

    const receipt = await orderService.getReceiptForBuyer(buyerId, order2);
    expect(receipt.sellerName).toBe('Seller Two');
    expect(receipt.buyerName).toBe('Buyer One');
    expect(JSON.stringify(receipt)).not.toMatch(/4111111111111111/);
    expect(JSON.stringify(receipt)).not.toMatch(/cvv/i);
  });
});

describe('Week 4 UX — nearby self-exclusion', () => {
  it('excludes the authenticated seller own products from nearby', async () => {
    const asSeller = await productService.getNearbyProducts(
      { longitude: 96.1951, latitude: 16.8409, maxDistance: 50_000, limit: 20 },
      sellerId,
    );
    expect(asSeller.every((p) => p.seller.id !== sellerId && p.id !== productId)).toBe(true);
    expect(asSeller.some((p) => p.id === otherProductId)).toBe(true);

    const asBuyer = await productService.getNearbyProducts(
      { longitude: 96.1951, latitude: 16.8409, maxDistance: 50_000, limit: 20 },
      buyerId,
    );
    expect(asBuyer.some((p) => p.id === productId)).toBe(true);
    expect(asBuyer.some((p) => p.id === otherProductId)).toBe(true);

    const sellers = await productService.getNearbySellers(
      { longitude: 96.1951, latitude: 16.8409, maxDistance: 50_000, limit: 20 },
      sellerId,
    );
    expect(sellers.every((s) => s.id !== sellerId)).toBe(true);
  });
});
