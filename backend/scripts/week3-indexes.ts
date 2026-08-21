import 'dotenv/config';
import mongoose from 'mongoose';

async function main() {
  await mongoose.connect(process.env.MONGO_URI!);
  const db = mongoose.connection.db!;
  const alertIdx = await db.collection('buyeralerts').indexes();
  const prodIdx = await db.collection('products').indexes();
  console.log(
    JSON.stringify(
      {
        buyeralerts: alertIdx.map((i) => ({ name: i.name, key: i.key })),
        products: prodIdx.map((i) => ({ name: i.name, key: i.key })),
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
