export const PROFIT_TIMEZONE = 'Asia/Yangon';
export const YANGON_OFFSET_MS = (6 * 60 + 30) * 60 * 1000;

export const PROFIT_RANGE_KEYS = ['last7Days', 'thisMonth', 'last30Days', 'allTime'] as const;
export type ProfitRangeKey = (typeof PROFIT_RANGE_KEYS)[number];

export const RECOGNIZED_ORDER_STATUSES = ['confirmed', 'processing', 'shipped', 'delivered'] as const;

export interface YangonYmd {
  year: number;
  month: number;
  day: number;
}

export interface ProfitWindow {
  range: ProfitRangeKey;
  timezone: typeof PROFIT_TIMEZONE;
  /** Inclusive lower bound. Null means all-time (still capped by `to`). */
  from: Date | null;
  /** Exclusive upper bound: start of tomorrow in Asia/Yangon. */
  to: Date;
  fromYmd: string | null;
  toYmd: string;
  /** Zero-fill template for bounded ranges. Empty for allTime. */
  days: string[];
}

export function yangonYmd(date: Date): YangonYmd {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: PROFIT_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const num = (type: Intl.DateTimeFormatPartTypes): number =>
    Number(parts.find((part) => part.type === type)?.value);
  return { year: num('year'), month: num('month'), day: num('day') };
}

export function formatYmd(ymd: YangonYmd): string {
  return `${ymd.year}-${String(ymd.month).padStart(2, '0')}-${String(ymd.day).padStart(2, '0')}`;
}

export function startOfYangonDay(ymd: YangonYmd): Date {
  return new Date(Date.UTC(ymd.year, ymd.month - 1, ymd.day) - YANGON_OFFSET_MS);
}

export function addCalendarDays(ymd: YangonYmd, days: number): YangonYmd {
  const utc = Date.UTC(ymd.year, ymd.month - 1, ymd.day + days);
  const next = new Date(utc);
  return {
    year: next.getUTCFullYear(),
    month: next.getUTCMonth() + 1,
    day: next.getUTCDate(),
  };
}

export function eachYmdInclusive(from: YangonYmd, to: YangonYmd): string[] {
  const days: string[] = [];
  const toKey = formatYmd(to);
  let cursor = from;
  for (let i = 0; i < 400; i += 1) {
    const key = formatYmd(cursor);
    days.push(key);
    if (key === toKey) break;
    cursor = addCalendarDays(cursor, 1);
  }
  return days;
}

export function resolveProfitWindow(range: ProfitRangeKey, now = new Date()): ProfitWindow {
  const today = yangonYmd(now);
  const to = startOfYangonDay(addCalendarDays(today, 1));
  const toYmd = formatYmd(today);

  if (range === 'allTime') {
    return {
      range,
      timezone: PROFIT_TIMEZONE,
      from: null,
      to,
      fromYmd: null,
      toYmd,
      days: [],
    };
  }

  const fromYmd =
    range === 'last7Days'
      ? addCalendarDays(today, -6)
      : range === 'last30Days'
        ? addCalendarDays(today, -29)
        : { year: today.year, month: today.month, day: 1 };

  return {
    range,
    timezone: PROFIT_TIMEZONE,
    from: startOfYangonDay(fromYmd),
    to,
    fromYmd: formatYmd(fromYmd),
    toYmd,
    days: eachYmdInclusive(fromYmd, today),
  };
}

export function fillDailySales(
  days: string[],
  buckets: Map<string, number>,
): Array<{ date: string; sales: number }> {
  if (days.length === 0) {
    return [...buckets.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, sales]) => ({ date, sales }));
  }
  return days.map((date) => ({ date, sales: buckets.get(date) ?? 0 }));
}
