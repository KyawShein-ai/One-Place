import fs from 'fs';
import { createHash } from 'crypto';
import { cert, getApps, initializeApp, type App } from 'firebase-admin/app';
import { getMessaging, type BatchResponse } from 'firebase-admin/messaging';
import { env } from '../../config/env';
import { logger } from '../../config/logger';

let app: App | undefined;

export function tokenFingerprint(token: string): string {
  return createHash('sha256').update(token).digest('hex').slice(0, 12);
}

export function initFirebaseAdmin(): boolean {
  if (app || getApps().length > 0) {
    app = getApps()[0];
    return true;
  }
  if (!env.FCM_ENABLED) {
    logger.warn('FCM disabled via FCM_ENABLED=false');
    return false;
  }
  if (env.NODE_ENV === 'test') {
    return false;
  }

  try {
    if (!fs.existsSync(env.FIREBASE_CREDENTIALS_PATH)) {
      logger.warn('Firebase credentials file missing; FCM disabled.', {
        path: env.FIREBASE_CREDENTIALS_PATH,
      });
      return false;
    }

    const raw = fs.readFileSync(env.FIREBASE_CREDENTIALS_PATH, 'utf8');
    const serviceAccount = JSON.parse(raw) as {
      project_id: string;
      client_email: string;
      private_key: string;
    };
    app = initializeApp({
      credential: cert({
        projectId: serviceAccount.project_id,
        clientEmail: serviceAccount.client_email,
        privateKey: serviceAccount.private_key,
      }),
    });
    logger.info('Firebase Admin initialized.', {
      projectId: serviceAccount.project_id,
    });
    return true;
  } catch (error) {
    logger.error('Failed to initialize Firebase Admin.', {
      message: error instanceof Error ? error.message : String(error),
    });
    return false;
  }
}

export type PushPayload = {
  tokens: string[];
  title: string;
  body: string;
  data?: Record<string, string>;
  notificationTag?: string;
};

export type PushSendResult = {
  successCount: number;
  failureCount: number;
  invalidTokens: string[];
  successfulTokens: string[];
  retryableTokens: string[];
  messageIds: string[];
};

export class FcmService {
  async send(payload: PushPayload): Promise<PushSendResult> {
    if (!payload.tokens.length) {
      return {
        successCount: 0,
        failureCount: 0,
        invalidTokens: [],
        successfulTokens: [],
        retryableTokens: [],
        messageIds: [],
      };
    }

    if (!app && !initFirebaseAdmin()) {
      logger.warn('[W3][FCM][SEND_FAILURE] Firebase not initialized.');
      return {
        successCount: 0,
        failureCount: payload.tokens.length,
        invalidTokens: [],
        successfulTokens: [],
        retryableTokens: payload.tokens,
        messageIds: [],
      };
    }

    logger.info('[W3][FCM][SEND]', {
      tokenCount: payload.tokens.length,
      tokenFingerprints: payload.tokens.slice(0, 5).map(tokenFingerprint),
    });

    let response: BatchResponse;
    try {
      // Keep an Android `notification` block so OEM freezers (e.g. Oppo ColorHans)
      // still display the alert when the app process is frozen. Data extras carry
      // productId for tap navigation; Flutter also renders local notifications in
      // foreground and captures launch/local-notification payloads as fallback.
      response = await getMessaging(app).sendEachForMulticast({
        tokens: payload.tokens,
        notification: {
          title: payload.title,
          body: payload.body,
        },
        data: {
          ...(payload.data ?? {}),
          title: payload.title,
          body: payload.body,
        },
        android: {
          priority: 'high',
          notification: {
            channelId: 'one_place_alerts',
            sound: 'default',
            clickAction: 'FLUTTER_NOTIFICATION_CLICK',
            ...(payload.notificationTag && { tag: payload.notificationTag }),
          },
        },
      });
    } catch (error) {
      logger.error('[W3][FCM][ERROR]', {
        tokenCount: payload.tokens.length,
        message: error instanceof Error ? error.message : String(error),
      });
      throw error;
    }

    const invalidTokens: string[] = [];
    const successfulTokens: string[] = [];
    const retryableTokens: string[] = [];
    const messageIds: string[] = [];
    response.responses.forEach((item, index) => {
      if (item.success) {
        successfulTokens.push(payload.tokens[index]);
        if (item.messageId) messageIds.push(item.messageId);
      }
      if (!item.success) {
        const code = item.error?.code ?? '';
        logger.warn('[W3][FCM][SEND_FAILURE]', {
          code,
          tokenFingerprint: tokenFingerprint(payload.tokens[index]),
          message: item.error?.message?.slice(0, 200),
        });
        if (
          code.includes('registration-token-not-registered') ||
          code.includes('invalid-registration-token')
        ) {
          invalidTokens.push(payload.tokens[index]);
        } else {
          retryableTokens.push(payload.tokens[index]);
        }
      }
    });

    if (response.successCount > 0) {
      logger.info('[W3][FCM][SEND_SUCCESS]', {
        successCount: response.successCount,
        failureCount: response.failureCount,
        messageIds: messageIds.slice(0, 3),
      });
    }
    logger.info('[W3][FCM][RESULT]', {
      successCount: response.successCount,
      failureCount: response.failureCount,
      invalidTokenCount: invalidTokens.length,
    });

    return {
      successCount: response.successCount,
      failureCount: response.failureCount,
      invalidTokens,
      successfulTokens,
      retryableTokens,
      messageIds,
    };
  }
}
