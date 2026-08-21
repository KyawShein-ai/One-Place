import type { Request, Response } from 'express';
import mongoose from 'mongoose';

/** Mongo readyState: 1 = connected. */
export function isMongoReady(connection: Pick<typeof mongoose.connection, 'readyState'> = mongoose.connection): boolean {
  return connection.readyState === 1;
}

export function readinessPayload(connection: Pick<typeof mongoose.connection, 'readyState'> = mongoose.connection) {
  const mongoReady = isMongoReady(connection);
  return {
    ready: mongoReady,
    checks: {
      mongodb: mongoReady ? 'up' : 'down',
    },
    timestamp: new Date().toISOString(),
  };
}

export function sendReadinessResponse(
  res: Response,
  connection: Pick<typeof mongoose.connection, 'readyState'> = mongoose.connection,
): void {
  const data = readinessPayload(connection);
  if (data.ready) {
    res.status(200).json({ success: true, data });
    return;
  }
  res.status(503).json({
    success: false,
    error: {
      code: 'NOT_READY',
      message: 'Service is not ready.',
    },
    data,
  });
}

export function readyHandler(req: Request, res: Response): void {
  sendReadinessResponse(res);
}
