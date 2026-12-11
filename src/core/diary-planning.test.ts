import { describe, expect, it } from 'vitest';
import { adaptiveTDEE } from './adaptive';
import { shiftDate } from './dates';
import { diaryCoverage } from './diary-coverage';
import { maintenanceStatus, parseCorridor } from './maintenance-corridor';
import { changeIncludedCategory, includesCategory } from './reinclude';
import { dayPlan } from './targets';
import { DEFAULT_PROFILE, type DayMap, type Profile } from './types';

const start = '2026-06-01', date = shiftDate(start, 34), bad = shiftDate(start, 30);
const diary = (): DayMap => Object.fromEntries(Array.from({length:35}, (_,i) => [
  shiftDate(start,i),{weight:80 - i * .02,kcal:2200,steps:8000},
]));
const fit = (days: DayMap, keep = {}) => adaptiveTDEE(date,{profile:DEFAULT_PROFILE,days},keep)!;

describe('independent restore preferences', () => {
  it('restores either of two automatic exclusions for the same date without affecting the other', () => {
    const days = diary();
    days[bad] = {weight:85,kcal:800,steps:8000};
    const original = structuredClone(days);
    expect(fit(days).exclList.filter(x => x.d === bad)).toHaveLength(2);
    const weight = changeIncludedCategory({}, bad, 'weight', true);
    const food = changeIncludedCategory({}, bad, 'food', true);
    expect(fit(days,weight).weightExcluded).not.toContain(bad);
    expect(fit(days,weight).foodExcluded).toContain(bad);
    expect(fit(days,food).foodExcluded).not.toContain(bad);
    expect(fit(days,food).weightExcluded).toContain(bad);
    const both = changeIncludedCategory(weight, bad, 'food', true);
    expect(fit(days,both).exclList.filter(x => x.d === bad)).toHaveLength(0);
    expect(changeIncludedCategory(both,bad,'weight',false)).toEqual(food);
    expect(days).toEqual(original);
  });
  it('restores visible calories explicitly without clearing incomplete or marking diary coverage complete', () => {
    const days = diary();
    days[bad] = {weight:85,kcal:800,protein:60,fat:40,carbs:65,anomaly:'incomplete'};
    const restored = changeIncludedCategory({},bad,'food',true);
    expect(fit(days,restored).nK28).toBe(fit(days).nK28 + 1);
    expect(fit(days,restored).foodExcluded).not.toContain(bad);
    expect(fit(days,restored).weightExcluded).toContain(bad);
    expect(days[bad].anomaly).toBe('incomplete');
    expect(diaryCoverage(days[bad]).food).toBe('partial');
    expect(fit(days,{[bad]:true}).foodExcluded).toContain(bad);
  });
  it('can restore an included category in the recovery window without releasing other dates', () => {
    const days = diary();
    const recovery = shiftDate(bad,1);
    days[bad].anomaly = 'trip';
    const restored = changeIncludedCategory({},recovery,'weight',true);
    expect(fit(days).recList).toContain(recovery);
    expect(fit(days,restored).recList).not.toContain(recovery);
    expect(fit(days,restored).recList).toContain(shiftDate(bad,2));
    expect(fit(days,restored).kept).toContainEqual({d:recovery,why:'afterUnusual',auto:false});
  });
  it('preserves the remaining legacy automatic decision without bypassing a manual flag', () => {
    const result = changeIncludedCategory({[bad]:true},bad,'weight',false);
    expect(result[bad]).toBeUndefined();
    expect(includesCategory(result,bad,'food',true)).toBe(true);
    expect(includesCategory(result,bad,'food',false)).toBe(false);
    expect(includesCategory(result,bad,'weight',true)).toBe(false);
    expect(JSON.parse(JSON.stringify(result))).toEqual(result);
  });
});

describe('maintenance weight corridor', () => {
  const profile: Profile = {...DEFAULT_PROFILE, goals:[{start,mode:'maintain'}],maintenanceCorridor:{low:78.5,high:80}};
  it('validates two increasing bounds with locale decimals without silently changing input', () => {
    expect(parseCorridor(' 78,5 ','80.0')).toEqual(profile.maintenanceCorridor);
    for(const [low,high] of [['79','78'],['78','78'],['19.9','79'],['78','401'],['78.55','80'],['78a','80'],['78','']])
      expect(parseCorridor(low,high)).toBeUndefined();
  });
  it('classifies the smoothed trend, not the last reading, without changing plan or goal', () => {
    const days = diary();
    const baseline = fit(days);
    expect(maintenanceStatus(profile,date,baseline)?.kind).toBe('inside');
    expect(maintenanceStatus(profile,date,{...baseline,trendW:81})?.kind).toBe('above');
    expect(maintenanceStatus(profile,date,{...baseline,trendW:78})?.kind).toBe('below');
    expect(maintenanceStatus(profile,date,{...baseline,trendW:80.03})?.kind).toBe('inside');
    expect(dayPlan(profile,days,{},date)).toEqual(dayPlan({...profile,maintenanceCorridor:undefined},days,{},date));
  });
  it('hides status outside maintenance and for supervised accounts; no stale comparison', () => {
    const baseline = fit(diary());
    expect(maintenanceStatus({...profile,goals:[{start,mode:'surplus'}]},date,baseline)).toBeNull();
    expect(maintenanceStatus({...profile,supervisedOnboarding:true},date,baseline)).toBeNull();
    expect(maintenanceStatus(profile,date,{...baseline,quality:{...baseline.quality!,weightAge:7}})?.kind).toBe('noTrend');
    expect(maintenanceStatus(profile,date,null)?.kind).toBe('noTrend');
  });
});
