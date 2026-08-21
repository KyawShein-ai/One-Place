import type { Request, Response } from 'express';
import * as jwt from 'jsonwebtoken';
import { AppError } from '../../common/errors/app-error';
import { extractIpAddress, resolveAuditDevice } from '../../common/utils/request-context';
import { UserService } from '../users/user.service';
import {
  clearAdminAccessCookie,
  createAdminCsrfToken,
  setAdminAccessCookie,
} from './admin-auth-cookies';
import { AuthService } from './auth.service';
import type { JwtPayload } from './auth.types';

function resolveDeviceMetadata(req: Request): { deviceId?: string; deviceName?: string; platform?: string } {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const userAgent = typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : undefined;

  return {
    deviceId: typeof body.deviceId === 'string' ? body.deviceId : undefined,
    deviceName: typeof body.deviceName === 'string' ? body.deviceName : userAgent,
    platform: typeof body.platform === 'string' ? body.platform : undefined,
  };
}

export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly userService: UserService,
  ) {}

  register = async (req: Request, res: Response): Promise<void> => {
    await this.authService.register(req.body, {
      ipAddress: extractIpAddress(req),
      device: resolveAuditDevice(req),
    });
    res.status(202).json({
      success: true,
      message: 'Verification code sent. Please verify your email to activate the account.',
    });
  };

  resendRegistrationOtp = async (req: Request, res: Response): Promise<void> => {
    await this.authService.resendRegistrationOtp(req.body.email, {
      ipAddress: extractIpAddress(req),
      device: resolveAuditDevice(req),
    });
    res.status(200).json({
      success: true,
      message: 'A new registration verification code has been sent.',
    });
  };

  verifyRegistrationOtp = async (req: Request, res: Response): Promise<void> => {
    const data = await this.authService.verifyRegistrationOtp(req.body.email, req.body.otp, {
      ipAddress: extractIpAddress(req),
      device: resolveAuditDevice(req),
    });
    res.status(201).json({
      success: true,
      message: 'Account created successfully.',
      data,
    });
  };

  login = async (req: Request, res: Response): Promise<void> => {
    const data = await this.authService.login(
      req.body,
      resolveDeviceMetadata(req),
      extractIpAddress(req),
      resolveAuditDevice(req),
    );
    res.status(200).json({ success: true, data });
  };

  /**
   * Admin SPA login: establishes httpOnly access cookie + returns CSRF synchronizer
   * token in JSON. Does not expose access/refresh tokens to JavaScript.
   */
  adminLogin = async (req: Request, res: Response): Promise<void> => {
    const device = resolveDeviceMetadata(req);
    const data = await this.authService.login(
      req.body,
      {
        ...device,
        platform: device.platform ?? 'admin-web',
        deviceName: device.deviceName ?? 'Admin Web',
      },
      extractIpAddress(req),
      resolveAuditDevice(req),
    );

    const payload = jwt.decode(data.accessToken) as JwtPayload | null;
    if (!payload?.sid || !payload.sub) {
      throw new AppError('Unable to establish admin session.', 500, 'INTERNAL_SERVER_ERROR');
    }

    if (data.user.role !== 'admin') {
      await this.authService.logout(payload.sid, {
        userId: payload.sub,
        ipAddress: extractIpAddress(req),
        device: resolveAuditDevice(req),
      });
      throw new AppError('Admin access required.', 403, 'FORBIDDEN');
    }

    setAdminAccessCookie(res, data.accessToken);
    const csrfToken = createAdminCsrfToken(payload.sid, payload.sub);

    res.status(200).json({
      success: true,
      data: {
        user: data.user,
        csrfToken,
      },
    });
  };

  adminCsrf = async (req: Request, res: Response): Promise<void> => {
    const sid = req.user?.sid;
    const sub = req.user?.sub;
    if (!sid || !sub) {
      throw new AppError('Unauthorized request.', 401, 'UNAUTHORIZED');
    }
    res.status(200).json({
      success: true,
      data: { csrfToken: createAdminCsrfToken(sid, sub) },
    });
  };

  adminLogout = async (req: Request, res: Response): Promise<void> => {
    await this.authService.logout(req.user?.sid, {
      userId: req.user!.sub,
      ipAddress: extractIpAddress(req),
      device: resolveAuditDevice(req),
    });
    clearAdminAccessCookie(res);
    res.status(200).json({ success: true, message: 'Logged out successfully.' });
  };

  refreshSession = async (req: Request, res: Response): Promise<void> => {
    const data = await this.authService.refreshSession(
      req.body.refreshToken,
      resolveDeviceMetadata(req),
      extractIpAddress(req),
      resolveAuditDevice(req),
    );
    res.status(200).json({ success: true, data });
  };

  logout = async (req: Request, res: Response): Promise<void> => {
    await this.authService.logout(req.user?.sid, {
      userId: req.user!.sub,
      ipAddress: extractIpAddress(req),
      device: resolveAuditDevice(req),
    });
    clearAdminAccessCookie(res);
    res.status(200).json({ success: true, message: 'Logged out successfully.' });
  };

  logoutAll = async (req: Request, res: Response): Promise<void> => {
    await this.authService.logoutAll(req.user!.sub, {
      userId: req.user!.sub,
      ipAddress: extractIpAddress(req),
      device: resolveAuditDevice(req),
    });
    clearAdminAccessCookie(res);
    res.status(200).json({ success: true, message: 'Logged out from all devices.' });
  };

  listSessions = async (req: Request, res: Response): Promise<void> => {
    const data = await this.authService.listSessions(req.user!.sub, req.user?.sid);
    res.status(200).json({ success: true, data });
  };

  requestPasswordResetOtp = async (req: Request, res: Response): Promise<void> => {
    await this.authService.requestPasswordResetOtp(req.body.email, {
      ipAddress: extractIpAddress(req),
      device: resolveAuditDevice(req),
    });
    res.status(200).json({
      success: true,
      message: 'If the email exists, a verification code has been sent.',
    });
  };

  resendPasswordResetOtp = async (req: Request, res: Response): Promise<void> => {
    await this.authService.resendPasswordResetOtp(req.body.email, {
      ipAddress: extractIpAddress(req),
      device: resolveAuditDevice(req),
    });
    res.status(200).json({
      success: true,
      message: 'If the email exists, a new verification code has been sent.',
    });
  };

  verifyPasswordResetOtp = async (req: Request, res: Response): Promise<void> => {
    const data = await this.authService.verifyPasswordResetOtp(req.body.email, req.body.otp, {
      ipAddress: extractIpAddress(req),
      device: resolveAuditDevice(req),
    });
    res.status(200).json({
      success: true,
      message: 'Verification successful.',
      data,
    });
  };

  resetPassword = async (req: Request, res: Response): Promise<void> => {
    await this.authService.resetPassword(req.body.email, req.body.resetToken, req.body.password, {
      ipAddress: extractIpAddress(req),
      device: resolveAuditDevice(req),
    });
    res.status(200).json({
      success: true,
      message: 'Password reset successful.',
    });
  };

  me = async (req: Request, res: Response): Promise<void> => {
    const profile = req.currentUserDoc
      ? this.userService.toProfile(req.currentUserDoc)
      : await this.userService.getById(req.user!.sub);
    res.status(200).json({ success: true, data: profile });
  };
}
