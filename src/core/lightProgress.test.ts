import { describe, expect, it } from 'vitest';
import { canShowLightProgress, lightProgress, lightProgressCopy } from './lightProgress';
import { shiftDate } from './dates';
import { DEFAULT_PROFILE, type DayEntry, type DayMap, type Profile } from './types';

const today = '2026-11-30';
const adult: Profile = { ...DEFAULT_PROFILE, onboarded: true, birthDate: '1978-05-01',
  goals: [{ start: '2026-09-01', mode: 'deficit' }] };
function history(make: (i: number) => DayEntry): DayMap {
  return Object.fromEntries(Array.from({ length: 42 }, (_, i) => [shiftDate(today, i - 41), make(i)]));
}
const weights = history(i => ({ weight: 83 - 0.09 * i + ((i % 4 === 0) ? 0.26 : 0) }));

describe('informational guidance in Light', () => {
  it('shows a fitted decline without requiring food entries, even with an increase in the final reading', () => {
    const outlier = { ...weights, [today]: { weight: 79.9 } };
    expect(lightProgress(adult, outlier, {}, today, today, false)).toMatchObject({ status: 'needFood', trend: 'down', evidence: { observation: { foodDays: 0, to: today } } });
  });
  it('rejects invalid, seeded and minor birth dates and fails closed before onboarding', () => {
    for (const birthDate of ['', '1990-01-01', '2008-12-01', '1978-02-31']) {
      expect(canShowLightProgress({ ...adult, birthDate }, today)).toBe(false);
      expect(lightProgress({ ...adult, birthDate }, weights, {}, today, today, false)).toEqual({ status: 'neutral' });
    }
    expect(canShowLightProgress({ ...adult, onboarded: false }, today)).toBe(false);
    expect(canShowLightProgress({ ...adult, birthDate: '2008-11-30' }, today)).toBe(true);
  });
  it('does not compare archived/future dates with the active plan', () => {
    expect(lightProgress(adult, weights, {}, shiftDate(today, -1), today, false).status).toBe('archive');
    expect(lightProgress(adult, weights, {}, shiftDate(today, 1), today, false)).toEqual({ status: 'neutral' });
  });
  it('does not consider absent meals or marked unusual days sufficient evidence', () => {
    const data = history(i => ({ weight: 81, kcal: i % 2 === 0 ? 1800 : undefined, anomaly: i % 4 === 0 ? 'other' : undefined }));
    expect(lightProgress(adult, data, {}, today, today, false).status).toBe('needFood');
  });
  it('lets a connected curator supersede built-in plan comparisons', () => {
    const data = history(i => ({ weight: 82 - 0.04 * i, kcal: 2400 }));
    expect(lightProgress(adult, data, {}, today, today, true)).toMatchObject({ status: 'coach', trend: 'down' });
  });
  it('does not assess a plan change in the first 14 days', () => {
    const p: Profile = { ...adult, goals: [...(adult.goals ?? []), { start: shiftDate(today, -13), mode: 'surplus' }] };
    const data = history(i => ({ weight: 80 - 0.04 * i, kcal: 2600 }));
    expect(lightProgress(p, data, {}, today, today, false).status).toBe('recentPlan');
  });
  it('distinguishes the observation and completed-week comparison windows', () => {
    const data = history(() => ({ weight: 80, kcal: 3200 }));
    const out = lightProgress(adult, data, {}, today, today, false);
    expect(out.status).toBe('loggedAbove');
    expect(out.evidence).toMatchObject({ observation: { to: today, foodDays: 28 },
      comparison: { to: shiftDate(today, -1), foodDays: 28, weights: 28 } });
  });
  it('does not fill missing-step days with zero but retains recorded zeroes', () => {
    const p: Profile = { ...adult, goals: [{ start: '2026-09-01', mode: 'maintain' }] };
    const data = history(i => ({ weight: 80, kcal: 2400, steps: i >= 34 ? (i === 39 ? undefined : 0) : 9000 }));
    // Mark this week's earlier weekly comparison as read; descriptive step coverage is separate.
    p.advice = [{ week: today, at: today, action: 'dismissed', reason: 'overeat' }];
    const out = lightProgress(p, data, {}, today, today, false);
    expect(out.status).toBe('activityLower');
    expect(out.evidence?.stepCoverage).toEqual({ recent: 6, previous: 7 });
  });
  it('never offers application of a plan or movement change in either language', () => {
    for (const copy of Object.values(lightProgressCopy)) {
      expect(Object.values(copy).every(x => !x.route || ['charts','weight','food','profile'].includes(x.route))).toBe(true);
    }
  });
});
