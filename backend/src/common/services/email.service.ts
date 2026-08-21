import nodemailer, { type Transporter } from 'nodemailer';
import { env } from '../../config/env';
import { logger } from '../../config/logger';
import { AppError } from '../errors/app-error';

export interface EmailService {
  sendRegistrationOtp(input: { to: string; fullName: string; otp: string }): Promise<void>;
  sendPasswordResetOtp(input: { to: string; fullName: string; otp: string }): Promise<void>;
}

export class NodemailerEmailService implements EmailService {
  private transporter: Transporter | null = null;

  private getTransporter(): Transporter {
    if (this.transporter) {
      return this.transporter;
    }

    const emailUser = env.EMAIL_USER ?? (env.NODE_ENV === 'test' ? 'test@oneplace.local' : undefined);
    const emailPassword = env.EMAIL_APP_PASSWORD ?? (env.NODE_ENV === 'test' ? 'test-app-password' : undefined);

    if (!emailUser || !emailPassword) {
      throw new AppError('Email service is not configured.', 500, 'EMAIL_SERVICE_NOT_CONFIGURED');
    }

    this.transporter = nodemailer.createTransport({
      service: 'gmail',
      auth: {
        user: emailUser,
        pass: emailPassword,
      },
    });

    return this.transporter;
  }

  async sendRegistrationOtp(input: { to: string; fullName: string; otp: string }): Promise<void> {
    const transporter = this.getTransporter();

    try {
      await transporter.sendMail({
        from: env.EMAIL_USER,
        to: input.to,
        subject: 'One Place registration verification code',
        text: [
          `Hello ${input.fullName},`,
          '',
          `Your One Place registration verification code is: ${input.otp}`,
          '',
          `This code expires in ${env.REGISTRATION_OTP_EXPIRES_MINUTES} minutes.`,
          'If you did not request this, please ignore this email.',
        ].join('\n'),
      });
    } catch (error) {
      logger.error('Failed to send registration OTP email', {
        message: error instanceof Error ? error.message : 'Unknown email error',
      });
      throw new AppError('Unable to send verification email right now. Please try again.', 503, 'EMAIL_DELIVERY_FAILED');
    }
  }

  async sendPasswordResetOtp(input: { to: string; fullName: string; otp: string }): Promise<void> {
    const transporter = this.getTransporter();

    try {
      await transporter.sendMail({
        from: env.EMAIL_USER,
        to: input.to,
        subject: 'One Place password reset code',
        text: [
          `Hello ${input.fullName},`,
          '',
          `Your One Place password reset verification code is: ${input.otp}`,
          '',
          `This code expires in ${env.RESET_OTP_EXPIRES_MINUTES} minutes.`,
          'If you did not request this, please ignore this email.',
        ].join('\n'),
      });
    } catch (error) {
      logger.error('Failed to send password reset OTP email', {
        message: error instanceof Error ? error.message : 'Unknown email error',
      });
      throw new AppError('Unable to send verification email right now. Please try again.', 503, 'EMAIL_DELIVERY_FAILED');
    }
  }
}
