import { describe, expect, it } from 'vitest';
import { analysisKcal, dayKcal, nutritionEvidence } from './energy';
import { adaptiveTDEE } from './adaptive';
import { chillProgress } from './chill-progress';
import { scoreDay, scoreSteps } from './dayscore';
import { shiftDate } from './dates';
import { computeTargets } from './targets';
import { DEFAULT_PROFILE, type DayMap } from './types';

describe('DATA-02: independent coverage and goal assessment', () => {
  it('does not invent a total from partial macros or mark legacy kcal as proven complete', () => {
    expect(nutritionEvidence(undefined)).toMatchObject({ coverage: 'none', total: undefined });
    expect(nutritionEvidence({ protein: 100 })).toMatchObject({ coverage: 'partial', total: undefined });
    expect(nutritionEvidence({ kcal: 400, kcalManual: false, protein: 100 }).total).toBeUndefined();
    expect(nutritionEvidence({ kcal: 2000 })).toMatchObject({ coverage: 'partial', total: 2000 });
    expect(nutritionEvidence({ protein: 100, fat: 50, carbs: 0 })).toMatchObject({ coverage: 'complete', total: 850 });
    expect(nutritionEvidence({ protein: 100, fat: -1, carbs: 20 }).total).toBeUndefined();
  });
  it('preserves known logged kcal on incomplete days but excludes them from energy analysis', () => {
    const e = { kcal: 900, protein: 50, fat: 30, carbs: 90, anomaly: 'incomplete' as const };
    expect(dayKcal(e)).toBe(900);
    expect(analysisKcal(e)).toBeUndefined();
    expect(nutritionEvidence(e).coverage).toBe('partial');
  });
  it('zero steps is a recorded result, not missing', () => {
    expect(scoreSteps(0, 10000, false).status).toBe('under');
    expect(scoreSteps(undefined, 10000, false).status).toBe('none');
  });
  it('coverage and target achievement are independent', () => {
    const t = computeTargets({ E: 2300, weight: 80, weightSource: 'last', sex: 'male', age: 40, heightCm: 180, asOf: '2026-06-01', setting: { start: '2026-06-01', mode: 'maintain' } });
    if ('error' in t) throw new Error('Expected plan');
    const d = '2026-06-01', now = new Date(2026, 5, 2, 12);
    const p = { ...DEFAULT_PROFILE, stepGoal: 10000 };
    expect(scoreDay({ kcal: t.kcal }, d, t, p, now)).toMatchObject({ verdict: 'noData', goalAssessment: 'unknown', coverage: { nutrition: 'partial', weight: false, steps: false } });
    expect(scoreDay({ kcal: t.kcal, protein: t.protein, steps: 10000 }, d, t, p, now)).toMatchObject({ goalAssessment: 'met', coverage: { nutrition: 'partial' } });
    expect(scoreDay({ kcal: t.kcal + 500, protein: t.protein, fat: t.fat, carbs: t.carbs, steps: 10000 }, d, t, p, now)).toMatchObject({ goalAssessment: 'notMet', coverage: { nutrition: 'complete' } });
    expect(scoreDay({ kcal: t.kcal, protein: t.protein, steps: 10000, anomaly: 'incomplete' }, d, t, p, now).goalAssessment).toBe('unknown');
  });
  it('Light chart uses same daily total, omits partial macros', () => {
    expect(chillProgress({ '2026-06-01': { protein: 100 }, '2026-06-02': { kcal: 2000 }, '2026-06-03': { protein: 100, fat: 50, carbs: 0 } }, '2026-06-03').intakePoints).toEqual([{ d: '2026-06-02', v: 2000 }, { d: '2026-06-03', v: 850 }]);
  });
  it('food-only exclusion retains valid weight and creates no weight recovery days', () => {
    const start = '2026-06-01', date = shiftDate(start, 34), bad = shiftDate(start, 30);
    const days: DayMap = Object.fromEntries(Array.from({length:35},(_,i)=>[shiftDate(start,i),{weight:80-i*0.02,kcal:2200,steps:8000}]));
    days[bad].kcal = 800;
    const r = adaptiveTDEE(date,{profile:DEFAULT_PROFILE,days},{})!;
    expect(r.nW28).toBe(28);
    expect(r.nK28).toBe(27);
    expect(r.foodExcluded).toContain(bad);
    expect(r.weightExcluded).not.toContain(bad);
    expect(r.recList).toEqual([]);
  });
  it('simultaneous automatic findings retain both causes and count the day once', () => {
    const start = '2026-06-01', date = shiftDate(start, 34), bad = shiftDate(start, 30);
    const days: DayMap = Object.fromEntries(Array.from({length:35},(_,i)=>[shiftDate(start,i),{weight:80-i*0.02,kcal:2200,steps:8000}]));
    days[bad] = {weight:85,kcal:800,steps:8000};
    const ctx={profile:DEFAULT_PROFILE,days};
    const r=adaptiveTDEE(date,ctx,{})!;
    expect(r.exclList.filter(x=>x.d===bad).map(x=>x.why).sort()).toEqual(['incomplete','weightJump']);
    expect(r.excl28).toBe(1);
    expect(r.nK28).toBe(27);
    expect(r.nW28).toBe(25);
    const kept=adaptiveTDEE(date,ctx,{[bad]:true})!;
    expect(kept.exclList.filter(x=>x.d===bad)).toEqual([]);
    expect(kept.kept.filter(x=>x.d===bad)).toHaveLength(2);
    days[bad].anomaly='incomplete';
    const manual=adaptiveTDEE(date,ctx,{[bad]:true})!;
    expect(manual.foodExcluded).toContain(bad);
    expect(manual.nK28).toBe(27);
    expect(manual.exclList).toEqual(expect.arrayContaining([expect.objectContaining({d:bad,why:'incomplete',auto:false})]));
  });
  it('manual illness does not suppress independent low intake detection', () => {
    const start = '2026-06-01', date = shiftDate(start, 34), bad = shiftDate(start, 30);
    const days: DayMap = Object.fromEntries(Array.from({length:35},(_,i)=>[shiftDate(start,i),{weight:80-i*0.02,kcal:2200,steps:8000}]));
    days[bad]={weight:85,kcal:800,anomaly:'illness'};
    const r=adaptiveTDEE(date,{profile:DEFAULT_PROFILE,days},{})!;
    expect(r.exclList.filter(x=>x.d===bad).map(x=>x.why).sort()).toEqual(['illness','incomplete']);
    expect(r.foodExcluded).toContain(bad);
    expect(r.weightExcluded).toContain(bad);
  });
  it('weight spike does not discard logged calories; explicitly incomplete intake does', () => {
    const start = '2026-06-01';
    const days: DayMap = {};
    for (let i = 0; i < 35; i++) days[shiftDate(start, i)] = { weight: 80 - i * 0.02, kcal: 2200, steps: 8000 };
    const spike = shiftDate(start, 30);
    days[spike].weight = 85;
    const date = shiftDate(start, 34);
    const profile = { ...DEFAULT_PROFILE, heightCm: 180, birthDate: '1986-01-01' };
    const first = adaptiveTDEE(date, { profile, days }, {})!;
    expect(first.exclList.some(x => x.d === spike && x.why === 'weightJump')).toBe(true);
    expect(first.nK28).toBe(28);
    days[shiftDate(start, 32)].anomaly = 'incomplete';
    expect(adaptiveTDEE(date, { profile, days }, {})!.nK28).toBe(27);
  });
});
