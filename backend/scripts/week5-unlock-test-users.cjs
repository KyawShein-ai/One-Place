if (process.env.ALLOW_DANGEROUS_SCRIPTS !== '1') {
  console.error('Refusing to run: set ALLOW_DANGEROUS_SCRIPTS=1');
  process.exit(1);
}
require('dotenv').config();
const mongoose = require('mongoose');

(async () => {
  await mongoose.connect(process.env.MONGO_URI);
  const ids = ['6a767f596c3056f3f64b6230', '6a6370149242aa83ea3580fc'].map(
    (id) => new mongoose.Types.ObjectId(id),
  );
  const r = await mongoose.connection.db.collection('users').updateMany(
    { _id: { $in: ids } },
    { $set: { failedLoginAttempts: 0, verifiedEmail: true, status: 'ACTIVE' }, $unset: { lockedUntil: 1 } },
  );
  console.log(JSON.stringify({ matched: r.matchedCount, modified: r.modifiedCount }));
  await mongoose.disconnect();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
