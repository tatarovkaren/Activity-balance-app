import { describe, expect, it } from 'vitest';
import { navyBodyFat } from './body';
import { shiftDate } from './dates';
import { gainDynamics } from './gain-dynamics';
import { DEFAULT_PROFILE, type DayMap, type Profile } from './types';

const anchor = '2026-12-11';
const profile: Profile = { ...DEFAULT_PROFILE, measureFreq: 'week', goals: [{ start: shiftDate(anchor, -160), mode: 'surplus', by: 'user' }] };
const d = (offset: number) => shiftDate(anchor, offset);
const day = (weight: number, waist = 86) => ({ weight, waist, neck: 39 });
const sample = (): DayMap => ({ [d(-22)]: day(80), [d(-15)]: day(80), [d(-9)]: day(82), [anchor]: day(82) });
const compute = (days: DayMap, p = profile) => gainDynamics(anchor, p, days);

describe('descriptive gain trends', () => {
  it('uses same-day pairs and reconciles the two mass changes with the paired weight', () => {
    const trend = compute({ ...sample(), [d(-7)]: { weight: 88 }, [d(-4)]: { waist: 130, neck: 40 } })!;
    const fraction = navyBodyFat(profile.sex, day(80), profile.heightCm)! / 100;
    expect(trend.pairCounts).toEqual([2, 2]);
    expect(trend.composition?.fat.delta).toBeCloseTo(2 * fraction);
    expect(trend.composition?.leanDelta).toBeCloseTo(2 * (1 - fraction));
    expect(trend.points.fat.map(p => p.d)).not.toContain(d(-7));
    expect((trend.composition?.leanDelta ?? 0) + (trend.composition?.fat.delta ?? 0)).toBeCloseTo(2);
  });
  it('does not interpolate on separate dates or report fat changes without samples in both windows', () => {
    const trend = compute({ ...sample(), [anchor]: { weight: 82 }, [d(-2)]: { waist: 86, neck: 39 } })!;
    expect(trend.weight?.direction).toBe('up');
    expect(trend.pairCounts).toEqual([2, 1]);
    expect(trend.composition).toBeNull();
  });
  it('keeps incomplete food days, but excludes disruptive and future measurement days', () => {
    const days: DayMap = {
      ...sample(), [d(-22)]: { ...day(80), anomaly: 'incomplete' },
      [d(-12)]: { ...day(210), anomaly: 'trip' }, [d(1)]: day(120),
    };
    expect(compute(days)).toEqual(compute(sample()));
  });
  it('suppresses a composition estimate when values within a window fluctuate widely', () => {
    const trend = compute({ ...sample(), [anchor]: day(82, 120) })!;
    expect(trend.noisy).toBe(true);
    expect(trend.composition).toBeNull();
    expect(trend.weight?.direction).toBe('up');
  });
  it('requires hips for the existing female circumference formula', () => {
    const p: Profile = { ...profile, sex: 'female' };
    expect(compute(sample(), p)?.composition).toBeNull();
    const days = Object.fromEntries(Object.entries(sample()).map(([key, entry]) => [key, { ...entry, hips: 104 }]));
    expect(compute(days, p)?.composition?.pairedWeight.delta).toBe(2);
  });
  it('allows sparse monthly logs with a wider, explicitly reported comparison', () => {
    const days = { [d(-110)]: day(80), [d(-80)]: day(80), [d(-43)]: day(82), [d(-13)]: day(82) };
    expect(compute(days)?.composition).toBeNull();
    const extended = compute(days, { ...profile, measureFreq: 'month' })!;
    expect(extended.windowDays).toBe(63);
    expect(extended.pairCounts).toEqual([2, 2]);
    expect(extended.composition?.pairedWeight.delta).toBe(2);
  });
  it('does not use a past gain phase separated by maintenance', () => {
    const p: Profile = { ...profile, goals: [...profile.goals!,
      { start: d(-14), mode: 'maintain', by: 'user' }, { start: d(-10), mode: 'surplus', by: 'user' }] };
    expect(compute(sample(), p)?.pairCounts).toEqual([0, 2]);
    expect(compute(sample(), p)?.composition).toBeNull();
  });
  it('does not show comparative analytics for supervised demos, minors or other goals', () => {
    expect(compute(sample(), { ...profile, supervisedOnboarding: true })).toBeNull();
    expect(compute(sample(), { ...profile, birthDate: '2010-01-01' })).toBeNull();
    expect(compute(sample(), { ...profile, goals: [{ start: d(-40), mode: 'maintain', by: 'user' }] })).toBeNull();
  });
  it('counts strength sessions without treating the count as proof of strength or excluding an entire workout day', () => {
    const days: DayMap = { ...sample(), [anchor]: { ...day(82), workoutKind: 'strength', workoutMin: 45,
      additionalWorkouts: [{ id: 'a', workoutKind: 'strength', workoutMin: 20 }, { id: 'b', workoutKind: 'cardio', workoutMin: 20 }] } };
    expect(compute(days)?.strength).toEqual([0, 2]);
  });
});
