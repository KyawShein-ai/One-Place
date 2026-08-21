import type { Server } from 'http';
import mongoose from 'mongoose';
import { createApp } from './app';
import { connectDatabase, ensureMongoIndexes, shouldEnsureMongoIndexesOnStartup } from './config/database';
import { env } from './config/env';
import { logger } from './config/logger';
import {
  gracefulShutdown,
  resetShutdownStateForTests,
} from './common/lifecycle/graceful-shutdown';
import { categoryService } from './modules/categories/category.routes';
import { attachChatRealtime, type ChatSocketServer } from './modules/chat/chat.realtime';
import { AccountLifecycleService } from './modules/lifecycle/account-lifecycle.service';
import { MonetizationLifecycleService } from './modules/lifecycle/monetization-lifecycle.service';
import { queueWorker } from './modules/queue/queue.worker';
import { seedWeek5Catalog } from './modules/subscriptions/seed-week5-catalog';
import { UserRepository } from './modules/users/user.repository';
import { assertTessdataPresentForProduction } from './modules/verification/ocr/ensure-tessdata';

let httpServer: Server | undefined;
let chatIo: ChatSocketServer | undefined;
let accountLifecycleService: AccountLifecycleService | undefined;
let monetizationLifecycleService: MonetizationLifecycleService | undefined;

function stopBackgroundWorkers(): void {
  accountLifecycleService?.stop();
  monetizationLifecycleService?.stop();
  queueWorker.stop();
}

async function shutdown(signal: string): Promise<void> {
  await gracefulShutdown({
    signal,
    deadlineMs: env.SHUTDOWN_DEADLINE_MS,
    stopWorkers: stopBackgroundWorkers,
    chatIo,
    httpServer,
  });
}

/**
 * Non-critical work after the HTTP server is listening.
 * Seeds and lifecycle sweeps must not delay Railway readiness probes.
 */
async function startBackgroundWork(): Promise<void> {
  void categoryService.seedDefaultCategories().catch((error: unknown) => {
    logger.error('Failed to seed default categories.', {
      error: error instanceof Error ? error.message : String(error),
    });
  });

  void seedWeek5Catalog().catch((error: unknown) => {
    logger.error('Failed to seed Week 5 catalog.', {
      error: error instanceof Error ? error.message : String(error),
    });
  });

  accountLifecycleService = new AccountLifecycleService(new UserRepository());
  accountLifecycleService.start();
  void accountLifecycleService.runInactiveAccountCheck().catch((error: unknown) => {
    logger.error('Initial inactive-account check failed.', {
      error: error instanceof Error ? error.message : String(error),
    });
  });

  monetizationLifecycleService = new MonetizationLifecycleService();
  monetizationLifecycleService.start();
  void monetizationLifecycleService.runExpiryPass().catch((error: unknown) => {
    logger.error('Initial monetization expiry pass failed.', {
      error: error instanceof Error ? error.message : String(error),
    });
  });

  queueWorker.start();
}

async function bootstrap(): Promise<void> {
  // Critical path before listen: DB + production indexes + tessdata presence.
  await connectDatabase();

  if (shouldEnsureMongoIndexesOnStartup(env.NODE_ENV)) {
    await ensureMongoIndexes();
  }

  if (env.NODE_ENV === 'production' && env.OCR_PROVIDER === 'tesseract') {
    const tessDir = assertTessdataPresentForProduction();
    logger.info('Production OCR tessdata verified before listen.', { dir: tessDir });
  }

  if (env.NODE_ENV === 'production') {
    logger.info('Socket.IO deployment mode', {
      mode: env.SOCKET_IO_DEPLOYMENT_MODE,
      note: 'Keep a single API replica until a shared Socket.IO adapter is implemented.',
    });
  }

  const app = createApp();

  await new Promise<void>((resolve, reject) => {
    httpServer = app.listen(env.PORT, '0.0.0.0', () => {
      logger.info(`One Place API running on port ${env.PORT}`, {
        env: env.NODE_ENV,
        host: '0.0.0.0',
      });
      resolve();
    });
    httpServer.on('error', (error: Error) => {
      reject(error);
    });
  });

  chatIo = attachChatRealtime(httpServer!);

  // Defer non-critical seeds / lifecycle / queue until after listen.
  await startBackgroundWork();
}

process.on('unhandledRejection', (reason) => {
  logger.error('Unhandled promise rejection', {
    message: reason instanceof Error ? reason.message : 'Unknown rejection',
  });
  void shutdown('unhandledRejection');
});

process.on('uncaughtException', (error) => {
  logger.error('Uncaught exception', {
    message: error.message,
  });
  // Fail closed quickly — do not await a hung graceful drain.
  void gracefulShutdown({
    signal: 'uncaughtException',
    deadlineMs: Math.min(env.SHUTDOWN_DEADLINE_MS, 5_000),
    stopWorkers: stopBackgroundWorkers,
    chatIo,
    httpServer,
    exit: (code) => process.exit(code === 0 ? 1 : code),
  });
});

process.on('SIGINT', () => {
  void shutdown('SIGINT');
});

process.on('SIGTERM', () => {
  void shutdown('SIGTERM');
});

bootstrap().catch((error: unknown) => {
  logger.error('Server bootstrap failed', {
    message: error instanceof Error ? error.message : 'Unknown startup error',
  });
  process.exit(1);
});

export { resetShutdownStateForTests };
