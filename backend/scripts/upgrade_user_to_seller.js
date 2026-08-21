const mongoose = require('mongoose');
const { env } = require('../dist/src/config/env');

async function main() {
  await mongoose.connect(env.MONGO_URI, { maxPoolSize: 5, minPoolSize: 1 });
  const User = require('../dist/src/modules/users/user.model').UserModel;
  const u = await User.findOne({ email: 'phase1-test@example.com' }).exec();
  if (!u) {
    console.error('User not found');
    process.exit(1);
  }
  u.role = 'seller';
  await u.save();
  console.log('Upgraded to seller');
  await mongoose.disconnect();
}

main().catch(err => { console.error(err); process.exit(1); });