import compression from 'compression';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import fs from 'fs';
import helmet from 'helmet';
import morgan from 'morgan';
import { env } from './config/env';
import { errorHandler } from './common/middlewares/error-handler';
import { notFoundHandler } from './common/middlewares/not-found';
import {
  authIpRateLimiter,
  checkoutPaymentRateLimiter,
  storeDiscoveryRateLimiter,
  uploadRateLimiter,
} from './common/middlewares/rate-limiters';
import { getObjectStorage } from './modules/storage/create-storage';
import { LocalDiskStorage } from './modules/storage/local-disk.storage';
import { servePublicUpload } from './modules/storage/serve-public-upload';
import { apiRouter } from './routes';

export function createApp() {
  const app = express();

  app.disable('x-powered-by');

  app.set('trust proxy', env.NODE_ENV === 'production' ? 1 : 0);

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );
  app.use(
    cors({
      origin: env.CORS_ORIGIN === '*' ? true : env.CORS_ORIGIN.split(',').map((item) => item.trim()),
      credentials: env.CORS_ORIGIN !== '*',
    }),
  );
  app.use(compression());
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: false, limit: '1mb' }));
  app.use(cookieParser());
  if (env.NODE_ENV !== 'test') {
    app.use(morgan(env.NODE_ENV === 'production' ? 'combined' : 'dev'));
  }

  // Private documents are never statically exposed.
  app.use('/uploads/private', (_req, res) => {
    res.status(404).json({
      success: false,
      error: { code: 'NOT_FOUND', message: 'The requested item was not found.' },
    });
  });

  // Public uploads: local disk static OR S3-compatible proxy (resolved per request).
  app.use('/uploads', (req, res, next) => {
    const storage = getObjectStorage();
    if (storage instanceof LocalDiskStorage) {
      const uploadsPath = storage.getRoot();
      if (!fs.existsSync(uploadsPath)) fs.mkdirSync(uploadsPath, { recursive: true });
      return express.static(uploadsPath, {
        maxAge: '7d',
        fallthrough: true,
      })(req, res, next);
    }
    void servePublicUpload(req, res, next);
  });

  app.use('/api/v1/auth', authIpRateLimiter);
  app.use('/api/v1/checkout', checkoutPaymentRateLimiter);
  app.use('/api/v1/payments', checkoutPaymentRateLimiter);
  app.use('/api/v1/business/stores', storeDiscoveryRateLimiter);
  app.use('/api/v1/upload', uploadRateLimiter);

  app.use('/api/v1', apiRouter);
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
