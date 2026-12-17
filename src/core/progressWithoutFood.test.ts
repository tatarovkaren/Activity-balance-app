import { describe, expect, it } from 'vitest';
import { shiftDate } from './dates';
import { progressWithoutFood } from './progressWithoutFood';
import type { DayMap } from './types';

const start = '2026-11-20';
const end = shiftDate(start, 27);
const p = { sex: 'male', heightCm: 175 } as const;
const sample: DayMap = Object.fromEntries(Array.from({ length: 10 }, (_, i) =>
  [shiftDate(start, 3 * i), { weight: 80 - i * .15, ...(i === 0 ? { waist: 93, neck: 38 } : i === 9 ? { waist: 91, neck: 38 } : {}) }],
));

describe('progress without food', () => {
  it('uses the same history whether daily calorie records exist or not', () => {
    const withFood = Object.fromEntries(Object.entries(sample).map(([d, entry]) => [d, {...entry, kcal: 2000, protein: 140}]));
    expect(progressWithoutFood(withFood, {}, p, end)).toEqual(progressWithoutFood(sample, {}, p, end));
    const result = progressWithoutFood(sample, {}, p, end);
    expect(result.trend?.kgPerWeek).toBeCloseTo(-.35);
    expect(result.waist.change).toEqual({ from: start, to: end, value: -2 });
    expect(result.estimatedFat.change?.value).toBeLessThan(0);
  });
  it('shows the last weigh-in but resists a single jump', () => {
    const jump = {...sample, [end]: {...sample[end], weight: 83}};
    const result = progressWithoutFood(jump, {}, p, end);
    expect(result.lastWeight?.v).toBe(83);
    expect(result.trend?.kgPerWeek).toBeCloseTo(-.35);
  });
  it('does not present a trend when measurements are sparse or stale', () => {
    expect(progressWithoutFood({[start]: {weight: 80}, [end]: {weight: 79}}, {}, p, end).trend).toBeNull();
    expect(progressWithoutFood(sample, {}, p, shiftDate(end, 8)).trend).toBeNull();
  });
  it('does not create a fat estimate from measurements on different days or read a future entry', () => {
    const days: DayMap = {[start]: { waist: 93 }, [end]: { neck: 38 }, [shiftDate(end, 1)]: { neck: 38, waist: 88, weight: 61 }};
    const result = progressWithoutFood(days, {}, p, end);
    expect(result.estimatedFat.latest).toBeUndefined();
    expect(result.lastWeight).toBeUndefined();
    expect(result.waist.change).toBeNull();
  });
  it('shows old actual measurements without a stale trend or future entries', () => {
    const asOf = shiftDate(start, 28);
    const days: DayMap = {[start]: {weight: 80, waist: 93, neck: 38}, [shiftDate(asOf, 1)]: {weight: 70, waist: 85, neck: 38}};
    const result = progressWithoutFood(days, {}, p, asOf);
    expect(result.lastWeight).toEqual({ d: start, v: 80 });
    expect(result.trend).toBeNull();
    expect(result.waist).toEqual({latest:{d:start,v:93},change:null});
    expect(result.estimatedFat.latest?.d).toBe(start);
    expect(result.estimatedFat.change).toBeNull();
  });
  it('keeps weights marked incomplete for nutrition and respects weight exclusions for trend only', () => {
    const marked: DayMap = {...sample, [end]: {...sample[end], anomaly: 'incomplete'}, [start]: {...sample[start], anomaly: 'trip'}};
    const result = progressWithoutFood(marked, {}, p, end);
    expect(result.lastWeight?.d).toBe(end);
    expect(result.trend?.count).toBe(9);
    expect(result.trend?.from).toBe(shiftDate(start, 3));
  });
});

describe('switching food tracking', () => {
  it.each(['chill','advanced'] as const)('keeps the existing calculations reversible in %s', async uiMode => {
    const { DEFAULT_PROFILE } = await import('./types');
    const { capturePlan, dayPlan } = await import('./targets');
    const { weeklyAdvice } = await import('./advice');
    const { computeDerived } = await import('../data/derived');
    const profile = { ...DEFAULT_PROFILE, uiMode,
      goals: [{ start, by: 'user' as const, mode: 'maintain' as const }] };
    const history = Object.fromEntries(Object.entries(sample).map(([d, entry]) => [d, Object.freeze({...entry, kcal: 2030, protein: 120, fat: 72, carbs: 225})]));
    Object.freeze(history);
    const previous = dayPlan(profile, history, {}, end);
    const withoutFood = {...profile, trackingMode: 'withoutFood' as const};
    expect(dayPlan(withoutFood, history, {}, end)).toEqual({kind:'none'});
    expect(capturePlan(withoutFood, history, {}, end, 1234, true)).toBe(withoutFood);
    expect(weeklyAdvice(withoutFood, history, {}, end)).toBeNull();
    expect(computeDerived(withoutFood, history, {}, end)).toMatchObject({today:null, adaptive:null});
    expect(progressWithoutFood(history, {}, withoutFood, end)).toEqual(progressWithoutFood(history, {}, profile, end));
    expect(dayPlan({...withoutFood, trackingMode:'withFood'}, history, {}, end)).toEqual(previous);
    expect(history[end].kcal).toBe(2030);
  });
});
