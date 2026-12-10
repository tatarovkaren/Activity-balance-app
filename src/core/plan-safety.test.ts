import { describe, expect, it } from 'vitest';
import { computeTargets, dayPlan, planForecast, type DayPlan } from './targets';
import { shiftDate } from './dates';
import { DEFAULT_PROFILE, type DayMap, type Profile } from './types';

const start = '2026-06-01';
const profile: Profile = { ...DEFAULT_PROFILE, heightCm: 180, birthDate: '1986-01-01', goalWeightKg: 75, goals: [{ start, mode: 'deficit' }] };
function ok(p: DayPlan) { if (p.kind !== 'ok') throw new Error('Expected plan'); return p; }
function complete(n: number): DayMap {
  const days: DayMap = {};
  for (let i = 0; i < n; i++) days[shiftDate(start, i)] = { weight: 90 - i * 0.04, kcal: 2300, protein: 145, fat: 80, carbs: 250, steps: 9000 };
  return days;
}
describe('SAFE-04: calorie plan protection', () => {
  it('retains a trusted target over a long diary gap', () => {
    const days = complete(56);
    const good = ok(dayPlan(profile, days, {}, shiftDate(start, 56)));
    expect(good.targets.decision?.source).toBe('trusted');
    const held = ok(dayPlan(profile, days, {}, shiftDate(start, 91)));
    expect(held.targets.kcal).toBe(good.targets.kcal);
    expect(held.targets.decision).toMatchObject({ version: 'SAFE-04-v1', source: 'held', basisAnchor: good.anchor });
    expect(held.targets.warnings).toContain('held');
  });
  it('uses starting estimate when no trusted history exists and does not reduce it on partial logs', () => {
    const days: DayMap = { [start]: { weight: 90 } };
    const first = ok(dayPlan(profile, days, {}, start));
    for (let i = 7; i < 28; i++) days[shiftDate(start, i)] = { weight: 90, kcal: 900, anomaly: 'incomplete' };
    const p = ok(dayPlan(profile, days, {}, shiftDate(start, 28)));
    expect(p.targets.kcal).toBe(first.targets.kcal);
    expect(p.targets.decision?.source).toBe('held');
    expect(p.targets.decision?.basisAnchor).toBe(start);
  });
  it('confirmed manual target overrides the hold and is not changed by switching UI mode', () => {
    const days = complete(56), date = shiftDate(start, 70);
    const p: Profile = { ...profile, goals: [...profile.goals!, { start: date, mode: 'deficit', kcalManual: 2100 }] };
    const light = ok(dayPlan({ ...p, uiMode: 'chill' }, days, {}, date));
    const advanced = ok(dayPlan({ ...p, uiMode: 'advanced' }, days, {}, date));
    expect(light.targets.kcal).toBe(2100);
    expect(light.targets.decision?.source).toBe('manual');
    expect(advanced.targets).toEqual(light.targets);
  });
  it('changing goal does not carry a previous mode calorie target', () => {
    const days = complete(56), date = shiftDate(start, 70);
    const old = ok(dayPlan(profile, days, {}, date));
    const next = ok(dayPlan({ ...profile, goals: [...profile.goals!, { start: date, mode: 'surplus' }] }, days, {}, date));
    expect(next.targets.mode).toBe('surplus');
    expect(next.targets.decision?.basisAnchor).toBe(date);
    expect(next.targets.kcal).toBeGreaterThan(old.targets.kcal);
  });
  it('does not let explicit recalc bypass low-quality hold', () => {
    const days = complete(56);
    const previous = ok(dayPlan(profile, days, {}, shiftDate(start, 56)));
    const date = shiftDate(start, 73);
    const p = ok(dayPlan({ ...profile, goalRecalc: [date] }, days, {}, date));
    expect(p.anchor).toBe(date);
    expect(p.targets.kcal).toBe(previous.targets.kcal);
    expect(p.targets.decision?.source).toBe('held');
  });
  it('floor overrides a protected calorie target, and contradictory balance prevents a plan date', () => {
    const t = computeTargets({ setting: { start, mode: 'deficit', proteinPerKg: 3 }, E: 1600, weight: 100, weightSource: 'last', sex: 'male', age: 40, heightCm: 180, asOf: start, fixedKcal: 1500 });
    if ('error' in t) throw new Error('Expected targets');
    expect(t.kcal).toBe(1940);
    expect(t.kgPerWeek).toBeGreaterThan(0);
    expect(t.warnings).toEqual(expect.arrayContaining(['held', 'floored', 'balanceConflict']));
    expect(planForecast(t, 90, 100, start).kind).toBe('wrongWay');
  });
  it('manual surplus conflict remains visible rather than silently changing the goal', () => {
    const t = computeTargets({ setting: { start, mode: 'surplus', kcalManual: 1800 }, E: 2400, weight: 80, weightSource: 'last', sex: 'male', age: 40, heightCm: 180, asOf: start });
    if ('error' in t) throw new Error('Expected targets');
    expect(t.mode).toBe('surplus');
    expect(t.kgPerWeek).toBeLessThan(0);
    expect(t.warnings).toContain('balanceConflict');
  });
});
