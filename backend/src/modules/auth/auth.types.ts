export type UserRole = 'buyer' | 'seller' | 'admin';

export interface JwtPayload {
  sub: string;
  email: string;
  role: UserRole;
  sid?: string;
}
