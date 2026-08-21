import { nearbySchema } from '../src/modules/products/product.schemas';

const cases = [
  { longitude: '96.1561', latitude: '16.8661', maxDistance: '10000', limit: '20' },
  { longitude: '96.1561', latitude: '16.8661', maxDistance: '10000.0', limit: '20' },
  { longitude: '96.1561', latitude: '16.8661', maxDistance: '10000.5', limit: '20' },
  { longitude: 96.1561, latitude: 16.8661, maxDistance: 10000, limit: 20 },
];

for (const query of cases) {
  const r = nearbySchema.safeParse({ body: {}, params: {}, query });
  if (r.success) {
    console.log('OK', JSON.stringify(query), '=>', JSON.stringify(r.data.query));
  } else {
    console.log(
      'FAIL',
      JSON.stringify(query),
      '=>',
      r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join(' | '),
    );
  }
}
