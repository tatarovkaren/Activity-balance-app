import { describe, expect, it } from 'vitest';
import { assessQuality, adaptiveTDEE, goalForecast } from './adaptive';
import { shiftDate } from './dates';
import { DEFAULT_PROFILE, type DayMap } from './types';

const complete = { nW: 28, nK: 28, fullMacros: 28, weekdayFood: 20, weekendFood: 8, foodAge: 0, weightAge: 0,
  history: 28, excluded: 0, mismatches: 0, trend: true };
describe('REL-03 confidence 2.0', () => {
  it('perfect coverage gives 100, not a probability', () => {
    expect(assessQuality(complete)).toMatchObject({ score: 100, tier: 'high', reasons: [] });
  });
  it('hard gates override weighted score', () => {
    expect(assessQuality({ ...complete, weekendFood: 0, nK: 20 }).tier).toBe('low');
    expect(assessQuality({ ...complete, foodAge: 14 }).tier).toBe('insufficient');
    expect(assessQuality({ ...complete, nW: 7 }).tier).toBe('insufficient');
    expect(assessQuality({ ...complete, history: 14 }).tier).toBe('insufficient');
    expect(assessQuality({ ...complete, mismatches: 5 }).score).toBeLessThanOrEqual(69);
  });
  it('regular missing weekend days cannot reach high even with complete macro fields', () => {
    expect(assessQuality({ ...complete, nK: 24, fullMacros: 24, weekendFood: 4 }).tier).toBe('good');
    expect(assessQuality({ ...complete, nK: 25, fullMacros: 25, weekendFood: 5 }).reasons).toContain('unevenFood');
    expect(assessQuality({ ...complete, nK: 27, fullMacros: 27, weekendFood: 7 }).tier).toBe('high');
  });
  it('legacy calories only remain eligible without claiming complete macros', () => {
    expect(assessQuality({ ...complete, fullMacros: 0 }).tier).toBe('high');
    expect(assessQuality({ ...complete, nK: 24, fullMacros: 0, weekdayFood: 20, weekendFood: 4 }).score).toBeLessThan(100);
  });
  it('distribution and trailing gap are evaluated as of selected day, not future records', () => {
    const start = '2026-06-01';
    const days: DayMap = {};
    for (let i = 0; i < 56; i++) days[shiftDate(start, i)] = { weight: 90 - i * 0.04, kcal: 2200, steps: 8000 };
    const profile = { ...DEFAULT_PROFILE, goalWeightKg: 80 };
    const r = adaptiveTDEE(shiftDate(start, 27), { days, profile }, {})!;
    expect(r.quality?.tier).toBe('high');
    expect(r.quality?.weekendFood).toBe(8);
    expect(r.quality?.foodAge).toBe(0);
    expect(adaptiveTDEE(shiftDate(start, 70), { days, profile }, {})!.quality?.tier).toBe('insufficient');
  });
  it('medium forecasts use a conditional range; inconsistent slopes and low quality hide dates', () => {
    const start = '2026-06-01';
    const days: DayMap = {};
    for (let i = 0; i < 56; i++) if (i % 7 !== 6) days[shiftDate(start, i)] = { weight: 90 - i * 0.04, kcal: 2200, steps: 8000 };
    const d = shiftDate(start, 55);
    const r = adaptiveTDEE(d, { days, profile: DEFAULT_PROFILE }, {})!;
    const quality = assessQuality({ ...complete, nK: 23, weekendFood: 3 });
    const medium = { ...r, quality, reliability: 'medium' as const, recentSlope: -0.04, slope: -0.04 };
    const g = goalForecast(medium, d, 80, undefined);
    expect(g.kind).toBe('date');
    if (g.kind === 'date') { expect(g.range?.from).toBeDefined(); expect(g.range!.from < g.range!.to).toBe(true); }
    expect(goalForecast({ ...medium, recentSlope: 0.01 }, d, 80, undefined).kind).toBe('noTrend');
    expect(goalForecast({ ...medium, reliability: 'low' }, d, 80, undefined).kind).toBe('noTrend');
  });
});
