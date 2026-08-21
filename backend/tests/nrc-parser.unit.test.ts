import { describe, expect, it } from 'vitest';
import { extractNrcFields, parseNrcFromText } from '../src/modules/verification/nrc-parser';

describe('parseNrcFromText', () => {
  it('extracts Myanmar name and NRC ID from အမည် and အမှတ် fields', () => {
    const result = parseNrcFromText('အမည် = မောင်ကျော်ရှိန်း\nအမှတ် = ၅/ဖပန(နိုင်) ၁၁၆၃၄၈');
    expect(result.extractedName).toBe('မောင်ကျော်ရှိန်း');
    expect(result.formattedNrcNumber).toBe('၅/ဖပန(နိုင်) ၁၁၆၃၄၈');
  });

  it('extracts labeled fields on separate lines', () => {
    const result = parseNrcFromText('အမည်\nမောင်ကျော်ရှိန်း\nအမှတ်\n၅/ဖပန(နိုင်) ၁၁၆၃၄၈');
    expect(result.extractedName).toBe('မောင်ကျော်ရှိန်း');
    expect(result.formattedNrcNumber).toBe('၅/ဖပန(နိုင်) ၁၁၆၃၄၈');
  });

  it('normalizes OCR junk before နိုင် without Latinizing the ID', () => {
    const result = parseNrcFromText('အမည် မောင်ကျော်ရှိန်း\nအမှတ် ၅/ဖပန.နိုင်) ၁၁၆၃၄၈');
    expect(result.extractedName).toBe('မောင်ကျော်ရှိန်း');
    expect(result.formattedNrcNumber).toBe('၅/ဖပန(နိုင်) ၁၁၆၃၄၈');
  });

  it('does not take an unlabeled first Myanmar line as the name', () => {
    expect(() =>
      parseNrcFromText('နိုင်ငံသားစီစစ်ရေးကတ်\nအမှတ် ၅/ဖပန(နိုင်) ၁၁၆၃၄၈'),
    ).toThrow();
  });

  it('throws when NRC is missing', () => {
    expect(() => parseNrcFromText('No NRC in this payload')).toThrow('Unable to parse a valid NRC number');
  });

  it('reads the name after dotted fillers on the အမည် line', () => {
    const result = parseNrcFromText('အမည် ........\nမောင်ကျော်ရှိန်း\nအမှတ် ၅/ဖပန(နိုင်) ၁၁၆၃၄၈');
    expect(result.extractedName).toBe('မောင်ကျော်ရှိန်း');
    expect(result.formattedNrcNumber).toBe('၅/ဖပန(နိုင်) ၁၁၆၃၄၈');
  });

  it('does not use ဖခင်အမည် as the card name', () => {
    expect(() =>
      parseNrcFromText('အမည်\nဖခင်အမည် ဦးစောမောင်\nအမှတ် ၅/ဖပန(နိုင်) ၁၁၆၃၄၈'),
    ).toThrow('OCR could not read the Myanmar name');
  });

  it('merges labeled name and ID independently', () => {
    const nameOnly = extractNrcFields('အမည် မောင်ကျော်ရှိန်း\nဖခင်အမည် ဦးစောမောင်');
    const idOnly = extractNrcFields('အမှတ်: ၅ / ဖပန (နိုင်) ၁၁၆၃၄၈.');
    expect(nameOnly.extractedName).toBe('မောင်ကျော်ရှိန်း');
    expect(nameOnly.extractedNrcId).toBeUndefined();
    expect(idOnly.extractedNrcId).toBe('၅/ဖပန(နိုင်) ၁၁၆၃၄၈');
    expect(idOnly.extractedName).toBeUndefined();
  });

  it('reads အမှတ် after leading OCR junk and damaged နိုင်', () => {
    const fields = extractNrcFields(
      'a | အမှတ်: ၅ / ဖပန (: င်) ၁၁၆၃၄၈. §\n=  -မာင်ကျော်ရှုန်း |\nဖခင်အမည် ဦးစောမောင်',
    );
    expect(fields.extractedNrcId).toBe('၅/ဖပန(နိုင်) ၁၁၆၃၄၈');
    expect(fields.extractedName).toBe('မာင်ကျော်ရှုန်း');
  });

  it('reads ID when a dot or colon sits between နိုင် and the six digits', () => {
    const dotted = extractNrcFields(
      '— အမှတ်: ၅ / ဖပန (နိုင်) . ၁၁၆၃၄၈. (|\nA Ki   ..ဗာင်ကျော်ရိုန်း ..  |\nဖခင်အမည် ဦးစောမောင်',
    );
    expect(dotted.extractedNrcId).toBe('၅/ဖပန(နိုင်) ၁၁၆၃၄၈');
    expect(dotted.extractedName).toBe('ဗာင်ကျော်ရိုန်း');

    const colon = extractNrcFields('အမှတ်: ၅ / ဖပန (နိုင်): ၁၁၆၃၄၈.');
    expect(colon.extractedNrcId).toBe('၅/ဖပန(နိုင်) ၁၁၆၃၄၈');
  });

  it('keeps the longest Myanmar name run and drops Latin OCR junk', () => {
    const fields = extractNrcFields(
      'အမှတ်: ၅ / ဖပန (နိုင်). ၁၁၆၃၄၈ |B\nPN ည်  --ငဗာဦကျော်ရိန်း  |\nဖခင်အမည် ဦးစောမောင်',
    );
    expect(fields.extractedNrcId).toBe('၅/ဖပန(နိုင်) ၁၁၆၃၄၈');
    expect(fields.extractedName).toBe('ငဗာဦကျော်ရိန်း');
  });
});
