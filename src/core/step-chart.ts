import type { ISODate } from './dates';
import type { DayMap } from './types';

/** Only daily totals logged in the diary, including an explicit zero. */
export function recordedStepPoints(range: readonly ISODate[], days: DayMap) {
  return range.flatMap(d => {
    const v = days[d]?.steps;
    return v != null && Number.isInteger(v) && v >= 0 ? [{ d, v }] : [];
  });
}
