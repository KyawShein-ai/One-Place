/**
 * Create the Week 5 admin operator if missing. Additive only — never deletes.
 * Usage: ALLOW_DANGEROUS_SCRIPTS=1 node scripts/week5-ensure-admin.cjs
 */
if (process.env.ALLOW_DANGEROUS_SCRIPTS !== '1') {
  console.error('Refusing to run: set ALLOW_DANGEROUS_SCRIPTS=1');
  process.exit(1);
}
if (process.env.NODE_ENV === 'production') {
  console.error('Refusing to run dangerous scripts when NODE_ENV=production.');
  process.exit(1);
}
require('dotenv').config();
const { hashSync } = require('bcryptjs');
const mongoose = require('mongoose');

(async () => {
  const email = (process.env.W5_ADMIN_EMAIL || 'admin@oneplace.local').toLowerCase();
  const password = process.env.W5_ADMIN_PASSWORD;
  if (!password || password.length < 8) {
    throw new Error('Set W5_ADMIN_PASSWORD (min 8 chars).');
  }
  await mongoose.connect(process.env.MONGO_URI);
  const users = mongoose.connection.db.collection('users');
  const existing = await users.findOne({ email }, { projection: { email: 1, role: 1, verifiedEmail: 1 } });
  const passwordHash = hashSync(password, 12);
  if (!existing) {
    const phone = process.env.W5_ADMIN_PHONE || '09911110001';
    const doc = {
      fullName: 'One Place Admin',
      email,
      phone,
      passwordHash,
      role: 'admin',
      status: 'ACTIVE',
      verifiedEmail: true,
      failedLoginAttempts: 0,
      nrcVerification: { status: 'verified' },
      sellerVerification: { status: 'verified' },
      sellerType: 'personal',
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    const inserted = await users.insertOne(doc);
    console.log(JSON.stringify({ created: true, id: String(inserted.insertedId), email, role: 'admin' }));
  } else {
    await users.updateOne(
      { _id: existing._id },
      {
        $set: {
          passwordHash,
          role: 'admin',
          status: 'ACTIVE',
          verifiedEmail: true,
          failedLoginAttempts: 0,
        },
        $unset: { lockedUntil: 1 },
      },
    );
    console.log(JSON.stringify({ created: false, updated: true, id: String(existing._id), email, role: existing.role }));
  }
  await mongoose.disconnect();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
