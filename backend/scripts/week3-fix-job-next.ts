import 'dotenv/config';
import './_require-dangerous-scripts.js';
import mongoose from 'mongoose';

async function main() {
  const id = process.argv[2];
  if (!id) throw new Error('job id required');
  await mongoose.connect(process.env.MONGO_URI!);
  const r = await mongoose.connection.db!.collection('queuejobs').updateOne(
    { _id: new mongoose.Types.ObjectId(id) },
    { $set: { nextAttemptAt: new Date(), maxAttempts: 10 } },
  );
  console.log(JSON.stringify(r));
  await mongoose.disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
