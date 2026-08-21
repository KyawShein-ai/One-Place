import fs from 'fs';
import path from 'path';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { UserRepository } from '../src/modules/users/user.repository';
import { UserModel } from '../src/modules/users/user.model';
import { ensureMyanmarTessdata } from '../src/modules/verification/ocr/ensure-tessdata';
import { TesseractOcrProvider } from '../src/modules/verification/ocr/tesseract-ocr-provider';
import { parseNrcFromText } from '../src/modules/verification/nrc-parser';

const fixturePath = path.resolve(__dirname, 'fixtures', 'myanmar-nrc-labels.png');

let mongo: MongoMemoryServer;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});

describe('NRC OCR runtime', () => {
  it('loads local mya+eng traineddata, recognizes a Myanmar NRC fixture, and updates the same User', async () => {
    expect(fs.existsSync(fixturePath)).toBe(true);
    const original = fs.readFileSync(fixturePath);
    expect(original.length).toBeGreaterThan(100);
    expect(original[0]).toBe(0x89);
    expect(original[1]).toBe(0x50);

    const langPath = await ensureMyanmarTessdata();
    expect(fs.existsSync(path.join(langPath, 'mya.traineddata.gz'))).toBe(true);
    expect(fs.existsSync(path.join(langPath, 'eng.traineddata.gz'))).toBe(true);

    const provider = new TesseractOcrProvider();
    const ocr = await provider.extractTextFromImage({
      imageBase64: original.toString('base64'),
    });
    const text = ocr.text;
    expect(text.length).toBeGreaterThan(0);
    expect((text.match(/[\u1000-\u109F]/g) ?? []).length).toBeGreaterThan(4);
    expect(/အမည်|အမည္/.test(text)).toBe(true);
    expect(/အမှတ်|အမွတ္/.test(text)).toBe(true);

    const parsed = parseNrcFromText(text);
    expect(parsed.extractedName && parsed.extractedName.length >= 2).toBe(true);
    expect(/[\u1000-\u109F]/.test(parsed.extractedName ?? '')).toBe(true);
    expect(/[\u1040-\u1049]/.test(parsed.formattedNrcNumber)).toBe(true);
    expect(parsed.formattedNrcNumber.includes('နိုင်')).toBe(true);
    expect(parsed.formattedNrcNumber.includes('(N)')).toBe(false);

    const user = await UserModel.create({
      fullName: 'NRC Runtime User',
      email: 'nrc-runtime@oneplace.test',
      passwordHash: 'hash',
      role: 'buyer',
      verifiedEmail: true,
    });
    const sameId = user._id.toString();
    const repo = new UserRepository();
    await repo.markNrcVerificationPending(
      sameId,
      text,
      parsed.formattedNrcNumber,
      parsed.confidence,
      `/uploads/private/${sameId}/nrc.png`,
      parsed.extractedName,
      parsed.formattedNrcNumber,
    );
    const updated = await UserModel.findById(sameId).exec();
    expect(updated?._id.toString()).toBe(sameId);
    expect(updated?.nrcVerification.status).toBe('pending');
    expect(updated?.nrcVerification.extractedName).toBe(parsed.extractedName);
    expect(updated?.nrcVerification.extractedNrcId).toBe(parsed.formattedNrcNumber);
    expect(await UserModel.countDocuments().exec()).toBe(1);
  }, 180_000);

  it('does not mark verification successful when the name field is missing', () => {
    expect(() => parseNrcFromText('အမှတ် ၅/ဖပန(နိုင်) ၁၁၆၃၄၈')).toThrow();
  });
});
