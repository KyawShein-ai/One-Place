import type { Server } from 'http';
import mongoose from 'mongoose';
import { logger } from '../../config/logger';
import type { ChatSocketServer } from '../../modules/chat/chat.realtime';

export const DEFAULT_SHUTDOWN_DEADLINE_MS = 15_000;

export type ShutdownDeps = {
  signal: string;
  deadlineMs?: number;
  stopWorkers: () => void;
  chatIo?: ChatSocketServer;
  httpServer?: Server;
  closeMongo?: () => Promise<void>;
  exit?: (code: number) => void;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (timer: unknown) => void;
};

let shuttingDown = false;

/** Test helper */
export function resetShutdownStateForTests(): void {
  shuttingDown = false;
}

export function isShuttingDown(): boolean {
  return shuttingDown;
}

/**
 * Idempotent graceful shutdown with a hard deadline.
 * Attempts Socket.IO → HTTP → Mongo close; forces exit if hung.
 */
export async function gracefulShutdown(deps: ShutdownDeps): Promise<void> {
  if (shuttingDown) {
    return;
  }
  shuttingDown = true;

  const deadlineMs = deps.deadlineMs ?? DEFAULT_SHUTDOWN_DEADLINE_MS;
  const exit = deps.exit ?? ((code: number) => process.exit(code));
  const setTimer = deps.setTimer ?? ((fn: () => void, ms: number) => setTimeout(fn, ms));
  const clearTimer =
    deps.clearTimer ??
    ((timer: unknown) => {
      clearTimeout(timer as NodeJS.Timeout);
    });
  const closeMongo =
    deps.closeMongo ?? (() => mongoose.connection.close().then(() => undefined));

  logger.warn('Shutdown signal received', { signal: deps.signal, deadlineMs });

  const forceTimer = setTimer(() => {
    logger.error('Shutdown deadline exceeded; forcing process exit', {
      signal: deps.signal,
      deadlineMs,
    });
    exit(1);
  }, deadlineMs);
  if (typeof (forceTimer as { unref?: () => void }).unref === 'function') {
    (forceTimer as { unref: () => void }).unref();
  }

  let exitCode = 0;
  try {
    deps.stopWorkers();
    if (deps.chatIo) {
      await new Promise<void>((resolve) => {
        deps.chatIo?.close(() => resolve());
      });
    }
    if (deps.httpServer) {
      await new Promise<void>((resolve) => {
        deps.httpServer?.close(() => resolve());
      });
    }
    await closeMongo();
  } catch (error) {
    exitCode = 1;
    logger.error('Error while shutting down', {
      message: error instanceof Error ? error.message : 'Unknown shutdown error',
    });
  } finally {
    clearTimer(forceTimer);
    exit(exitCode);
  }
}
