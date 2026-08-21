import { Types } from 'mongoose';
import { env } from '../../config/env';
import { logger } from '../../config/logger';
import { BuyerAlertModel } from '../alerts/alert.model';
import { ProductRepository } from '../products/product.repository';
import { QueueService } from '../queue/queue.service';

export class AlertReplayService {
  constructor(
    private readonly productRepository = new ProductRepository(),
    private readonly queueService = new QueueService(),
  ) {}

  async matchExistingProducts(alertId: string): Promise<number> {
    if (!Types.ObjectId.isValid(alertId)) throw new Error('Invalid alert id.');
    const alert = await BuyerAlertModel.findById(alertId).lean().exec();
    if (!alert || alert.isActive === false || alert.notifyEnabled === false) return 0;

    const coordinates = alert.location?.coordinates;
    const productIds = await this.productRepository.findCandidateIdsForAlert({
      alertUserId: String(alert.userId),
      category: alert.category || undefined,
      minPrice: alert.minPrice ?? undefined,
      maxPrice: alert.maxPrice ?? undefined,
      location:
        coordinates && coordinates.length >= 2
          ? { longitude: coordinates[0], latitude: coordinates[1] }
          : undefined,
      maxDistanceMeters: alert.maxDistanceMeters ?? undefined,
      limit: env.MATCH_CANDIDATE_LIMIT,
    });

    const version = alert.updatedAt?.getTime() ?? Date.now();
    logger.info('[W3][FILTER][ALERT_REPLAY]', {
      alertId,
      candidateProducts: productIds.length,
      category: alert.category ?? null,
      minPrice: alert.minPrice ?? null,
      maxPrice: alert.maxPrice ?? null,
      hasLocation: Boolean(coordinates && coordinates.length >= 2),
      maxDistanceMeters: alert.maxDistanceMeters ?? null,
    });
    await Promise.all(
      productIds.map((productId) =>
        this.queueService.enqueueProductMatch(productId, {
          alertId,
          trigger: `alert:${alertId}:${version}`,
        }),
      ),
    );
    return productIds.length;
  }
}
