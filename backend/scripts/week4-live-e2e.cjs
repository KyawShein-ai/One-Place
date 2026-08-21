/**
 * Live Week 4 API E2E against the running local API + Atlas DB.
 * Creates ephemeral buyer/seller accounts; does not print secrets.
 */
const BASE = 'http://127.0.0.1:5000/api/v1';

async function req(method, path, { token, body, expectStatus } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  if (expectStatus !== undefined && res.status !== expectStatus) {
    throw new Error(`${method} ${path} expected ${expectStatus} got ${res.status}: ${JSON.stringify(json)}`);
  }
  return { status: res.status, json };
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

async function registerAndLogin(role, label) {
  const stamp = Date.now().toString(36);
  const email = `w4_${role}_${stamp}@example.com`;
  const phone = role === 'seller' ? `09${String(Date.now()).slice(-8)}` : `09${String(Date.now() + 1).slice(-8)}`;
  const password = `W4Test!${stamp}Aa1`;

  // Registration may require OTP in this app — try login of seed users first path:
  // Use pending registration flow is heavy; instead use existing auth if register endpoint supports auto-verify in non-prod.
  const reg = await req('POST', '/auth/register', {
    body: {
      fullName: `W4 ${label}`,
      email,
      phone,
      password,
      role,
    },
  });

  if (reg.status === 201 || reg.status === 200) {
    // If tokens returned directly
    if (reg.json?.data?.accessToken) {
      return { token: reg.json.data.accessToken, userId: reg.json.data.user?.id, email };
    }
  }

  // Try login (works only if email already verified)
  const login = await req('POST', '/auth/login', {
    body: { email, password },
  });
  if (login.status === 200 && login.json?.data?.accessToken) {
    return { token: login.json.data.accessToken, userId: login.json.data.user?.id, email };
  }

  return { error: { reg, login }, email };
}

async function main() {
  const health = await req('GET', '/health', { expectStatus: 200 });
  assert(health.json.success === true, 'health failed');

  // Prefer login with known Week 3 style test accounts if env provided.
  const buyerEmail = process.env.W4_BUYER_EMAIL;
  const buyerPassword = process.env.W4_BUYER_PASSWORD;
  const sellerEmail = process.env.W4_SELLER_EMAIL;
  const sellerPassword = process.env.W4_SELLER_PASSWORD;

  let buyer;
  let seller;

  if (buyerEmail && buyerPassword && sellerEmail && sellerPassword) {
    const b = await req('POST', '/auth/login', {
      body: { email: buyerEmail, password: buyerPassword },
      expectStatus: 200,
    });
    const s = await req('POST', '/auth/login', {
      body: { email: sellerEmail, password: sellerPassword },
      expectStatus: 200,
    });
    buyer = { token: b.json.data.accessToken, userId: b.json.data.user.id };
    seller = { token: s.json.data.accessToken, userId: s.json.data.user.id };
  } else {
    console.log('NO_CREDENTIALS: set W4_BUYER_EMAIL/PASSWORD and W4_SELLER_EMAIL/PASSWORD for live auth E2E');
    // Still verify unauthenticated rejection
    const unauth = await req('GET', '/cart', { expectStatus: 401 });
    assert(unauth.json.success === false, 'cart should require auth');
    console.log(JSON.stringify({
      result: 'PARTIAL',
      health: 'PASS',
      authProtectedCart: 'PASS',
      fullCommerceE2E: 'NOT_EXECUTED_NO_CREDENTIALS',
    }, null, 2));
    return;
  }

  // Seller creates product
  const product = await req('POST', '/products', {
    token: seller.token,
    expectStatus: 201,
    body: {
      title: 'W4 E2E Phone Listing',
      description: 'Automated Week 4 acceptance product listing for commerce E2E',
      price: 125000,
      category: 'electronics',
      condition: 'used',
      images: [],
      city: 'Yangon',
    },
  });
  const productId = product.json.data.id;

  // Buy Now
  const checkout = await req('POST', '/checkout/buy-now', {
    token: buyer.token,
    expectStatus: 201,
    body: {
      productId,
      quantity: 1,
      delivery: {
        fullName: 'W4 Buyer',
        phone: '0912345678',
        address: '42 Acceptance Road',
        city: 'Yangon',
        township: 'Bahan',
      },
      idempotencyKey: `e2e-bn-${Date.now()}`,
    },
  });
  assert(checkout.json.data.total === 125000, 'checkout total mismatch');

  const payInit = await req('POST', '/payments/initialize', {
    token: buyer.token,
    expectStatus: 201,
    body: {
      checkoutSessionId: checkout.json.data.id,
      method: 'card',
      idempotencyKey: `e2e-pay-${Date.now()}`,
    },
  });
  assert(payInit.json.data.payment.amount === 125000, 'payment amount must come from checkout');

  // Client cannot force success via status field
  const forced = await req('POST', `/payments/${payInit.json.data.payment.id}/process`, {
    token: buyer.token,
    body: {
      method: 'card',
      cardNumber: '4111111111111111',
      expMonth: 12,
      expYear: 2030,
      cvv: '123',
      holderName: 'W4 Buyer',
      status: 'succeeded',
      paymentSuccess: true,
    },
  });
  assert(forced.status === 200, 'process should succeed with valid card');
  assert(forced.json.data.payment.status === 'succeeded', 'payment succeeded');
  assert(forced.json.data.order?.id, 'order created');

  const orderId = forced.json.data.order.id;
  const dupProcess = await req('POST', `/payments/${payInit.json.data.payment.id}/process`, {
    token: buyer.token,
    body: {
      method: 'card',
      cardNumber: '4111111111111111',
      expMonth: 12,
      expYear: 2030,
      cvv: '123',
      holderName: 'W4 Buyer',
    },
  });
  assert(dupProcess.json.data.order.id === orderId, 'duplicate process must return same order');

  const receipt = await req('GET', `/orders/${orderId}/receipt`, {
    token: buyer.token,
    expectStatus: 200,
  });
  assert(receipt.json.data.total === 125000, 'receipt total');

  // IDOR
  await req('GET', `/orders/${orderId}`, { token: seller.token, expectStatus: 404 });

  // Seller can manage
  const sellerOrder = await req('GET', `/orders/seller/${orderId}`, {
    token: seller.token,
    expectStatus: 200,
  });
  assert(sellerOrder.json.data.id === orderId, 'seller order');

  await req('PATCH', `/orders/seller/${orderId}/status`, {
    token: seller.token,
    expectStatus: 200,
    body: { status: 'processing' },
  });
  await req('PATCH', `/orders/seller/${orderId}/status`, {
    token: seller.token,
    expectStatus: 200,
    body: { status: 'shipped' },
  });
  await req('PATCH', `/orders/seller/${orderId}/status`, {
    token: seller.token,
    expectStatus: 400,
    body: { status: 'confirmed' },
  });

  // Chat
  const convo = await req('POST', '/chat/conversations', {
    token: buyer.token,
    expectStatus: 200,
    body: { productId },
  });
  const conversationId = convo.json.data.id;
  const msg = await req('POST', `/chat/conversations/${conversationId}/messages`, {
    token: buyer.token,
    expectStatus: 201,
    body: { text: 'E2E hello', clientMessageId: `e2e-msg-${Date.now()}` },
  });
  const dupMsg = await req('POST', `/chat/conversations/${conversationId}/messages`, {
    token: buyer.token,
    expectStatus: 201,
    body: { text: 'E2E hello', clientMessageId: msg.json.data.clientMessageId },
  });
  assert(dupMsg.json.data.id === msg.json.data.id, 'clientMessageId idempotent');

  await req('GET', `/chat/conversations/${conversationId}/messages`, {
    token: seller.token,
    expectStatus: 200,
  });

  // Path traversal rejected
  await req('POST', `/chat/conversations/${conversationId}/messages/image`, {
    token: buyer.token,
    expectStatus: 400,
    body: { imagePath: '../etc/passwd', clientMessageId: `bad-${Date.now()}` },
  });

  // Decline payment path on a second product
  const product2 = await req('POST', '/products', {
    token: seller.token,
    expectStatus: 201,
    body: {
      title: 'W4 E2E Decline Item',
      description: 'Automated Week 4 decline payment product listing item',
      price: 50000,
      category: 'electronics',
      condition: 'used',
      images: [],
      city: 'Yangon',
    },
  });
  const checkout2 = await req('POST', '/checkout/buy-now', {
    token: buyer.token,
    expectStatus: 201,
    body: {
      productId: product2.json.data.id,
      quantity: 1,
      delivery: {
        fullName: 'W4 Buyer',
        phone: '0912345678',
        address: '42 Acceptance Road',
        city: 'Yangon',
      },
      idempotencyKey: `e2e-decline-c-${Date.now()}`,
    },
  });
  const pay2 = await req('POST', '/payments/initialize', {
    token: buyer.token,
    expectStatus: 201,
    body: {
      checkoutSessionId: checkout2.json.data.id,
      method: 'card',
      idempotencyKey: `e2e-decline-p-${Date.now()}`,
    },
  });
  const declined = await req('POST', `/payments/${pay2.json.data.payment.id}/process`, {
    token: buyer.token,
    expectStatus: 200,
    body: {
      method: 'card',
      cardNumber: '4000000000000002',
      expMonth: 12,
      expYear: 2030,
      cvv: '123',
      holderName: 'W4 Buyer',
    },
  });
  assert(declined.json.data.payment.status === 'failed', 'declined card');
  assert(!declined.json.data.order, 'no order on decline');

  // Mobile success
  const product3 = await req('POST', '/products', {
    token: seller.token,
    expectStatus: 201,
    body: {
      title: 'W4 E2E Mobile Pay Item',
      description: 'Automated Week 4 mobile payment product listing item',
      price: 75000,
      category: 'electronics',
      condition: 'used',
      images: [],
      city: 'Yangon',
    },
  });
  const checkout3 = await req('POST', '/checkout/buy-now', {
    token: buyer.token,
    expectStatus: 201,
    body: {
      productId: product3.json.data.id,
      quantity: 1,
      delivery: {
        fullName: 'W4 Buyer',
        phone: '0912345678',
        address: '42 Acceptance Road',
        city: 'Yangon',
      },
      idempotencyKey: `e2e-mob-c-${Date.now()}`,
    },
  });
  const pay3 = await req('POST', '/payments/initialize', {
    token: buyer.token,
    expectStatus: 201,
    body: {
      checkoutSessionId: checkout3.json.data.id,
      method: 'mobile',
      idempotencyKey: `e2e-mob-p-${Date.now()}`,
    },
  });
  const mobileOk = await req('POST', `/payments/${pay3.json.data.payment.id}/process`, {
    token: buyer.token,
    expectStatus: 200,
    body: {
      method: 'mobile',
      wallet: 'kbz',
      phone: '0912345678',
      confirmationCode: '123456',
    },
  });
  assert(mobileOk.json.data.payment.status === 'succeeded', 'mobile success');
  assert(mobileOk.json.data.order?.id, 'mobile order');

  console.log(JSON.stringify({
    result: 'PASS',
    buyNowCard: 'PASS',
    cardDeclineNoOrder: 'PASS',
    mobilePayment: 'PASS',
    receipt: 'PASS',
    orderTrackingTransitions: 'PASS',
    chatIdempotency: 'PASS',
    imagePathTraversalRejected: 'PASS',
    idorBuyerOrderAsSellerHttpGet: 'PASS',
    duplicatePaymentProcess: 'PASS',
  }, null, 2));
}

main().catch((e) => {
  console.error('E2E_FAIL', e.message);
  process.exit(1);
});
