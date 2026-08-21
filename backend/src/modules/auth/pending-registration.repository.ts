import { PendingRegistrationModel, type PendingRegistrationDocument } from './pending-registration.model';

interface CreatePendingRegistrationInput {
  fullName: string;
  phone: string;
  email: string;
  passwordHash: string;
  otpHash: string;
  acceptedTermsAt: Date;
  acceptedPrivacyPolicyAt: Date;
  expiresAt: Date;
  resendAvailableAt: Date;
}

export class PendingRegistrationRepository {
  async findByEmail(email: string): Promise<PendingRegistrationDocument | null> {
    return PendingRegistrationModel.findOne({ email: email.toLowerCase() }).exec();
  }

  async findByPhone(phone: string): Promise<PendingRegistrationDocument | null> {
    return PendingRegistrationModel.findOne({ phone }).exec();
  }

  async create(input: CreatePendingRegistrationInput): Promise<PendingRegistrationDocument> {
    return PendingRegistrationModel.create(input);
  }

  async updateOtp(
    id: string,
    input: Pick<CreatePendingRegistrationInput, 'otpHash' | 'expiresAt' | 'resendAvailableAt'>,
  ): Promise<void> {
    await PendingRegistrationModel.findByIdAndUpdate(
      id,
      {
        $set: {
          otpHash: input.otpHash,
          expiresAt: input.expiresAt,
          resendAvailableAt: input.resendAvailableAt,
          failedAttempts: 0,
        },
      },
      { runValidators: true },
    ).exec();
  }

  async incrementAttempts(id: string, failedAttempts: number): Promise<void> {
    await PendingRegistrationModel.findByIdAndUpdate(
      id,
      { $set: { failedAttempts } },
      { runValidators: true },
    ).exec();
  }

  async deleteById(id: string): Promise<void> {
    await PendingRegistrationModel.findByIdAndDelete(id).exec();
  }
}
