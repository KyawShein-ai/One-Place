import 'dotenv/config';
import mongoose from 'mongoose';

const BUYER_ID = '6a767f596c3056f3f64b6230';
const FOCUS_ID = process.argv[2] || '6a771ad7e634ef5d095d0cb4';

async function main() {
  await mongoose.connect(process.env.MONGO_URI!);
  const db = mongoose.connection.db!;
  const col = db.collection('buyeralerts');
  const buyer = await col
    .find({ userId: new mongoose.Types.ObjectId(BUYER_ID) })
    .sort({ createdAt: -1 })
    .toArray();
  const focus = await col.findOne({ _id: new mongoose.Types.ObjectId(FOCUS_ID) });
  console.log(
    JSON.stringify(
      {
        buyerCount: buyer.length,
        buyerAlerts: buyer.map((a) => ({
          id: String(a._id),
          name: a.name,
          category: a.category,
          minPrice: a.minPrice,
          maxPrice: a.maxPrice,
          isActive: a.isActive,
          notifyEnabled: a.notifyEnabled,
          maxDistanceMeters: a.maxDistanceMeters,
          location: a.location,
          matchCount: a.matchCount,
        })),
        focus,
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
