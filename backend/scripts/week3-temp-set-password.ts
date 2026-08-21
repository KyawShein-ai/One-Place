import 'dotenv/config';
import './_require-dangerous-scripts.js';
import { hashSync } from 'bcryptjs';
import mongoose from 'mongoose';

/**
 * Temporary acceptance helper: set a known password for a user so physical
 * login can be completed during Week 3 closure. Prints nothing sensitive
 * beyond userId/email.
 */
async function main() {
  const userId = process.argv[2];
  const password = process.argv[3];
  if (!userId || !password) {
    throw new Error('Usage: week3-temp-set-password.ts <userId> <password>');
  }
  await mongoose.connect(process.env.MONGO_URI!);
  const hash = hashSync(password, 12);
  const r = await mongoose.connection.db!.collection('users').updateOne(
    { _id: new mongoose.Types.ObjectId(userId) },
    { $set: { passwordHash: hash } },
  );
  const user = await mongoose.connection.db!.collection('users').findOne(
    { _id: new mongoose.Types.ObjectId(userId) },
    { projection: { email: 1 } },
  );
  console.log(
    JSON.stringify(
      {
        matched: r.matchedCount,
        modified: r.modifiedCount,
        email: user?.email,
        userId,
      },
      null,
      2,
    ),
  );
  await mongoose.disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
