import 'dotenv/config';
import mongoose from 'mongoose';
import { DeviceTokenRepository } from '../src/modules/notifications/device-token.repository';
import { FcmService } from '../src/modules/notifications/fcm.service';

async function main(): Promise<void> {
  const userId = process.argv[2];
  const state = process.argv[3] ?? 'diagnostic';
  if (!userId || !/^[a-f\d]{24}$/i.test(userId)) {
    throw new Error('Usage: tsx scripts/smoke-fcm-user.ts <userId> [state]');
  }
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI is not configured.');

  await mongoose.connect(process.env.MONGO_URI);
  const tokens = await new DeviceTokenRepository().listActiveTokens(userId);
  if (!tokens.length) throw new Error('No active FCM token for user.');

  const result = await new FcmService().send({
    tokens,
    title: `One Place ${state} notification test`,
    body: `Real-device FCM ${state} delivery verification`,
    data: { type: 'FCM_DIAGNOSTIC', state },
  });
  console.log('[W3][FCM][DIAGNOSTIC_RESULT]', {
    userId,
    state,
    tokenCount: tokens.length,
    successCount: result.successCount,
    failureCount: result.failureCount,
    invalidTokenCount: result.invalidTokens.length,
  });
  await mongoose.disconnect();
}

main().catch((error) => {
  console.error('FCM_DIAGNOSTIC_ERROR', error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
