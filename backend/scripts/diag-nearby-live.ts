/**
 * Temporary Nearby diagnostics — hit /products/nearby and /nearby-sellers
 * Usage: npx tsx scripts/diag-nearby-live.ts [lng] [lat]
 */
import 'dotenv/config';
import mongoose from 'mongoose';
import { createApp } from '../src/app';
import request from 'supertest';
import { ProductModel } from '../src/modules/products/product.model';

async function main() {
  const lng = Number(process.argv[2] ?? 96.1561);
  const lat = Number(process.argv[3] ?? 16.8661);
  console.log('[diag] coords', { lng, lat, types: { lng: typeof lng, lat: typeof lat } });

  await mongoose.connect(process.env.MONGO_URI!);
  const indexes = await ProductModel.collection.indexes();
  console.log('[diag] product indexes', indexes.map((i) => ({ name: i.name, key: i.key, sparse: i.sparse })));

  const withLoc = await ProductModel.countDocuments({
    status: 'active',
    location: { $exists: true },
  });
  const sample = await ProductModel.findOne({ status: 'active', location: { $exists: true } })
    .select('title location')
    .lean();
  console.log('[diag] active products with location', withLoc, 'sample', sample);

  try {
    const near = await ProductModel.find({
      status: 'active',
      location: {
        $nearSphere: {
          $geometry: { type: 'Point', coordinates: [lng, lat] },
          $maxDistance: 10000,
        },
      },
    })
      .limit(5)
      .select('title location')
      .lean();
    console.log('[diag] $nearSphere count', near.length, near);
  } catch (error) {
    console.error('[diag] $nearSphere FAILED', error);
  }

  try {
    const agg = await ProductModel.aggregate([
      {
        $geoNear: {
          near: { type: 'Point', coordinates: [lng, lat] },
          distanceField: 'distance',
          maxDistance: 10000,
          spherical: true,
          query: { status: 'active' },
        },
      },
      { $limit: 5 },
      { $project: { title: 1, location: 1, distance: 1 } },
    ]);
    console.log('[diag] $geoNear count', agg.length, agg);
  } catch (error) {
    console.error('[diag] $geoNear FAILED', error);
  }

  const app = createApp();
  const url = `/api/v1/products/nearby?longitude=${lng}&latitude=${lat}&maxDistance=10000&limit=20`;
  const url2 = `/api/v1/products/nearby-sellers?longitude=${lng}&latitude=${lat}&maxDistance=10000&limit=10`;
  const res = await request(app).get(url);
  console.log('[diag] HTTP nearby', res.status, JSON.stringify(res.body).slice(0, 500));
  const res2 = await request(app).get(url2);
  console.log('[diag] HTTP sellers', res2.status, JSON.stringify(res2.body).slice(0, 500));

  await mongoose.disconnect();
}

main().catch((e) => {
  console.error('[diag] fatal', e);
  process.exit(1);
});
