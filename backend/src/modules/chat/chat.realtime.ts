import type { Server as HttpServer } from 'http';
import { Server } from 'socket.io';
import * as jwt from 'jsonwebtoken';
import { env } from '../../config/env';
import { logger } from '../../config/logger';
import { SessionRepository } from '../auth/session.repository';
import type { JwtPayload } from '../auth/auth.types';
import { UserRepository } from '../users/user.repository';
import { chatService } from './chat.routes';
import type { MessageDto } from './chat.service';

const sessionRepository = new SessionRepository();
const userRepository = new UserRepository();

export type ChatSocketServer = Server;

export function isEligibleChatSocketUser(user: {
  status?: string;
  verifiedEmail?: boolean;
} | null | undefined): boolean {
  if (!user) return false;
  if ((user.status ?? 'ACTIVE') !== 'ACTIVE') return false;
  if (!user.verifiedEmail) return false;
  return true;
}

export function attachChatRealtime(httpServer: HttpServer): ChatSocketServer {
  const io = new Server(httpServer, {
    path: '/socket.io',
    cors: {
      origin: env.CORS_ORIGIN === '*' ? true : env.CORS_ORIGIN.split(',').map((item) => item.trim()),
      credentials: env.CORS_ORIGIN !== '*',
    },
  });

  io.use(async (socket, next) => {
    try {
      const token =
        (typeof socket.handshake.auth?.token === 'string' && socket.handshake.auth.token) ||
        (typeof socket.handshake.headers.authorization === 'string'
          ? socket.handshake.headers.authorization.replace(/^Bearer\s+/i, '')
          : '');

      if (!token) {
        next(new Error('UNAUTHORIZED'));
        return;
      }

      const payload = jwt.verify(token, env.JWT_ACCESS_SECRET, {
        algorithms: ['HS256'],
      }) as JwtPayload;

      if (!payload.sid || !payload.sub) {
        next(new Error('UNAUTHORIZED'));
        return;
      }

      const session = await sessionRepository.findById(payload.sid);
      if (!session || session.expiresAt <= new Date() || String(session.userId) !== String(payload.sub)) {
        next(new Error('UNAUTHORIZED'));
        return;
      }

      const user = await userRepository.findById(payload.sub);
      if (!isEligibleChatSocketUser(user)) {
        next(new Error('UNAUTHORIZED'));
        return;
      }

      socket.data.userId = payload.sub;
      next();
    } catch {
      next(new Error('UNAUTHORIZED'));
    }
  });

  io.on('connection', (socket) => {
    const userId = String(socket.data.userId ?? '');
    logger.info('Chat socket connected', { userId, socketId: socket.id });

    socket.on('conversation:join', async (payload: { conversationId?: string }, ack?: (r: unknown) => void) => {
      try {
        const conversationId = payload?.conversationId;
        if (!conversationId) {
          ack?.({ ok: false, error: 'INVALID_PAYLOAD' });
          return;
        }
        await chatService.requireMember(userId, conversationId);
        await socket.join(`conversation:${conversationId}`);
        ack?.({ ok: true });
      } catch {
        ack?.({ ok: false, error: 'FORBIDDEN' });
      }
    });

    socket.on('conversation:leave', async (payload: { conversationId?: string }) => {
      const conversationId = payload?.conversationId;
      if (conversationId) {
        await socket.leave(`conversation:${conversationId}`);
      }
    });

    socket.on('disconnect', () => {
      logger.info('Chat socket disconnected', { userId, socketId: socket.id });
    });
  });

  chatService.setMessageEmitter((conversationId: string, message: MessageDto) => {
    io.to(`conversation:${conversationId}`).emit('message:new', message);
  });

  return io;
}
