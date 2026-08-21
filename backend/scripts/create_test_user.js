const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const { env } = require('../dist/src/config/env');

async function main() {
  await mongoose.connect(env.MONGO_URI, { maxPoolSize: 5, minPoolSize: 1 });
  const User = require('../dist/src/modules/users/user.model').UserModel;

  const email = 'phase1-test@example.com';
  const existing = await User.findOne({ email }).exec();
  if (existing) {
    console.log('Test user already exists:', email);
    process.exit(0);
  }

  const password = 'TestPass123!';
  const passwordHash = await bcrypt.hash(password, 10);

  const user = await User.create({
    fullName: 'Phase One Test',
    email,
    passwordHash,
    role: 'buyer',
    status: 'ACTIVE',
    verifiedEmail: true,
    acceptedTermsAt: new Date(),
    acceptedPrivacyPolicyAt: new Date(),
  });

  console.log('Created test user:', email, 'password:', password);
  await mongoose.disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});