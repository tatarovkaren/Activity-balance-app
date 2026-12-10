import { describe,expect,it } from 'vitest';
import { capturePlan,dayPlan,mergePlanHistory,savedPlanRisks,withGoal,type DayPlan } from './targets';
import { shiftDate } from './dates';
import { DEFAULT_PROFILE,type Profile,type DayMap } from './types';
const start='2026-06-01', today=shiftDate(start,56);
const profile:Profile={...DEFAULT_PROFILE,heightCm:180,birthDate:'1986-01-01',goalWeightKg:75,goals:[{start,mode:'deficit'}]};
const history=():DayMap=>Object.fromEntries(Array.from({length:56},(_,i)=>[shiftDate(start,i),{weight:90-i*.04,kcal:2300,steps:8000}]));
const ok=(p:DayPlan)=>{if(p.kind!=='ok')throw Error('Expected plan');return p;};
describe('append-only adopted plan history',()=>{
  it('late diary corrections never rewrite a saved plan, including after JSON round trip',()=>{
    const days=history(),saved=capturePlan(profile,days,{},today,1000);
    const original=ok(dayPlan(saved,days,{},today));
    for(let i=28;i<56;i++) days[shiftDate(start,i)].kcal=3100;
    const restored=JSON.parse(JSON.stringify(saved)) as Profile;
    expect(ok(dayPlan(restored,days,{},shiftDate(today,2))).targets).toEqual(original.targets);
    expect(capturePlan(restored,days,{},today,2000)).toBe(restored);
    expect(saved.planHistory).toHaveLength(1);
  });
  it('explicit same-day change appends revision, leaves earlier record untouched',()=>{
    const days=history(),saved=capturePlan(profile,days,{},today,1000);
    const changed={...saved,goals:withGoal(saved.goals,{start:today,mode:'deficit',kcalManual:2200})};
    const next=capturePlan(changed,days,{},today,1000,true);
    expect(next.planHistory).toHaveLength(2);
    expect(next.planHistory![0]).toEqual(saved.planHistory![0]);
    expect(ok(dayPlan(next,days,{},today)).targets.kcal).toBe(2200);
    expect(ok(dayPlan({...next,uiMode:'advanced'},days,{},today)).targets).toEqual(ok(dayPlan(next,days,{},today)).targets);
  });
  it('does not pretend earlier dates were recorded and keeps prior weeks immutable',()=>{
    const days=history(),first=capturePlan(profile,days,{},today,1000);
    expect(ok(dayPlan(first,days,{},shiftDate(today,-1))).snapshot).toBeUndefined();
    const next=capturePlan(first,days,{},shiftDate(today,7),2000);
    expect(next.planHistory).toHaveLength(2);
    expect(ok(dayPlan(next,days,{},today)).targets).toEqual(first.planHistory![0].targets);
  });
  it('poor data in later week holds actual saved plan rather than altered historical reconstruction',()=>{
    const days=history(),first=capturePlan(profile,days,{},today,1000);
    for(let i=28;i<56;i++) days[shiftDate(start,i)].kcal=3300;
    const later=shiftDate(today,35),p=ok(dayPlan(first,days,{},later));
    expect(p.targets.kcal).toBe(first.planHistory![0].targets.kcal);
    expect(p.targets.decision?.source).toBe('held');
  });
  it('new goal without enough data cannot present the previous saved plan as current',()=>{
    const days=history(),saved=capturePlan(profile,days,{},today,1000);
    const changed={...saved,goals:withGoal(saved.goals,{start:shiftDate(today,1),mode:'surplus',kcalManual:2500})};
    const next=dayPlan(changed,{}, {},shiftDate(today,1));
    expect(next.kind).toBe('noData');
    expect(ok(dayPlan(changed,days,{},today)).targets).toEqual(saved.planHistory![0].targets);
  });
  it('current safety review never changes an archived record',()=>{
    const days=history(),saved=capturePlan(profile,days,{},today,1000);
    const plan=ok(dayPlan(saved,days,{},today)), t=plan.targets;
    const r=plan.adaptive!;
    expect(savedPlanRisks(t,{...r,E:t.kcal-100,quality:{...r.quality!,tier:'high',weightAge:0},trendW:85},saved,today)).toContain('direction');
    expect(savedPlanRisks(t,{...r,E:t.kcal-100,quality:{...r.quality!,tier:'low',weightAge:0},trendW:85},saved,today)).not.toContain('direction');
    expect(saved.planHistory![0].targets).toEqual(t);
  });
  it('repeated explicit calculation or identical entry does not append a same-day duplicate',()=>{
    const days=history(),saved=capturePlan(profile,days,{},today,1000);
    expect(capturePlan(saved,days,{},today,2000,true)).toBe(saved);
    const changed={...saved,goals:withGoal(saved.goals,{start:today,mode:'deficit',kcalManual:2600})};
    const next=capturePlan(changed,days,{},today,3000,true);
    expect(next.planHistory).toHaveLength(2);
    expect(capturePlan(next,days,{},today,4000,true)).toBe(next);
    const another={...next,goals:withGoal(next.goals,{start:today,mode:'deficit',kcalManual:2600,proteinPerKg:2.2})};
    const revised=capturePlan(another,days,{},today,5000,true);
    expect(revised.planHistory).toHaveLength(3);
    expect(revised.planHistory!.slice(0,2)).toEqual(next.planHistory);
  });
  it('imports union distinct records and cannot overwrite an existing id',()=>{
    const days=history(),first=capturePlan(profile,days,{},today,1000);
    const row=first.planHistory![0];
    const corrupt={...row,targets:{...row.targets,kcal:row.targets.kcal+100}};
    expect(mergePlanHistory([row],[corrupt])).toEqual([row]);
    expect(mergePlanHistory([row],[row])).toEqual([row]);
  });
});
