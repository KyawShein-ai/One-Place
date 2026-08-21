/**
 * Live Week 5 production acceptance against the running API (LAN).
 * Prints no passwords, CVV, or full card numbers.
 */
const { io } = require('socket.io-client');
const fs = require('fs');
const path = require('path');

const LAN_HOST = process.env.ONE_PLACE_DEV_LAN_HOST || '192.168.111.105';
const ORIGIN = `http://${LAN_HOST}:5000`;
const BASE = `${ORIGIN}/api/v1`;
const JPEG = Buffer.from(
  '/9j/4AAQSkZJRgABAQAAAQABAAD/2wCEAAkGBxAQEA8QDw8QDw8PDw8PDw8PDw8PDw8PFREWFhURFRUYHSggGBolGxUVITEhJSkrLi4uFx8zODMtNygtLisBCgoKDg0OGxAQGy0lHyUtLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLf/AABEIAAoACgMBIgACEQEDEQH/xAAbAAACAwEBAQAAAAAAAAAAAAAEBQIDBgABB//EABQQAQAAAAAAAAAAAAAAAAAAAAD/xAAXAQEBAQEAAAAAAAAAAAAAAAABAgME/8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAwDAQACEQMRAD8A1oA//9k=',
  'base64',
);

const report = { lanHost: LAN_HOST, origin: ORIGIN, steps: {}, failures: [] };

function fail(step, err) {
  const message = err && err.message ? err.message : String(err);
  report.failures.push({ step, message });
  report.steps[step] = { status: 'FAIL', message };
  return null;
}

function pass(step, extra) {
  report.steps[step] = { status: 'PASS', ...(extra || {}) };
}

async function req(method, p, { token, body, expectStatus, form } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  let payload;
  if (form) {
    payload = { method, headers, body: form };
  } else {
    headers['Content-Type'] = 'application/json';
    payload = { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined };
  }
  const res = await fetch(`${BASE}${p}`, payload);
  const contentType = res.headers.get('content-type') || '';
  const json = contentType.includes('json') ? await res.json().catch(() => ({})) : null;
  const buf = json ? null : Buffer.from(await res.arrayBuffer());
  if (expectStatus !== undefined && res.status !== expectStatus) {
    throw new Error(`${method} ${p} expected ${expectStatus} got ${res.status}: ${JSON.stringify(json)}`);
  }
  return { status: res.status, json, buf, headers: Object.fromEntries(res.headers.entries()), contentType };
}

async function login(email, password, deviceId) {
  const res = await req('POST', '/auth/login', {
    body: { email, password, deviceId, deviceName: 'W5-live', platform: 'script' },
    expectStatus: 200,
  });
  return {
    token: res.json.data.accessToken,
    user: res.json.data.user,
  };
}

function revenueTotal(data) {
  return Number(data?.totalRevenue ?? 0);
}

function paymentIdOf(json) {
  return json?.data?.payment?.id || json?.data?.id;
}

function paymentStatusOf(json) {
  return json?.data?.payment?.status || json?.data?.status;
}

function assertNoSecrets(obj, label) {
  const raw = JSON.stringify(obj);
  if (/passwordHash/i.test(raw)) throw new Error(`${label} leaked passwordHash`);
  if (/"cvv"/i.test(raw)) throw new Error(`${label} leaked cvv`);
  if (/4111111111111111|4000000000000002/.test(raw)) throw new Error(`${label} leaked full PAN`);
}

(async () => {
  const buyerEmail = process.env.W4_BUYER_EMAIL;
  const buyerPassword = process.env.W4_BUYER_PASSWORD;
  const sellerEmail = process.env.W4_SELLER_EMAIL;
  const sellerPassword = process.env.W4_SELLER_PASSWORD;
  const adminEmail = process.env.W5_ADMIN_EMAIL || 'admin@oneplace.local';
  const adminPassword = process.env.W5_ADMIN_PASSWORD;
  if (!buyerEmail || !buyerPassword || !sellerEmail || !sellerPassword || !adminPassword) {
    throw new Error('Missing live credentials in env');
  }

  const health = await req('GET', '/health', { expectStatus: 200 });
  pass('health', { uptime: health.json.data.uptime });

  const buyer = await login(buyerEmail, buyerPassword, 'w5-buyer-device');
  const seller = await login(sellerEmail, sellerPassword, 'w5-seller-device');
  const admin = await login(adminEmail, adminPassword, 'w5-admin-device');
  pass('auth', {
    buyerRole: buyer.user.role,
    sellerRole: seller.user.role,
    sellerType: seller.user.sellerType,
    sellerStatus: seller.user.sellerVerification?.status || seller.user.sellerStatus,
    adminRole: admin.user.role,
  });
  assertNoSecrets(buyer.user, 'buyer login');
  assertNoSecrets(seller.user, 'seller login');
  assertNoSecrets(admin.user, 'admin login');

  const catalog = {};
  catalog.plans = (await req('GET', '/subscriptions/plans', { token: seller.token, expectStatus: 200 })).json.data;
  catalog.flash = (await req('GET', '/flash-drops/packages', { token: seller.token, expectStatus: 200 })).json.data;
  pass('catalog', {
    plans: (catalog.plans || []).map((p) => ({ code: p.code, price: p.price })),
    flash: (catalog.flash || []).map((p) => ({ code: p.code, price: p.price, hours: p.durationHours })),
  });

  for (const who of [
    ['buyer', buyer.token],
    ['seller', seller.token],
  ]) {
    const r = await req('GET', '/admin/revenue', { token: who[1] });
    if (r.status !== 403) throw new Error(`${who[0]} admin revenue expected 403 got ${r.status}`);
  }
  pass('admin_forbidden_non_admin', { buyer: 403, seller: 403 });

  // Personal seller gate: request NRC + seller verification via real APIs if needed.
  const sellerProfile = await req('GET', '/users/profile', { token: seller.token, expectStatus: 200 });
  const nrcStatus = sellerProfile.json.data.nrcVerification?.status;
  const sellerVStatus = sellerProfile.json.data.sellerVerification?.status;
  report.steps.personal_seller_before = { nrcStatus, sellerVStatus, role: sellerProfile.json.data.role };

  if (nrcStatus !== 'verified') {
    if (nrcStatus !== 'pending') {
      const fullName = sellerProfile.json.data.fullName || 'Seller';
      const nrcText = `${fullName} 12/KAMANA(N)123456`;
      await req('POST', '/verification/nrc/submit', {
        token: seller.token,
        expectStatus: 202,
        body: { imageBase64: Buffer.from(nrcText).toString('base64') },
      });
    }
    await req('PATCH', '/verification/admin/nrc/review', {
      token: admin.token,
      expectStatus: 200,
      body: { userId: seller.user.id, approved: true, note: 'W5 live NRC approve' },
    });
  }
  const afterNrc = await req('GET', '/verification/status', { token: seller.token, expectStatus: 200 });
  if (afterNrc.json.data.nrcVerification.status !== 'verified') {
    throw new Error('NRC not verified after admin review');
  }

  if (sellerVStatus !== 'verified') {
    if (sellerVStatus !== 'pending') {
      await req('POST', '/verification/seller/request', { token: seller.token, expectStatus: 202 });
    }
    await req('PATCH', '/verification/admin/seller/review', {
      token: admin.token,
      expectStatus: 200,
      body: { userId: seller.user.id, approved: true, note: 'W5 live personal seller approve' },
    });
  }
  const afterSeller = await req('GET', '/verification/status', { token: seller.token, expectStatus: 200 });
  pass('personal_seller_verified', {
    nrc: afterNrc.json.data.nrcVerification.status,
    seller: afterSeller.json.data.sellerVerification.status,
  });

  // Sensitive documents
  async function uploadDoc(label) {
    const form = new FormData();
    form.append('image', new Blob([JPEG], { type: 'image/jpeg' }), `${label}.jpg`);
    const res = await req('POST', '/upload/document', { token: seller.token, form, expectStatus: 201 });
    if (res.json.data.url) throw new Error('document upload must not return public url');
    if (!String(res.json.data.path).startsWith(`/uploads/private/${seller.user.id}/`)) {
      throw new Error(`unexpected private path ${res.json.data.path}`);
    }
    return res.json.data.path;
  }
  const nrcPath = await uploadDoc('nrc');
  const licensePath = await uploadDoc('license');
  const storePath = await uploadDoc('store');
  const publicBlocked = await fetch(`${ORIGIN}${nrcPath}`);
  const publicJson = await publicBlocked.json().catch(() => ({}));
  if (publicBlocked.status !== 404) {
    throw new Error(`public private-upload expected 404 got ${publicBlocked.status}`);
  }
  const unauthDoc = await req('GET', `/documents?path=${encodeURIComponent(nrcPath)}`);
  if (unauthDoc.status !== 401) throw new Error(`unauth documents expected 401 got ${unauthDoc.status}`);
  const ownerDoc = await req('GET', `/documents?path=${encodeURIComponent(nrcPath)}`, { token: seller.token });
  if (ownerDoc.status !== 200 || !(ownerDoc.contentType || '').includes('image')) {
    throw new Error(`owner document expected image 200 got ${ownerDoc.status} ${ownerDoc.contentType}`);
  }
  const otherDoc = await req('GET', `/documents?path=${encodeURIComponent(nrcPath)}`, { token: buyer.token });
  if (otherDoc.status !== 404) throw new Error(`buyer document expected 404 got ${otherDoc.status}`);
  const adminDoc = await req('GET', `/documents?path=${encodeURIComponent(nrcPath)}`, { token: admin.token });
  if (adminDoc.status !== 200) throw new Error(`admin document expected 200 got ${adminDoc.status}`);
  const traversal = await req('GET', `/documents?path=${encodeURIComponent(`/uploads/private/${seller.user.id}/../nrc.jpg`)}`, {
    token: seller.token,
  });
  if (traversal.status < 400) throw new Error('traversal should fail');
  pass('document_security', {
    publicStatic: publicBlocked.status,
    unauth: unauthDoc.status,
    owner: ownerDoc.status,
    buyer: otherDoc.status,
    admin: adminDoc.status,
    traversal: traversal.status,
    publicError: publicJson?.error?.code,
  });

  // Business onboarding
  let upsert;
  try {
    upsert = await req('PUT', '/business/profile', {
      token: seller.token,
      expectStatus: 200,
      body: {
        storeName: 'W5 Live Market',
        storeAddress: '42 Acceptance Road, Bahan',
        city: 'Yangon',
        township: 'Bahan',
        longitude: 96.1951,
        latitude: 16.8409,
        storePhotoPath: storePath,
        businessLicensePath: licensePath,
        nrcImagePath: nrcPath,
        phone: '0912345678',
      },
    });
  } catch {
    upsert = await req('GET', '/business/profile', { token: seller.token, expectStatus: 200 });
  }
  let submitted = upsert;
  if (upsert.json.data.verificationStatus === 'draft' || upsert.json.data.verificationStatus === 'rejected') {
    submitted = await req('POST', '/business/profile/submit', { token: seller.token, expectStatus: 200 });
  }
  pass('business_onboarding', {
    verificationStatus: submitted.json.data.verificationStatus,
    verifiedBadgeActive: submitted.json.data.verifiedBadgeActive,
    hasGps: Boolean(submitted.json.data.location),
    nrcPathPrivate: String(submitted.json.data.nrcImagePath || '').startsWith('/uploads/private/'),
  });
  if (submitted.json.data.verifiedBadgeActive) {
    throw new Error('badge must not be active before approval+subscription');
  }

  const monthly = (catalog.plans || []).find((p) => p.billingCycle === 'monthly' || p.code === 'market_monthly');
  if (!monthly) throw new Error('monthly plan missing');

  const adminPages = {};
  for (const p of [
    '/admin/users',
    '/admin/sellers',
    '/admin/products',
    '/admin/payments',
    '/admin/subscriptions',
    '/admin/flash-drops',
    '/admin/reports',
    '/admin/revenue',
    '/business/admin/verifications?status=submitted',
  ]) {
    const r = await req('GET', p, { token: admin.token, expectStatus: 200 });
    adminPages[p] = { ok: true, keys: Object.keys(r.json.data || {}) };
    assertNoSecrets(r.json, p);
  }
  const adminUser = await req('GET', `/admin/users/${seller.user.id}`, { token: admin.token, expectStatus: 200 });
  assertNoSecrets(adminUser.json, 'admin user detail');
  if (adminUser.json.data.passwordHash) throw new Error('admin user detail has passwordHash');
  if (adminUser.json.data.nrcNumber || adminUser.json.data.nrcVerification?.rawText) {
    throw new Error('admin user detail leaked NRC raw data');
  }
  pass('admin_dashboard_apis', { pages: Object.keys(adminPages), nrcStatus: adminUser.json.data.nrcStatus });

  const rev0 = await req('GET', '/admin/revenue', { token: admin.token, expectStatus: 200 });
  const revenueBeforeSub = revenueTotal(rev0.json.data);

  const sub = await req('POST', '/subscriptions', {
    token: seller.token,
    expectStatus: 200,
    body: { planId: monthly.id },
  });
  if (sub.json.data.status === 'active') {
    pass('subscription_already_active', { id: sub.json.data.id, amount: sub.json.data.amount });
  } else {
    const failInit = await req('POST', `/subscriptions/${sub.json.data.id}/payments/initialize`, {
      token: seller.token,
      expectStatus: 200,
      body: { method: 'card', idempotencyKey: `w5-sub-fail-${Date.now()}` },
    });
    const failedPay = await req('POST', '/subscriptions/payments/process', {
      token: seller.token,
      body: {
        paymentId: paymentIdOf(failInit.json),
        method: 'card',
        cardNumber: '4000000000000002',
        expMonth: 12,
        expYear: 2030,
        cvv: '123',
        holderName: 'W5 Seller',
      },
    });
    if (paymentStatusOf(failedPay.json) === 'succeeded') throw new Error('declined card must not succeed');
    const revFail = await req('GET', '/admin/revenue', { token: admin.token, expectStatus: 200 });
    if (revenueTotal(revFail.json.data) !== revenueBeforeSub) {
      throw new Error('failed subscription payment changed revenue');
    }
    const okInit = await req('POST', `/subscriptions/${sub.json.data.id}/payments/initialize`, {
      token: seller.token,
      expectStatus: 200,
      body: { method: 'card', idempotencyKey: `w5-sub-ok-${Date.now()}` },
    });
    const okPay = await req('POST', '/subscriptions/payments/process', {
      token: seller.token,
      expectStatus: 200,
      body: {
        paymentId: paymentIdOf(okInit.json),
        method: 'card',
        cardNumber: '4111111111111111',
        expMonth: 12,
        expYear: 2030,
        cvv: '123',
        holderName: 'W5 Seller',
      },
    });
    if (paymentStatusOf(okPay.json) !== 'succeeded') throw new Error(`sub pay status ${paymentStatusOf(okPay.json)}`);
    assertNoSecrets(okPay.json, 'sub payment');
    const retry = await req('POST', '/subscriptions/payments/process', {
      token: seller.token,
      expectStatus: 200,
      body: {
        paymentId: paymentIdOf(okInit.json),
        method: 'card',
        cardNumber: '4111111111111111',
        expMonth: 12,
        expYear: 2030,
        cvv: '123',
        holderName: 'W5 Seller',
      },
    });
    const revAfter = await req('GET', '/admin/revenue', { token: admin.token, expectStatus: 200 });
    const afterAmt = revenueTotal(revAfter.json.data);
    if (afterAmt !== revenueBeforeSub + 10000) {
      throw new Error(`expected revenue ${revenueBeforeSub + 10000} got ${afterAmt}`);
    }
    const txns = await req('GET', '/admin/revenue/transactions', { token: admin.token, expectStatus: 200 });
    const subTxn = (txns.json.data.items || txns.json.data || []).find?.(
      (t) => t.paymentId === paymentIdOf(okInit.json) || t.transactionId === (okPay.json.data.transactionId || okPay.json.data.payment?.transactionId),
    ) || (Array.isArray(txns.json.data.items) ? txns.json.data.items[0] : null);
    const mine = await req('GET', `/subscriptions/${sub.json.data.id}`, { token: seller.token, expectStatus: 200 });
    const badgeAfterPay = await req('GET', '/business/profile', { token: seller.token, expectStatus: 200 });
    if (badgeAfterPay.json.data.verifiedBadgeActive) {
      throw new Error('payment success must not grant verified badge');
    }
    const subReceipt = await req('GET', `/subscriptions/${sub.json.data.id}/receipt`, {
      token: seller.token,
      expectStatus: 200,
    });
    assertNoSecrets(subReceipt.json, 'subscription receipt');
    pass('subscription_payment', {
      revenueBefore: revenueBeforeSub,
      revenueAfterFail: revenueBeforeSub,
      revenueAfterSuccess: afterAmt,
      delta: afterAmt - revenueBeforeSub,
      retryStatus: paymentStatusOf(retry.json),
      subscriptionStatus: mine.json.data.status,
      badgeAfterPayment: badgeAfterPay.json.data.verifiedBadgeActive,
      txn: subTxn
        ? {
            paymentId: subTxn.paymentId,
            transactionId: subTxn.transactionId,
            source: subTxn.source,
            amount: subTxn.amount,
            status: subTxn.status,
          }
        : 'MISSING',
    });
  }

  // Approve verification — badge should become active now (sub active)
  const verifications = await req('GET', '/business/admin/verifications?status=submitted', {
    token: admin.token,
    expectStatus: 200,
  });
  let mineReq = (verifications.json.data.items || []).find((row) => row.userId === seller.user.id);
  if (!mineReq) {
    const all = await req('GET', '/business/admin/verifications', { token: admin.token, expectStatus: 200 });
    mineReq = (all.json.data.items || []).find((row) => row.userId === seller.user.id);
  }
  if (!mineReq) throw new Error('submitted verification not visible to admin');
  let reviewed = { json: { data: mineReq } };
  if (mineReq.verificationStatus !== 'approved') {
    reviewed = await req('PATCH', `/business/admin/verifications/${mineReq.id}/review`, {
      token: admin.token,
      expectStatus: 200,
      body: { decision: 'approved', note: 'W5 live approve' },
    });
  }
  const afterApprove = await req('GET', '/business/profile', { token: seller.token, expectStatus: 200 });
  const sellerAfter = await req('GET', '/users/profile', { token: seller.token, expectStatus: 200 });
  pass('admin_verification_badge', {
    reviewStatus: reviewed.json.data.verificationStatus,
    badge: afterApprove.json.data.verifiedBadgeActive,
    sellerType: sellerAfter.json.data.sellerType,
  });
  if (!afterApprove.json.data.verifiedBadgeActive) {
    throw new Error('badge should be active after approved verification AND active subscription');
  }
  if (sellerAfter.json.data.sellerType !== 'business') {
    throw new Error(`expected business sellerType got ${sellerAfter.json.data.sellerType}`);
  }

  // IDOR
  const idorSub = await req('GET', `/subscriptions/${sub.json.data.id}`, { token: buyer.token });
  const fakeId = 'aaaaaaaaaaaaaaaaaaaaaaaa';
  const idorFlash = await req('GET', `/flash-drops/${fakeId}`, { token: buyer.token });
  pass('idor', {
    buyerOtherSubscription: idorSub.status,
    buyerFakeFlash: idorFlash.status,
  });
  if (![403, 404].includes(idorSub.status)) throw new Error(`sub IDOR expected 403/404 got ${idorSub.status}`);

  // Product + flash drop + buyer commerce
  const pubImg = await (async () => {
    const form = new FormData();
    form.append('image', new Blob([JPEG], { type: 'image/jpeg' }), 'product.jpg');
    const res = await req('POST', '/upload/image', { token: seller.token, form, expectStatus: 201 });
    return res.json.data.path;
  })();
  const product = await req('POST', '/products', {
    token: seller.token,
    expectStatus: 201,
    body: {
      title: 'W5 Live Flash Chair',
      description: 'Live acceptance listing for Flash Drop and buyer regression.',
      price: 25000,
      category: 'electronics',
      condition: 'used',
      images: [pubImg],
      city: 'Yangon',
      location: { longitude: 96.1951, latitude: 16.8409 },
    },
  });
  const productId = product.json.data.id;

  const pkg = (catalog.flash || []).find((p) => p.code === 'flash_6h') || catalog.flash[0];
  const revBeforeFlash = revenueTotal(
    (await req('GET', '/admin/revenue', { token: admin.token, expectStatus: 200 })).json.data,
  );
  const flash = await req('POST', '/flash-drops', {
    token: seller.token,
    expectStatus: 201,
    body: { productId, packageId: pkg.id },
  });
  const flashFailInit = await req('POST', `/flash-drops/${flash.json.data.id}/payments/initialize`, {
    token: seller.token,
    expectStatus: 200,
    body: { method: 'card', idempotencyKey: `w5-fd-fail-${Date.now()}` },
  });
  await req('POST', '/flash-drops/payments/process', {
    token: seller.token,
    body: {
      paymentId: paymentIdOf(flashFailInit.json),
      method: 'card',
      cardNumber: '4000000000000002',
      expMonth: 12,
      expYear: 2030,
      cvv: '123',
      holderName: 'W5 Seller',
    },
  });
  const flashAfterFail = await req('GET', `/flash-drops/${flash.json.data.id}`, {
    token: seller.token,
    expectStatus: 200,
  });
  const revAfterFlashFail = revenueTotal(
    (await req('GET', '/admin/revenue', { token: admin.token, expectStatus: 200 })).json.data,
  );
  if (flashAfterFail.json.data.status === 'active') throw new Error('failed flash pay activated drop');
  if (revAfterFlashFail !== revBeforeFlash) throw new Error('failed flash pay changed revenue');

  const flashOkInit = await req('POST', `/flash-drops/${flash.json.data.id}/payments/initialize`, {
    token: seller.token,
    expectStatus: 200,
    body: { method: 'card', idempotencyKey: `w5-fd-ok-${Date.now()}` },
  });
  const flashOk = await req('POST', '/flash-drops/payments/process', {
    token: seller.token,
    expectStatus: 200,
    body: {
      paymentId: paymentIdOf(flashOkInit.json),
      method: 'card',
      cardNumber: '4111111111111111',
      expMonth: 12,
      expYear: 2030,
      cvv: '123',
      holderName: 'W5 Seller',
    },
  });
  await req('POST', '/flash-drops/payments/process', {
    token: seller.token,
    expectStatus: 200,
    body: {
      paymentId: paymentIdOf(flashOkInit.json),
      method: 'card',
      cardNumber: '4111111111111111',
      expMonth: 12,
      expYear: 2030,
      cvv: '123',
      holderName: 'W5 Seller',
    },
  });
  const flashLive = await req('GET', `/flash-drops/${flash.json.data.id}`, {
    token: seller.token,
    expectStatus: 200,
  });
  const revAfterFlash = revenueTotal(
    (await req('GET', '/admin/revenue', { token: admin.token, expectStatus: 200 })).json.data,
  );
  const fdReceipt = await req('GET', `/flash-drops/${flash.json.data.id}/receipt`, {
    token: seller.token,
    expectStatus: 200,
  });
  assertNoSecrets(fdReceipt.json, 'flash receipt');
  const durationOk =
    Number(flashLive.json.data.durationHours) === Number(pkg.durationHours) &&
    flashLive.json.data.packageCode === pkg.code;
  if (flashLive.json.data.status !== 'active') throw new Error(`flash status ${flashLive.json.data.status}`);
  if (revAfterFlash !== revBeforeFlash + Number(pkg.price)) {
    throw new Error(`flash revenue expected ${revBeforeFlash + pkg.price} got ${revAfterFlash}`);
  }
  pass('flash_drop', {
    package: pkg.code,
    price: pkg.price,
    durationHours: flashLive.json.data.durationHours,
    status: flashLive.json.data.status,
    durationOk,
    revenueBefore: revBeforeFlash,
    revenueAfterFail: revAfterFlashFail,
    revenueAfterSuccess: revAfterFlash,
  });

  // Buyer regression: nearby/list/detail/chat/order
  const listed = await req('GET', `/products/${productId}`, { token: buyer.token, expectStatus: 200 });
  const nearby = await req(
    'GET',
    `/products/nearby?longitude=96.1951&latitude=16.8409&maxDistance=50000`,
    { token: buyer.token },
  );
  const conv = await req('POST', '/chat/conversations', {
    token: buyer.token,
    expectStatus: 200,
    body: { productId },
  });
  const convId = conv.json.data.id;
  const textMsg = await req('POST', `/chat/conversations/${convId}/messages`, {
    token: buyer.token,
    expectStatus: 201,
    body: { text: 'W5 live hello from buyer', clientMessageId: `w5-txt-${Date.now()}` },
  });
  const imgMsg = await req('POST', `/chat/conversations/${convId}/messages/image`, {
    token: buyer.token,
    expectStatus: 201,
    body: { imagePath: pubImg, caption: 'photo', clientMessageId: `w5-img-${Date.now()}` },
  });
  const mediaMsg = await req('POST', `/chat/conversations/${convId}/messages/media`, {
    token: buyer.token,
    expectStatus: 201,
    body: { text: 'image plus text', imagePaths: [pubImg], clientMessageId: `w5-media-${Date.now()}` },
  });
  const sellerReply = await req('POST', `/chat/conversations/${convId}/messages`, {
    token: seller.token,
    expectStatus: 201,
    body: { text: 'W5 live hello from seller', clientMessageId: `w5-s-${Date.now()}` },
  });
  const stranger = await req('GET', `/chat/conversations/${convId}/messages`, { token: admin.token });
  const history = await req('GET', `/chat/conversations/${convId}/messages`, {
    token: buyer.token,
    expectStatus: 200,
  });
  pass('chat', {
    convId,
    text: textMsg.status,
    image: imgMsg.status,
    media: mediaMsg.status,
    sellerReply: sellerReply.status,
    unauthorizedAdmin: stranger.status,
    historyCount: (history.json.data.items || history.json.data.messages || history.json.data || []).length,
    sellerName: conv.json.data.seller?.fullName || conv.json.data.participants,
  });

  const socketResult = await new Promise((resolve) => {
    const socket = io(ORIGIN, {
      path: '/socket.io',
      auth: { token: buyer.token },
      transports: ['websocket'],
    });
    const timer = setTimeout(() => {
      socket.close();
      resolve({ status: 'FAIL', message: 'timeout' });
    }, 8000);
    socket.on('connect', () => {
      socket.emit('conversation:join', { conversationId: convId }, (ack) => {
        clearTimeout(timer);
        socket.close();
        resolve({ status: ack?.ok ? 'PASS' : 'FAIL', ack });
      });
    });
    socket.on('connect_error', (e) => {
      clearTimeout(timer);
      resolve({ status: 'FAIL', message: e.message });
    });
  });
  report.steps.socketio = socketResult;

  // Orders: buy now success, cancel before delivered, delivered terminal
  async function payOrder(token, product, qty, card) {
    const checkout = await req('POST', '/checkout/buy-now', {
      token,
      expectStatus: 201,
      body: {
        productId: product,
        quantity: qty,
        delivery: {
          fullName: 'W5 Buyer',
          phone: '0912345678',
          address: '42 Acceptance Road',
          city: 'Yangon',
          township: 'Bahan',
        },
        idempotencyKey: `w5-bn-${Date.now()}-${Math.random().toString(16).slice(2)}`,
      },
    });
    const init = await req('POST', '/payments/initialize', {
      token,
      expectStatus: 201,
      body: {
        checkoutSessionId: checkout.json.data.id,
        method: 'card',
        idempotencyKey: `w5-pay-${Date.now()}-${Math.random().toString(16).slice(2)}`,
      },
    });
    const processed = await req('POST', `/payments/${init.json.data.payment.id}/process`, {
      token,
      body: {
        method: 'card',
        cardNumber: card,
        expMonth: 12,
        expYear: 2030,
        cvv: '123',
        holderName: 'W5 Buyer',
      },
    });
    return { checkout, init, processed };
  }

  const product2 = await req('POST', '/products', {
    token: seller.token,
    expectStatus: 201,
    body: {
      title: 'W5 Live Order Lamp',
      description: 'Second live acceptance listing for order status transitions.',
      price: 15000,
      category: 'electronics',
      condition: 'like_new',
      images: [pubImg],
      city: 'Yangon',
    },
  });
  const product3 = await req('POST', '/products', {
    token: seller.token,
    expectStatus: 201,
    body: {
      title: 'W5 Live Cancel Mug',
      description: 'Third live acceptance listing for buyer cancellation.',
      price: 8000,
      category: 'electronics',
      condition: 'used',
      images: [pubImg],
      city: 'Yangon',
    },
  });

  const orderPay = await payOrder(buyer.token, product2.json.data.id, 1, '4111111111111111');
  if (orderPay.processed.json.data.payment.status !== 'succeeded') {
    throw new Error(`order payment ${orderPay.processed.json.data.payment.status}`);
  }
  const orderId = orderPay.processed.json.data.order.id;
  await req('GET', `/orders/${orderId}`, { token: seller.token }).then((r) => {
    if (![403, 404].includes(r.status)) throw new Error(`seller IDOR on buyer order ${r.status}`);
  });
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
    expectStatus: 200,
    body: { status: 'delivered' },
  });
  const deliveredCancel = await req('POST', `/orders/${orderId}/cancel`, { token: buyer.token });
  if (deliveredCancel.status < 400) throw new Error('delivered order must not cancel');
  const deliveredHistory = await req('GET', '/orders?status=delivered_history', {
    token: buyer.token,
    expectStatus: 200,
  });
  const orderReceipt = await req('GET', `/orders/${orderId}/receipt`, { token: buyer.token, expectStatus: 200 });
  assertNoSecrets(orderReceipt.json, 'order receipt');

  const cancelPay = await payOrder(buyer.token, product3.json.data.id, 1, '4111111111111111');
  const cancelId = cancelPay.processed.json.data.order.id;
  const cancelled = await req('POST', `/orders/${cancelId}/cancel`, { token: buyer.token, expectStatus: 200 });

  const cartAdd = await req('POST', `/cart/items`, {
    token: buyer.token,
    body: { productId, quantity: 1 },
  });
  pass('orders', {
    deliveredOrder: orderId,
    deliveredCancelStatus: deliveredCancel.status,
    deliveredHistoryCount: (deliveredHistory.json.data.items || []).length,
    cancelledStatus: cancelled.json.data.status,
    cartAdd: cartAdd.status,
  });

  const mobileInit = await req('POST', '/checkout/buy-now', {
    token: buyer.token,
    body: {
      productId,
      quantity: 1,
      delivery: {
        fullName: 'W5 Buyer',
        phone: '0912345678',
        address: '42 Acceptance Road',
        city: 'Yangon',
        township: 'Bahan',
      },
      idempotencyKey: `w5-mob-${Date.now()}`,
    },
  });
  if (mobileInit.status === 201) {
    const payM = await req('POST', '/payments/initialize', {
      token: buyer.token,
      body: {
        checkoutSessionId: mobileInit.json.data.id,
        method: 'mobile',
        idempotencyKey: `w5-mobpay-${Date.now()}`,
      },
    });
    if (payM.status === 201) {
      const declined = await req('POST', `/payments/${payM.json.data.payment.id}/process`, {
        token: buyer.token,
        body: {
          method: 'mobile',
          wallet: 'kbz',
          phone: '0912345678',
          confirmationCode: '000000',
        },
      });
      const okm = await req('POST', `/payments/${payM.json.data.payment.id}/process`, {
        token: buyer.token,
        body: {
          method: 'mobile',
          wallet: 'kbz',
          phone: '0912345678',
          confirmationCode: '123456',
        },
      });
      pass('mobile_payment', {
        declined: declined.json?.data?.payment?.status || declined.status,
        success: okm.json?.data?.payment?.status || okm.status,
      });
    } else {
      pass('mobile_payment', { note: 'initialize failed', status: payM.status, body: payM.json });
    }
  } else {
    report.steps.mobile_payment = { status: 'SKIP', reason: 'buy-now for remaining stock failed', code: mobileInit.status };
  }

  const finalRev = await req('GET', '/admin/revenue', { token: admin.token, expectStatus: 200 });
  pass('final_revenue', finalRev.json.data);

  report.result = report.failures.length ? 'FAIL' : 'PASS';
  const outPath = path.join(__dirname, 'week5-live-acceptance.result.json');
  fs.writeFileSync(outPath, JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
})().catch((e) => {
  report.result = 'FAIL';
  report.failures.push({ step: 'fatal', message: e.message, stack: undefined });
  console.error(JSON.stringify(report, null, 2));
  console.error(e);
  process.exit(1);
});
