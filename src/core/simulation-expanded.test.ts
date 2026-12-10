import { describe, expect, it } from 'vitest';
import { adaptiveTDEE, goalForecast } from './adaptive';
import { analyze, weeklyAdvice } from './advice';
import { navyBodyFat } from './body';
import { parseDayVital } from './day-vitals';
import { diaryCoverage } from './diary-coverage';
import { scoreDay } from './dayscore';
import { shiftDate } from './dates';
import { analysisKcal, dayKcal, energyModel } from './energy';
import { stageFatSecretImport } from './fatsecretSync';
import { mergeEntry } from './merge';
import { activeGoal, dayPlan, withGoal, type DayPlan } from './targets';
import { DEFAULT_PROFILE, type DayEntry, type DayMap, type Profile } from './types';
import { completedWorkouts } from './workout-sessions';

const START = '2026-06-01';
const END = shiftDate(START, 181);
const AFTER = shiftDate(END, 1);
const NOW = new Date(2026, 11, 10, 12);
const profile: Profile = { ...DEFAULT_PROFILE, sex: 'male', heightCm: 180, birthDate: '1986-01-01', goalWeightKg: 80, stepGoal: 8000, goals: [{ start: START, mode: 'deficit' }] };
const at = (i: number) => shiftDate(START, i);
function history(fn: (i: number) => DayEntry = i => ({ weight: 90 - i * 0.04, kcal: 2300, steps: 8000 })): DayMap {
  return Object.fromEntries(Array.from({length: 182}, (_,i) => [at(i), fn(i)]));
}
function ok(p: DayPlan) { if (p.kind !== 'ok') throw new Error('Plan missing'); return p; }
function fit(days: DayMap, date = END, p = profile) {
  const r = adaptiveTDEE(date, { profile: p, days }, {});
  if (!r) throw new Error('Missing estimate');
  return r;
}
function noChange(a: ReturnType<typeof analyze>) {
  expect(a && 'actions' in a ? a.actions.length : 0).toBe(0);
}

describe('QA-01 expanded: fifteen edge scenarios (10–24), independent of nine six-month fixtures', () => {
  it('10 plateau: complete diary with intake above target does not trigger compensation', () => {
    const days = history(() => ({weight:90,kcal:2300,steps:8000}));
    expect(fit(days).quality?.tier).toBe('high');
    expect(goalForecast(fit(days), END, 80, 90).kind).toBe('notApproaching');
    const a = weeklyAdvice(profile, days, {}, AFTER)?.advice ?? null;
    expect(a?.reason).toBe('overeat');
    noChange(a);
  });
  it('11 target reached: explicit transition to maintenance, no automatic goal mutation', () => {
    const days = history(i => ({weight: Math.max(80,90-i*0.1),kcal:2300,steps:8000}));
    const p = {...profile, goals: withGoal(profile.goals,{start:at(105),mode:'maintain'})};
    expect(activeGoal(p.goals, at(104))?.mode).toBe('deficit');
    expect(ok(dayPlan(p, days, {}, END)).targets.mode).toBe('maintain');
    expect(activeGoal(profile.goals, END)?.mode).toBe('deficit');
    expect(goalForecast(fit(days, END, p), END, 80, 80).kind).toBe('reached');
  });
  it('12 vacation: missing diary weeks freeze a previously trusted target', () => {
    const days = history();
    const before = ok(dayPlan(profile, days, {}, at(154)));
    for(let i=154;i<182;i++) delete days[at(i)];
    const held = ok(dayPlan(profile, days, {}, END));
    expect(held.targets.kcal).toBe(before.targets.kcal);
    expect(held.targets.decision?.source).toBe('held');
    expect(fit(days).quality?.tier).toBe('insufficient');
    noChange(weeklyAdvice(profile,days,{},AFTER)?.advice ?? null);
  });
  it('13 illness: unusual weight excluded, recorded intake retained, no unsafe action', () => {
    const days = history();
    days[at(170)] = {...days[at(170)], weight: 85, anomaly:'illness'};
    const r = fit(days);
    expect(r.exclList).toEqual(expect.arrayContaining([expect.objectContaining({d:at(170),why:'illness'})]));
    expect(r.nK28).toBe(28);
    expect(Number.isFinite(r.E)).toBe(true);
  });
  it('14 changed activity: step expenditure changes in correct direction with equal intake and weight', () => {
    const days = history(i => ({weight:90,kcal:2300,steps:i<90?3000:12000}));
    const a = energyModel(days[at(80)], at(80), {profile})!;
    const b = energyModel(days[at(100)], at(100), {profile})!;
    expect(b.neat-a.neat).toBeCloseTo(9000*0.00042*90,6);
    expect(b.total).toBeGreaterThan(a.total);
    expect(Number.isFinite(fit(days).E)).toBe(true);
  });
  it('15 two workouts: strength and running retained, tracked steps deducted once', () => {
    const days = history();
    const d = END;
    const strength: DayEntry = {...days[d],workoutType:'strength',workoutKind:'strength',workoutMin:45};
    const mixed: DayEntry = {...strength,additionalWorkouts:[{id:'run',workoutType:'running',workoutKind:'cardio',workoutMin:30,workoutSteps:3500}]};
    expect(completedWorkouts(mixed)).toHaveLength(2);
    const a = energyModel(strength,d,{profile})!;
    const b = energyModel(mixed,d,{profile})!;
    expect(b.train).toBeGreaterThan(a.train);
    expect(b.workoutStepsDeducted).toBe(3500);
    expect(b.neat).toBeCloseTo((8000-3500)*0.00042*mixed.weight!,6);
  });
  it('16 recomposition: stable scale, smaller waist, no inference of muscle gain from scale', () => {
    const days=history(i=>({weight:85,kcal:2300,steps:8000,neck:39,waist:100-i*0.04}));
    const a=navyBodyFat('male',days[START],180)!;
    const b=navyBodyFat('male',days[END],180)!;
    expect(b).toBeLessThan(a);
    expect(fit(days).slope).toBeCloseTo(0,8);
    expect(ok(dayPlan(profile,days,{},END)).targets.proteinBasis).toBe('lean');
  });
  it('17 month gap and return: date withheld until new history is sufficient', () => {
    const days=history();
    for(let i=140;i<177;i++) delete days[at(i)];
    const r=fit(days);
    expect(r.reliability).toBe('low');
    expect(goalForecast(r,END,80,days[END].weight).kind).toBe('noTrend');
    expect(ok(dayPlan(profile,days,{},END)).targets.decision?.source).toBe('held');
  });
  it('18 FatSecret mocked import: preserves weight, existing nutrition, and is idempotent', () => {
    const days=history();
    const d=at(170), conflict=at(171);
    days[d]={weight:83,steps:0};
    const rows=[{date:d,kcal:2300,protein:150,fat:70,carbs:267},{date:conflict,kcal:2400,protein:150,fat:70,carbs:292}];
    const first=stageFatSecretImport(rows,days,[d,conflict],100);
    expect(first.applied).toEqual([d]);
    expect(first.conflicts).toEqual([conflict]);
    expect(first.days[d]).toMatchObject({weight:83,steps:0,kcal:2300});
    expect(first.days[conflict]).toEqual(days[conflict]);
    const second=stageFatSecretImport(rows,first.days,[d,conflict],200);
    expect(second.applied).toEqual([]);
    expect(second.unchanged).toEqual([d]);
    expect(second.days).toEqual(first.days);
  });
  it('19 switching Light / Advanced leaves plan and data identical', () => {
    const days=history();
    const light=ok(dayPlan({...profile,uiMode:'chill'},days,{},END));
    const advanced=ok(dayPlan({...profile,uiMode:'advanced'},days,{},END));
    expect(light.targets).toEqual(advanced.targets);
    expect(fit(days,END,{...profile,uiMode:'chill'})).toEqual(fit(days,END,{...profile,uiMode:'advanced'}));
  });
  it('20 malformed inputs: rejected and not promoted into completed diary', () => {
    expect(parseDayVital('weight','85abc',',')).toEqual({ok:false});
    expect(parseDayVital('steps','-1','.')).toEqual({ok:false});
    expect(parseDayVital('steps','0','.')).toEqual({ok:true,value:0});
    expect(diaryCoverage({weight:NaN,steps:-1,kcal:Infinity})).toMatchObject({kind:'none',count:0});
    expect(dayKcal({protein:110,fat:55})).toBeUndefined();
    expect(analysisKcal({kcal:2500,anomaly:'incomplete'})).toBeUndefined();
  });
  it('21 curator proposal: applying a confirmed setting is prospective, not retroactive', () => {
    const days=history();
    const confirmed=at(168);
    const pending={start:confirmed,mode:'maintain' as const,kcalManual:2350,by:'curator' as const};
    expect(ok(dayPlan(profile,days,{},END)).targets.mode).toBe('deficit');
    const accepted={...profile,goals:withGoal(profile.goals,pending)};
    expect(ok(dayPlan(accepted,days,{},at(167))).targets.mode).toBe('deficit');
    expect(ok(dayPlan(accepted,days,{},confirmed)).targets.kcal).toBe(2350);
    expect(activeGoal(accepted.goals,END)?.by).toBe('curator');
  });
  it('22 late edit: preserves independent fields; future edit cannot change historical plan', () => {
    const days=history(), d=at(147), before=ok(dayPlan(profile,days,{},d));
    const changed={...days,[at(160)]:mergeEntry(days[at(160)],{kcal:2900})};
    expect(changed[at(160)].weight).toBe(days[at(160)].weight);
    expect(ok(dayPlan(profile,changed,{},d)).targets).toEqual(before.targets);
    expect(fit(changed,d)).toEqual(fit(days,d));
  });
  it('23 water cycle: bounded fluctuations do not reverse a steady underlying decline', () => {
    const days=history(i=>({weight:90-i*0.04+0.45*Math.sin(2*Math.PI*i/28),kcal:2300,steps:8000}));
    const r=fit(days);
    expect(r.slope).toBeLessThan(0);
    expect(Math.abs(r.slope!+0.04)).toBeLessThan(0.025);
    expect(r.quality?.tier).toBe('high');
  });
  it('24 high data quality is independent of poor target adherence', () => {
    const days=history(()=>({weight:90,kcal:2600,protein:150,fat:80,carbs:320,steps:8000}));
    const p={...profile,goals:[{start:START,mode:'deficit' as const,kcalManual:2000}]};
    const r=fit(days,END,p), plan=ok(dayPlan(p,days,{},END));
    expect(r.quality?.tier).toBe('high');
    expect(diaryCoverage(days[END]).kind).toBe('core');
    expect(scoreDay(days[END],END,plan.targets,p,NOW).goalAssessment).toBe('notMet');
    expect(weeklyAdvice(p,days,{},AFTER)?.advice.reason).toBe('overeat');
  });
});
