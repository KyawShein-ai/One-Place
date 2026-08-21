import 'dotenv/config';
import mongoose from 'mongoose';
import { AlertRepository } from '../src/modules/alerts/alert.repository';
import { AlertService } from '../src/modules/alerts/alert.service';
import { BuyerAlertModel } from '../src/modules/alerts/alert.model';

async function main(): Promise<void> {
  const alertId = process.argv[2];
  if (!alertId || !/^[a-f\d]{24}$/i.test(alertId)) {
    throw new Error('Usage: tsx scripts/replay-alert-existing-products.ts <alertId>');
  }
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI is not configured.');

  await mongoose.connect(process.env.MONGO_URI);
  const alert = await BuyerAlertModel.findById(alertId).lean().exec();
  if (!alert) throw new Error('Alert not found.');

  const service = new AlertService(new AlertRepository());
  const updated = await service.updateAlert(String(alert.userId), alertId, {
    notifyEnabled: alert.notifyEnabled,
  });

  console.log('[W3][ALERT][REPLAY_REQUESTED]', {
    alertId: updated.id,
    isActive: updated.isActive,
    notifyEnabled: updated.notifyEnabled,
    updatedAt: updated.updatedAt,
  });

  // The production service intentionally enqueues after the API response.
  await new Promise((resolve) => setTimeout(resolve, 3_000));
  await mongoose.disconnect();
}

main().catch((error) => {
  console.error('ALERT_REPLAY_ERROR', error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
