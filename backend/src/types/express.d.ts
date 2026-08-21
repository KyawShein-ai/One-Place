import type { JwtPayload } from '../modules/auth/auth.types';
import type { UserDocument } from '../modules/users/user.model';

declare global {
  namespace Express {
    interface Request {
      user?: JwtPayload;
      currentUserDoc?: UserDocument;
      /** How the request was authenticated. Used for CSRF gating. */
      authSource?: 'bearer' | 'cookie';
    }
  }
}

export {};
