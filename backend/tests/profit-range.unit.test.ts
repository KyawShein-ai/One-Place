import { describe, expect, it } from 'vitest';
import {
  addCalendarDays,
  formatYmd,
  resolveProfitWindow,
  startOfYangonDay,
  yangonYmd,
} from '../src/modules/profits/profit.range';

describe('profit Asia/Yangon date windows', () => {
  it('treats Yangon midnight as 17:30 UTC the previous day', () => {
    const start = startOfYangonDay({ year: 2026, month: 8, day: 20 });
    expect(start.toISOString()).toBe('2026-08-19T17:30:00.000Z');
  });

  it('builds last7Days as 7 inclusive Yangon calendar days ending today', () => {
    const now = new Date('2026-08-20T04:00:00.000Z'); // 10:30 Yangon on 20 Aug
    const window = resolveProfitWindow('last7Days', now);
    expect(window.timezone).toBe('Asia/Yangon');
    expect(window.fromYmd).toBe('2026-08-14');
    expect(window.toYmd).toBe('2026-08-20');
    expect(window.days).toHaveLength(7);
    expect(window.days[0]).toBe('2026-08-14');
    expect(window.days[6]).toBe('2026-08-20');
    expect(window.from?.toISOString()).toBe('2026-08-13T17:30:00.000Z');
    expect(window.to.toISOString()).toBe('2026-08-20T17:30:00.000Z');
  });

  it('builds thisMonth from the 1st of the Yangon month', () => {
    const now = new Date('2026-08-20T04:00:00.000Z');
    const window = resolveProfitWindow('thisMonth', now);
    expect(window.fromYmd).toBe('2026-08-01');
    expect(window.days[0]).toBe('2026-08-01');
    expect(window.days.at(-1)).toBe('2026-08-20');
  });

  it('does not use a lower bound for allTime', () => {
    const window = resolveProfitWindow('allTime', new Date('2026-08-20T04:00:00.000Z'));
    expect(window.from).toBeNull();
    expect(window.days).toEqual([]);
  });

  it('maps instants just before Yangon midnight to the previous calendar day', () => {
    const justBefore = new Date('2026-08-19T17:29:59.999Z');
    expect(formatYmd(yangonYmd(justBefore))).toBe('2026-08-19');
    const atMidnight = new Date('2026-08-19T17:30:00.000Z');
    expect(formatYmd(yangonYmd(atMidnight))).toBe('2026-08-20');
  });

  it('adds calendar days across month boundaries', () => {
    expect(formatYmd(addCalendarDays({ year: 2026, month: 8, day: 1 }, -1))).toBe('2026-07-31');
  });
});
