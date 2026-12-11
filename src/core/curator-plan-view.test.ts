import { describe, expect, it } from 'vitest';
import { curatorPlanView } from './curator-plan-view';
import { reportNutritionPatch } from './reportNutrition';
import { dayPlan } from './targets';
import { DEFAULT_PROFILE, type Profile } from './types';

const date = '2026-12-11';
const profile: Profile = { ...DEFAULT_PROFILE, birthDate: '1990-07-05', heightCm: 177,
  goals: [{ start: '2026-12-02', mode: 'maintain', kcalManual: 2500 }] };
const shared = { [date]: { weight: 85.5, kcal: 2300 } };
const full = { ...shared, '2026-12-06': { weight: 86 } };
const sentAt = Date.parse(date + 'T20:00:00Z');

describe('coach client progress target', () => {
  it('explains the missing permitted weigh-in and distinguishes a configured number from calculated macros', () => {
    const plan = dayPlan(profile, shared, {}, date);
    expect(curatorPlanView(profile, shared[date], plan)).toEqual({
      kind: 'missingSharedInputs', missing: 'weight', anchor: '2026-12-07', manualKcal: 2500,
    });
  });
  it('prefers values from the selected report without using a later weigh-in', () => {
    const plan = dayPlan(profile, shared, {}, date);
    const patch = reportNutritionPatch(sentAt, dayPlan(profile, full, {}, date));
    expect(curatorPlanView(profile, { ...shared[date], ...patch }, plan))
      .toMatchObject({ kind: 'report', goals: { kcal: 2500 } });
  });
  it('does not replace hidden or absent report targets with estimates or profile settings', () => {
    const plan = dayPlan(profile, shared, {}, date);
    expect(curatorPlanView(profile, { reportNutrition: null }, plan)).toEqual({ kind: 'hidden' });
    expect(curatorPlanView(profile, reportNutritionPatch(sentAt, { kind: 'none' }), plan)).toEqual({ kind: 'noReportTarget' });
  });
  it('uses a neutral profile-availability state when the visible profile itself is incomplete', () => {
    const incomplete = { ...profile, birthDate: '' };
    expect(curatorPlanView(incomplete, shared[date], dayPlan(incomplete, shared, {}, date)))
      .toMatchObject({ kind: 'missingSharedInputs', missing: 'profile' });
  });
});
