import { AppError } from '../../common/errors/app-error';

interface ParsedNrc {
  formattedNrcNumber: string;
  extractedName?: string;
  confidence: number;
}

export interface ExtractedNrcFields {
  extractedName?: string;
  extractedNrcId?: string;
}

const digitClass = '[0-9\\u1040-\\u1049]';
const latinNrcPattern = new RegExp(
  `(\\d{1,2})\\s*[\\/|]\\s*([A-Za-z]{3,12})\\s*\\(\\s*([NnPp])\\s*\\)\\s*[\\/|]?\\s*(\\d{6})`,
);
const myanmarNrcPattern = new RegExp(
  `(${digitClass}{1,2})\\s*[\\/|]\\s*([\\u1000-\\u109F]{2,20})\\s*[\\(\\uFF08.,·•:：]?\\s*(နိုင်|န\\s*င်|:\\s*င်|[NnPp])\\s*[\\)\\uFF09]?\\s*[.\\-_·•:：\\/|]*\\s*(${digitClass}{6})`,
);

const NAME_LABEL = '(?:အမည်|အမည္|နာမည်)';
const ID_LABEL = '(?:အမှတ်|အမွတ္)';
const FATHER_LABEL = '(?:ဖခင်အမည်|ဖခင္အမည္)';
const OTHER_IDENTITY_LABEL =
  '(?:ဖခင်အမည်|ဖခင္အမည္|မွေးသက္ကရာဇ်|မွေးနေ့|လူမျိုး|အရပ်|ရာထူး|ရက်စွဲ)';
const FILLER = '^[.\\-_~=|:：•·\\s]+$';
const LABEL_PREFIX = '(?:^|[^\\u1000-\\u109F])';

function collapseWhitespace(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

function collapseMyanmarLetterSpacing(text: string): string {
  return text.replace(/([\u1000-\u109F])\s+(?=[\u1000-\u109F])/g, '$1');
}

function ocrLines(rawText: string): string[] {
  return rawText
    .split(/[\r\n]+/)
    .map((line) => collapseWhitespace(collapseMyanmarLetterSpacing(line)))
    .filter((line) => line.length > 0);
}

function isFiller(value: string): boolean {
  return !value || new RegExp(FILLER).test(value);
}

function hasLabel(line: string, label: string): boolean {
  return new RegExp(`${LABEL_PREFIX}(?:${label})`, 'i').test(line);
}

function fieldRemainder(line: string, label: string): string | undefined {
  const match = line.match(new RegExp(`${LABEL_PREFIX}(?:${label})\\s*[=:：\\-;]?\\s*(.*)$`, 'i'));
  if (!match) return undefined;
  return collapseWhitespace(match[1] ?? '');
}

function isNameLabelOnly(line: string): boolean {
  const remainder = fieldRemainder(line, NAME_LABEL);
  return remainder !== undefined && isFiller(remainder);
}

function isIdLabelOnly(line: string): boolean {
  const remainder = fieldRemainder(line, ID_LABEL);
  return remainder !== undefined && isFiller(remainder);
}

function isOtherIdentityLabel(line: string): boolean {
  return hasLabel(line, OTHER_IDENTITY_LABEL);
}

function isFatherNameLine(line: string): boolean {
  return hasLabel(line, FATHER_LABEL);
}

function extractFieldValue(
  lines: string[],
  label: string,
  otherIsLabel: (line: string) => boolean,
): string | undefined {
  for (let index = 0; index < lines.length; index += 1) {
    const remainder = fieldRemainder(lines[index], label);
    if (remainder === undefined) continue;
    if (remainder && !isFiller(remainder) && !otherIsLabel(remainder) && !isOtherIdentityLabel(remainder)) {
      return remainder;
    }
    const next = lines[index + 1];
    if (
      next &&
      !otherIsLabel(next) &&
      !isNameLabelOnly(next) &&
      !isIdLabelOnly(next) &&
      !isOtherIdentityLabel(next)
    ) {
      return next;
    }
  }
  return undefined;
}

function looksLikeMyanmarName(value: string): boolean {
  const letters = value.replace(/[\s.\-_'"’|]+/g, '');
  const myanmar = letters.match(/[\u1000-\u109F]/g) ?? [];
  const latin = letters.match(/[A-Za-z]/g) ?? [];
  const digits = letters.match(/[0-9\u1040-\u1049]/g) ?? [];
  if (myanmar.length < 2) return false;
  if (latin.length >= 3) return false;
  if (digits.length >= 4) return false;
  if (myanmar.length < letters.length * 0.6) return false;
  return true;
}

function isolateMyanmarNameRun(value: string): string | undefined {
  const stripped = value.replace(/^[A-Za-z0-9]+/, '');
  const runs = stripped.match(/[\u1000-\u109F]+(?:\s+[\u1000-\u109F]+)*/g) ?? [];
  let best: string | undefined;
  let bestCount = 0;
  for (const run of runs) {
    const compact = collapseMyanmarLetterSpacing(collapseWhitespace(run));
    const count = (compact.match(/[\u1000-\u109F]/g) ?? []).length;
    if (count >= 4 && count > bestCount) {
      best = compact;
      bestCount = count;
    }
  }
  return best;
}

function sanitizeNameCandidate(value: string): string | undefined {
  let cleaned = collapseMyanmarLetterSpacing(collapseWhitespace(value));
  cleaned = cleaned.replace(new RegExp(`^${NAME_LABEL}\\s*[=:：\\-]?\\s*`, 'i'), '');
  cleaned = cleaned.replace(new RegExp(`^${ID_LABEL}\\s*[=:：\\-]?\\s*`, 'i'), '');
  cleaned = cleaned.replace(/^[.\-_~=|:：•·\s]+/, '').replace(/[.\-_~=|:：•·\s]+$/, '').trim();
  cleaned = cleaned.replace(myanmarNrcPattern, '').replace(latinNrcPattern, '').trim();
  cleaned = cleaned.replace(/^[=\-:：]\s*/, '').trim();
  cleaned = cleaned.replace(/[|]+$/g, '').trim();
  if (isFatherNameLine(cleaned) || isOtherIdentityLabel(cleaned)) return undefined;
  cleaned = isolateMyanmarNameRun(cleaned) ?? cleaned;
  if (cleaned.length < 2 || cleaned.length > 80) return undefined;
  if (new RegExp(`^(${NAME_LABEL}|${ID_LABEL}|နိုင်ငံသား|name|nrc|id|card)$`, 'i').test(cleaned)) {
    return undefined;
  }
  if (!looksLikeMyanmarName(cleaned)) return undefined;
  return cleaned;
}

function normalizeNaing(raw: string): string {
  const compact = raw.replace(/\s+/g, '');
  if (/^[nN]$/.test(compact) || compact === 'နိုင်') return 'နိုင်';
  if (/င်/.test(compact)) return 'နိုင်';
  return compact;
}

function formatNrcMatch(match: RegExpMatchArray, myanmar: boolean): string {
  if (myanmar) {
    return `${match[1]}/${match[2]}(${normalizeNaing(match[3])}) ${match[4]}`;
  }
  return `${match[1].padStart(2, '0')}/${match[2].toUpperCase()}(${match[3].toUpperCase()})${match[4]}`;
}

function matchNrcIn(text: string): string | undefined {
  const myanmarMatch = text.match(myanmarNrcPattern);
  if (myanmarMatch) {
    return formatNrcMatch(myanmarMatch, true);
  }
  const latinMatch = text.match(latinNrcPattern);
  if (latinMatch) {
    return formatNrcMatch(latinMatch, false);
  }
  return undefined;
}

function extractNameBetweenIdAndFather(lines: string[]): string | undefined {
  let idIndex = -1;
  let fatherIndex = lines.length;
  for (let index = 0; index < lines.length; index += 1) {
    if (fieldRemainder(lines[index], ID_LABEL) !== undefined) idIndex = index;
    if (isFatherNameLine(lines[index]) && fatherIndex === lines.length) fatherIndex = index;
  }
  if (idIndex < 0 || fatherIndex <= idIndex + 1) return undefined;
  for (let index = idIndex + 1; index < fatherIndex; index += 1) {
    const line = lines[index];
    if (isOtherIdentityLabel(line) || isIdLabelOnly(line)) continue;
    const remainder = fieldRemainder(line, NAME_LABEL);
    const candidate = remainder && !isFiller(remainder) ? remainder : line;
    const name = sanitizeNameCandidate(candidate);
    if (name) return name;
  }
  return undefined;
}

function extractNameFromAmyei(rawText: string): string | undefined {
  const lines = ocrLines(rawText);
  const value = extractFieldValue(lines, NAME_LABEL, isIdLabelOnly);
  if (value && !isFatherNameLine(value)) {
    const labeled = sanitizeNameCandidate(value);
    if (labeled) return labeled;
  }
  return extractNameBetweenIdAndFather(lines);
}

function extractNrcIdFromAhmat(rawText: string): string | undefined {
  const lines = ocrLines(rawText);
  const value = extractFieldValue(lines, ID_LABEL, isNameLabelOnly);
  const fromField = value ? matchNrcIn(value) : undefined;
  if (fromField) return fromField;
  for (const line of lines) {
    if (fieldRemainder(line, ID_LABEL) === undefined) continue;
    const matched = matchNrcIn(line);
    if (matched) return matched;
  }
  return undefined;
}

export function extractNrcFields(rawText: string): ExtractedNrcFields {
  return {
    extractedName: extractNameFromAmyei(rawText),
    extractedNrcId: extractNrcIdFromAhmat(rawText),
  };
}

export function parseNrcFromText(rawText: string): ParsedNrc {
  const fields = extractNrcFields(rawText);
  if (!fields.extractedNrcId) {
    throw new AppError('Unable to parse a valid NRC number from OCR text.', 400, 'INVALID_NRC_TEXT');
  }

  if (!fields.extractedName) {
    throw new AppError(
      'OCR could not read the Myanmar name on the NRC. Choose a clearer front-side photo.',
      400,
      'NRC_NAME_NOT_FOUND',
    );
  }
  return {
    formattedNrcNumber: fields.extractedNrcId,
    extractedName: fields.extractedName,
    confidence: 0.9,
  };
}

export function mergeLabeledNrcText(
  name: string | undefined,
  nrcId: string | undefined,
  rawText: string,
): string {
  return [name ? `အမည် ${name}` : '', nrcId ? `အမှတ် ${nrcId}` : '', rawText]
    .filter((part) => part.length > 0)
    .join('\n');
}
