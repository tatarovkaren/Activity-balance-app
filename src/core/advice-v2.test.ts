import { describe, expect, it } from 'vitest';
import { analyze, safetyNotice, safeKcalAction, stepsUp, weeklyAdvice } from './advice';
import { shiftDate } from './dates';
import { computeTargets } from './targets';
import { DEFAULT_PROFILE, type DayMap, type Profile } from './types';
const start = '2026-06-01';
const today = shiftDate(start, 70);
const profile: Profile = { ...DEFAULT_PROFILE, heightCm: 180, birthDate: '1986-01-01', goals: [{ start, mode: 'deficit' }] };
function history(f: (i: number) => number, weekdays = false): DayMap {
  const days: DayMap = {};
  for (let i = 0; i < 70; i++) if (!weekdays || i % 7 < 5) days[shiftDate(start, i)] = { weight: f(i), kcal: 2300, steps: 8000 };
  return days;
}
describe('ADV-05: weekly recommendations 2.0', () => {
  it('weekdays only cannot trigger a change despite 20 calorie days', () => {
    const res = weeklyAdvice(profile, history(() => 90, true), {}, today);
    expect(res?.advice).toMatchObject({ reason: 'lowData', kcalDays: 20 });
  });
  it('maintenance in range acknowledges progress without an action', () => {
    const p: Profile = { ...profile, goals: [{ start, mode: 'maintain', kcalManual: 2300 }] };
    expect(weeklyAdvice(p, history(() => 90), {}, today)?.advice).toMatchObject({ reason: 'progress', mode: 'maintain' });
  });
  it('maintenance drift does not automatically change the goal', () => {
    const p: Profile = { ...profile, goals: [{ start, mode: 'maintain', kcalManual: 2300 }] };
    expect(weeklyAdvice(p, history(i => 90 + i * 0.08), {}, today)?.advice.reason).toBe('review');
  });
  it('rapid-loss notice is independent of dismissal, pause and ordinary goal mode', () => {
    const p: Profile = { ...profile, goals: [{ start: shiftDate(today, -2), mode: 'maintain' }], advice: [{ week: today, at: today, action: 'dismissed', reason: 'lowData' }] };
    const days = history(i => 90 - i * 0.19);
    expect(weeklyAdvice(p, days, {}, today)).toBeNull();
    expect(safetyNotice(p, days, {}, today)?.pctWeek).toBeGreaterThan(1);
    expect(safetyNotice(p, days, {}, shiftDate(today, 14))).toBeNull();
  });
  it('proposals cannot cross a floor, energy direction or pace limit', () => {
    const t = computeTargets({ setting: { start, mode: 'deficit', kcalManual: 1900 }, E: 2400, weight: 80, weightSource: 'last', sex: 'male', heightCm: 180, age: 40, asOf: start });
    if ('error' in t) throw new Error('Expected plan');
    expect(safeKcalAction(t, -100, 1850)).toBeNull();
    expect(safeKcalAction(t, 600, 1500)).toBeNull();
    expect(safeKcalAction(t, -500, 1200)).toBeNull();
    expect(safeKcalAction(t, 100, 1500)).toMatchObject({ to: 2000 });
    expect(safeKcalAction({ ...t, warnings: ['balanceConflict'] }, 100, 1500)).toBeNull();
  });
  it('a short new goal cannot inherit a previous goal adherence window', () => {
    const g = { start: shiftDate(today, -10), mode: 'deficit' as const };
    const p = { ...profile, goals: [g] };
    expect(analyze(p, history(() => 90), {}, g, shiftDate(today, -1))).toMatchObject({ reason: 'lowData', kcalDays: 10 });
  });
  it('step increments are modest and never suggest an unchanged target', () => {
    expect(stepsUp(2000)).toBe(2500);
    expect(stepsUp(14000)).toBeNull();
  });
});
