import { logger } from '../../config/logger';
import { isHexObjectId } from '../../common/utils/object-id';
import { queueService } from '../queue/queue.service';

export function watchProductDedupeKey(productId: string): string {
  return `watch:product:${productId}`;
}

/** Fire-and-forget coalesced WATCH_PRODUCT job. Never throws to callers. */
export function enqueueWatchProductEval(productId: string): void {
  const id = String(productId ?? '');
  if (!isHexObjectId(id)) return;
  void queueService.enqueueWatchProduct(id).catch((error) => {
    logger.warn('Failed to enqueue listing watch evaluation.', {
      productId: id,
      message: error instanceof Error ? error.message : String(error),
    });
  });
}
