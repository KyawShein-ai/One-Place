/**
 * Read-only live inspect. Prints no secrets.
 */
require('dotenv').config();
const mongoose = require('mongoose');

(async () => {
  await mongoose.connect(process.env.MONGO_URI);
  const db = mongoose.connection.db;
  const admins = await db
    .collection('users')
    .find({ role: 'admin' }, { projection: { email: 1, verifiedEmail: 1, status: 1, fullName: 1 } })
    .toArray();
  const seller = await db.collection('users').findOne(
    { email: 'kyawshein8844@gmail.com' },
    {
      projection: {
        email: 1,
        role: 1,
        sellerType: 1,
        status: 1,
        verifiedEmail: 1,
        'sellerVerification.status': 1,
      },
    },
  );
  const buyer = await db.collection('users').findOne(
    { email: 'moeookoko61@gmail.com' },
    { projection: { email: 1, role: 1, status: 1, verifiedEmail: 1 } },
  );
  const sellerId = seller?._id;
  const subs = sellerId
    ? await db
        .collection('subscriptions')
        .find({ userId: sellerId })
        .project({ status: 1, planCode: 1, amount: 1, endsAt: 1, transactionId: 1 })
        .toArray()
    : [];
  const profile = sellerId
    ? await db.collection('businessprofiles').findOne(
        { userId: sellerId },
        {
          projection: {
            storeName: 1,
            verificationStatus: 1,
            verifiedBadgeActive: 1,
            nrcImagePath: 1,
            businessLicensePath: 1,
            storePhotoPath: 1,
            location: 1,
          },
        },
      )
    : null;
  const products = sellerId
    ? await db
        .collection('products')
        .find({ sellerId })
        .project({ title: 1, status: 1 })
        .limit(10)
        .toArray()
    : [];
  const flash = sellerId
    ? await db
        .collection('flashdrops')
        .find({ sellerId })
        .project({ status: 1, packageCode: 1, amount: 1, productId: 1, endsAt: 1 })
        .toArray()
    : [];
  const revenueAgg = await db
    .collection('revenuetransactions')
    .aggregate([
      { $match: { status: 'recognized' } },
      { $group: { _id: '$source', total: { $sum: '$amount' }, count: { $sum: 1 } } },
    ])
    .toArray();
  const revenueTotal = await db
    .collection('revenuetransactions')
    .aggregate([
      { $match: { status: 'recognized' } },
      { $group: { _id: null, total: { $sum: '$amount' }, count: { $sum: 1 } } },
    ])
    .toArray();
  const indexNames = {};
  for (const name of [
    'subscriptions',
    'platformpayments',
    'revenuetransactions',
    'flashdrops',
    'businessprofiles',
    'products',
    'buyeralerts',
    'reports',
  ]) {
    try {
      const idxs = await db.collection(name).indexes();
      indexNames[name] = idxs.map((i) => ({ name: i.name, key: i.key, unique: !!i.unique, sparse: !!i.sparse }));
    } catch (e) {
      indexNames[name] = { error: String(e.message) };
    }
  }
  console.log(
    JSON.stringify(
      {
        admins: admins.map((a) => ({
          id: String(a._id),
          email: a.email,
          verifiedEmail: a.verifiedEmail,
          status: a.status,
        })),
        seller: seller
          ? {
              id: String(seller._id),
              email: seller.email,
              role: seller.role,
              sellerType: seller.sellerType,
              verifiedEmail: seller.verifiedEmail,
              sellerStatus: seller.sellerVerification?.status,
            }
          : null,
        buyer: buyer
          ? { id: String(buyer._id), email: buyer.email, role: buyer.role, verifiedEmail: buyer.verifiedEmail }
          : null,
        subs,
        profile,
        products,
        flash,
        revenueBySource: revenueAgg,
        revenueTotal: revenueTotal[0] || { total: 0, count: 0 },
        indexes: indexNames,
      },
      null,
      2,
    ),
  );
  await mongoose.disconnect();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
