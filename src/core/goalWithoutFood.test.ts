import { describe, expect, it } from 'vitest';
import { shiftDate } from './dates';
import { demoDays, demoProfile } from './demo';
import { goalWithoutFood } from './goalWithoutFood';
import { DEFAULT_PROFILE, type DayMap, type Profile } from './types';

const day = '2026-10-01';
const asOf = shiftDate(day, 100);
const history = (fn: (i: number) => number, n = 145): DayMap => Object.fromEntries(
  Array.from({ length: n }, (_, i) => [shiftDate(day, i), { weight: fn(i) }]),
);
const p = (goalWeightKg: number, mode: 'deficit' | 'surplus' | 'maintain' = 'deficit'): Profile => ({
  ...DEFAULT_PROFILE, trackingMode: 'withoutFood', goalWeightKg,
  goals: [{ start: day, mode, by: 'user' }],
});

describe('goal range without food', () => {
  it.each([-.07, .07])('contains the goal crossing on held-out steady paths (%s kg/day)', slope => {
    for (const [cutoff, extra] of [[78, 16], [88, 19], [98, 22], [108, 26]]) {
      const stream = history(i => 80 + slope * i + .05 * Math.sin(i));
      const target = 80 + slope * (cutoff + extra);
      const date = shiftDate(day, cutoff);
      const mode = slope < 0 ? 'deficit' : 'surplus';
      const profile = p(target, mode);
      const result = goalWithoutFood(stream, {}, profile, date);
      const pastOnly = Object.fromEntries(Object.entries(stream).filter(([d]) => d <= date));
      expect(result).not.toBeNull();
      expect(result).toEqual(goalWithoutFood(pastOnly, {}, profile, date));
      const crossing = Object.entries(stream).find(([d, e]) => d > date && (slope < 0 ? e.weight! <= target : e.weight! >= target))?.[0];
      expect(crossing! >= result!.from && crossing! <= result!.to).toBe(true);
    }
  });
  it('withholds a date for sparse, flat, stale, or recently reversed data', () => {
    const profile = p(71);
    const sparse = Object.fromEntries(Object.entries(history(i => 80 - .07 * i)).filter((_, i) => i % 7 === 0));
    const stale = history(i => 80 - .07 * i, 91);
    const reversed = history(i => i < 92 ? 80 - .07 * i : 80 - .07 * 92 + (i - 92) * .19);
    for (const days of [sparse, stale, reversed, history(i => 73 + .15 * Math.sin(i))]) {
      expect(goalWithoutFood(days, {}, profile, asOf)).toBeNull();
    }
  });
  it('does not suggest a date for maintenance, minors, already-reached goals, or long horizons', () => {
    const days = history(i => 80 - .07 * i);
    for (const profile of [p(71, 'maintain'), p(75), p(65), {...p(71), birthDate:'2015-01-01'}, {...p(71), supervisedOnboarding:true}]) {
      expect(goalWithoutFood(days, {}, profile, asOf)).toBeNull();
    }
  });
  it('can show a near-term range for the demo data, without using food', () => {
    const days = demoDays(asOf);
    const profile: Profile = { ...demoProfile(undefined, asOf), trackingMode:'withoutFood', goalWeightKg:75.5 };
    const weightOnly = Object.fromEntries(Object.entries(days).map(([d, e]) => [d, {weight:e.weight, anomaly:e.anomaly}]));
    const estimate = goalWithoutFood(days, {}, profile, asOf);
    expect(estimate).not.toBeNull();
    expect(estimate).toEqual(goalWithoutFood(weightOnly, {}, profile, asOf));
  });
});
