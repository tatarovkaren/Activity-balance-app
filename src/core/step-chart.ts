import type { ISODate } from './dates';
import type { DayMap } from './types';

/** Only daily totals logged in the diary, including an explicit zero. */
export function recordedStepPoints(range: readonly ISODate[], days: DayMap) {
  return range.flatMap(d => {
    const v = days[d]?.steps;
    return v != null && Number.isInteger(v) && v >= 0 ? [{ d, v }] : [];
  });
}

/** Median of logged daily totals in the caller's already selected range. */
export function medianRecordedSteps(points: readonly { v: number }[]): number | null {
  if (!points.length) return null;
  const values = points.map(p => p.v).sort((a, b) => a - b);
  const pivot = Math.floor(values.length / 2);
  return values.length % 2 ? values[pivot] : (values[pivot - 1] + values[pivot]) / 2;
}
