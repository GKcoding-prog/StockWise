import { describe, expect, it } from 'vitest';
import { addDays, barScale, localToday, presetRange } from './report-rules';

describe('localToday', () => {
  it("uses the business's timezone, not the browser's", () => {
    // 23:30 UTC on 16 Dec is already 17 Dec in Bujumbura (UTC+2).
    const now = new Date('2026-12-16T23:30:00Z');
    expect(localToday('Africa/Bujumbura', now)).toBe('2026-12-17');
    expect(localToday('UTC', now)).toBe('2026-12-16');
  });
});

describe('addDays', () => {
  it('crosses months and years', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28');
  });
});

describe('presetRange', () => {
  const wednesday = '2026-12-16';

  it('gives the last 7 days including today', () => {
    expect(presetRange('last7', wednesday)).toEqual({
      from: '2026-12-10',
      to: '2026-12-16',
      groupBy: 'day',
    });
  });

  it('starts this week on Monday', () => {
    expect(presetRange('thisWeek', wednesday).from).toBe('2026-12-14');
  });

  it('covers the whole of last month, also across a year', () => {
    expect(presetRange('lastMonth', wednesday)).toMatchObject({
      from: '2026-11-01',
      to: '2026-11-30',
    });
    expect(presetRange('lastMonth', '2027-01-05')).toMatchObject({
      from: '2026-12-01',
      to: '2026-12-31',
    });
  });

  it('starts this month on the 1st', () => {
    expect(presetRange('thisMonth', wednesday).from).toBe('2026-12-01');
  });
});

describe('barScale', () => {
  it('scales to the tallest bar and handles all zeros', () => {
    expect(barScale(['50.00', '100.00', '0.00'])).toEqual([0.5, 1, 0]);
    expect(barScale(['0.00', '0.00'])).toEqual([0, 0]);
  });
});
