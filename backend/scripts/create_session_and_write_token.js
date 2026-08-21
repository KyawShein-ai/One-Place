const mongoose = require('mongoose');
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const fs = require('fs');
const { env } = require('../dist/src/config/env');

async function main() {
  await mongoose.connect(env.MONGO_URI, { maxPoolSize: 5, minPoolSize: 1 });
  const User = require('../dist/src/modules/users/user.model').UserModel;
  const UserSession = require('../dist/src/modules/auth/session.model').UserSessionModel;

  const user = await User.findOne({ email: 'phase1-test@example.com' }).exec();
  if (!user) {
    console.error('User not found');
    process.exit(1);
  }

  const refreshToken = crypto.randomBytes(32).toString('hex');
  const refreshTokenHash = require('../dist/src/common/utils/crypto').hashToken(refreshToken);
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  const session = await UserSession.create({
    userId: user._id,
    deviceId: 'test-device-' + crypto.randomBytes(6).toString('hex'),
    deviceName: 'Test Device',
    platform: 'test',
    ipAddress: '127.0.0.1',
    refreshTokenHash,
    expiresAt,
    lastActiveAt: new Date(),
  });

  const accessToken = jwt.sign({ sub: user._id.toString(), email: user.email, role: user.role, sid: session._id.toString() }, env.JWT_ACCESS_SECRET, { expiresIn: env.JWT_ACCESS_EXPIRES_IN });

  fs.writeFileSync('scripts/test_access_token_b64.txt', Buffer.from(accessToken, 'utf8').toString('base64'), { encoding: 'utf8' });
  console.log('WROTE_TOKEN_FILE');
  await mongoose.disconnect();
}

main().catch(err => { console.error(err); process.exit(1); });