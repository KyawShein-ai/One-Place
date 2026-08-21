import 'dotenv/config';
import { createHash } from 'crypto';
import mongoose from 'mongoose';

const BUYER_ID = '6a767f596c3056f3f64b6230';

function fp(token: unknown): string {
  return createHash('sha256')
    .update(String(token || ''))
    .digest('hex')
    .slice(0, 12);
}

async function main() {
  await mongoose.connect(process.env.MONGO_URI!);
  const rows = await mongoose.connection
    .db!.collection('devicetokens')
    .find({ userId: new mongoose.Types.ObjectId(BUYER_ID) })
    .sort({ updatedAt: -1 })
    .limit(10)
    .toArray();
  console.log(
    JSON.stringify(
      {
        buyerId: BUYER_ID,
        tokens: rows.map((t) => ({
          fp: fp(t.token),
          isActive: t.isActive,
          platform: t.platform,
          deviceId: t.deviceId,
          updatedAt: t.updatedAt,
          lastSeenAt: t.lastSeenAt,
        })),
        activeCount: rows.filter((t) => t.isActive).length,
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
