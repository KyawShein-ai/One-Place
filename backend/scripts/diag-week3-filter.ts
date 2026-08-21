import 'dotenv/config';
import mongoose, { Types } from 'mongoose';

type Point = { type: 'Point'; coordinates: [number, number] };

function distanceMeters(a: Point, b: Point): number {
  const toRad = (degrees: number) => (degrees * Math.PI) / 180;
  const [lng1, lat1] = a.coordinates;
  const [lng2, lat2] = b.coordinates;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const value =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.sqrt(value));
}

async function main(): Promise<void> {
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI is not configured.');
  await mongoose.connect(process.env.MONGO_URI);
  const db = mongoose.connection.db;
  if (!db) throw new Error('MongoDB connection unavailable.');

  const products = await db
    .collection('products')
    .find({ status: 'active', title: { $in: ['Phone Services', 'Chair'] } })
    .toArray();
  const alerts = await db.collection('buyeralerts').find({}).toArray();

  for (const product of products) {
    const ownership = alerts.filter(
      (alert) =>
        alert.isActive === true &&
        alert.notifyEnabled === true &&
        String(alert.userId) !== String(product.sellerId),
    );
    const category = ownership.filter(
      (alert) => !alert.category || alert.category === product.category,
    );
    const price = category.filter(
      (alert) =>
        (alert.minPrice == null || alert.minPrice <= product.price) &&
        (alert.maxPrice == null || alert.maxPrice >= product.price),
    );
    const geo = price.filter((alert) => {
      if (!alert.location) return true;
      if (!product.location) return false;
      return (
        distanceMeters(product.location as Point, alert.location as Point) <=
        (alert.maxDistanceMeters ?? 25_000)
      );
    });

    console.log(
      '[W3][FILTER][DIAG]',
      JSON.stringify(
        {
          productId: String(product._id),
          title: product.title,
          category: product.category,
          price: product.price,
          productCreatedAt: product.createdAt,
          alertsScanned: alerts.length,
          activeNotifyOtherOwner: ownership.length,
          categoryCandidates: category.length,
          priceCandidates: price.length,
          geoCandidates: geo.length,
          finalCandidates: geo.map((alert) => ({
            alertId: String(alert._id),
            name: alert.name,
            query: alert.query,
            alertCreatedAt: alert.createdAt,
            hasLocation: Boolean(alert.location),
            radiusMeters: alert.maxDistanceMeters,
          })),
        },
        null,
        2,
      ),
    );
  }

  // Verify inclusive price boundaries independently of current data.
  const bounds = { minPrice: 15_000, maxPrice: 20_000 };
  console.log('[W3][PRICE][BOUNDARIES]', {
    atMin: bounds.minPrice <= 15_000 && bounds.maxPrice >= 15_000,
    atMax: bounds.minPrice <= 20_000 && bounds.maxPrice >= 20_000,
    below: bounds.minPrice <= 14_999 && bounds.maxPrice >= 14_999,
    above: bounds.minPrice <= 20_001 && bounds.maxPrice >= 20_001,
  });

  // Confirm the seller ObjectId used in $ne is valid.
  for (const product of products) {
    if (!Types.ObjectId.isValid(String(product.sellerId))) {
      throw new Error(`Invalid sellerId on product ${String(product._id)}`);
    }
  }

  await mongoose.disconnect();
}

main().catch((error) => {
  console.error('FILTER_DIAG_ERROR', error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
