import type { ReportGrouping } from '@stockwise/shared';

/** Quick periods for the sales report; `custom` uses the two date inputs. */
export const PERIOD_PRESETS = [
  'today',
  'last7',
  'thisWeek',
  'thisMonth',
  'lastMonth',
  'last30',
  'custom',
] as const;
export type PeriodPreset = (typeof PERIOD_PRESETS)[number];

/** Today in the business's timezone, as YYYY-MM-DD (en-CA formats dates that way). */
export function localToday(timeZone: string, now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

/** Calendar arithmetic on YYYY-MM-DD strings, independent of the browser's timezone. */
export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function mondayOf(date: string): string {
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay(); // 0 = Sunday
  return addDays(date, -((weekday + 6) % 7));
}

/** The from/to dates of a preset, both inclusive, and the grouping that suits it best. */
export function presetRange(
  preset: Exclude<PeriodPreset, 'custom'>,
  today: string,
): { from: string; to: string; groupBy: ReportGrouping } {
  const monthStart = `${today.slice(0, 8)}01`;
  switch (preset) {
    case 'today':
      return { from: today, to: today, groupBy: 'day' };
    case 'last7':
      return { from: addDays(today, -6), to: today, groupBy: 'day' };
    case 'thisWeek':
      return { from: mondayOf(today), to: today, groupBy: 'day' };
    case 'thisMonth':
      return { from: monthStart, to: today, groupBy: 'day' };
    case 'lastMonth': {
      const lastDay = addDays(monthStart, -1);
      return { from: `${lastDay.slice(0, 8)}01`, to: lastDay, groupBy: 'day' };
    }
    case 'last30':
      return { from: addDays(today, -29), to: today, groupBy: 'day' };
  }
}

/**
 * Bar heights as a share of the tallest bar (0–1). Display geometry only: the amounts shown
 * next to the bars come from the API as exact decimal strings.
 */
export function barScale(values: string[]): number[] {
  const nums = values.map((v) => Math.max(0, Number(v)));
  const max = Math.max(...nums, 0);
  return nums.map((n) => (max > 0 ? n / max : 0));
}
