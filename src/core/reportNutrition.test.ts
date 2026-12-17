import { describe, expect, it, vi } from 'vitest';
import { getReportNutrition, reportNutritionPatch } from './reportNutrition';
import { dayPlan, type GoalSetting } from './targets';
import type { DayMap, Profile } from './types';
import { DEFAULT_PROFILE } from './types';

const date = '2026-12-06';
const at = Date.parse(date + 'T20:00:00Z');
const setting: GoalSetting = { start: '2026-11-30', mode: 'maintain', kcalManual: 2200 };
const profile: Profile = { ...DEFAULT_PROFILE, birthDate: '1990-07-05', heightCm: 177, goals: [setting] };
const allowed: DayMap = { [date]: { weight: 75, kcal: 2050 } };
const full: DayMap = { ...allowed, '2026-11-30': { weight: 76 } };
const clientPlan = dayPlan(profile, full, {}, date);

describe('report nutrition goals', () => {
  it('uses the goals calculated at send, even when the coach cannot see enough history', () => {
    expect(clientPlan.kind).toBe('ok');
    expect(dayPlan(profile, allowed, {}, date).kind).toBe('noData');
    const fallback = vi.fn(() => dayPlan(profile, allowed, {}, date));
    const patch = reportNutritionPatch(at, clientPlan);
    const result = getReportNutrition({ ...allowed[date], ...patch }, fallback);
    expect(result.source).toBe('snapshot');
    expect(result.goals?.kcal).toBe(2200);
    expect(Object.keys(result.goals ?? {}).sort()).toEqual(['carbs', 'fat', 'kcal', 'protein']);
    expect(fallback).not.toHaveBeenCalled();
  });

  it('does not reconstruct an intentionally missing snapshot or one hidden by consent', () => {
    const fallback = vi.fn(() => clientPlan);
    expect(getReportNutrition(reportNutritionPatch(at, { kind: 'none' }), fallback)).toEqual({ source: 'snapshotMissing' });
    expect(getReportNutrition({ reportSentAt: at, reportNutrition: null }, fallback)).toEqual({ source: 'hidden' });
    expect(fallback).not.toHaveBeenCalled();
  });

  it('does not use a stale or invalid snapshot', () => {
    const patch = reportNutritionPatch(at, clientPlan);
    expect(getReportNutrition({ ...patch, reportSentAt: at + 1 }, () => ({ kind: 'none' }))).toEqual({ source: 'legacy', goals: undefined });
    expect(getReportNutrition({ ...patch, reportNutrition: { sentAt: at, targets: { kcal: -1, protein: 1, fat: 1, carbs: 1 } } }, () => clientPlan)).toEqual({ source: 'snapshotMissing' });
  });
});

it('omits nutrition only for the exact no-food report version', () => {
  const at = 100;
  const fallback = () => { throw new Error('no legacy inference when nutrition is withheld'); };
  const patch = reportNutritionPatch(at, { kind: 'none' }, true);
  expect(patch).toEqual({ reportSentAt: at, reportNutrition: { sentAt: at, targets: null, withoutFood: true } });
  expect(getReportNutrition({ ...patch, kcal: 2200 }, fallback)).toEqual({ source: 'hidden' });
  expect(getReportNutrition({ ...patch, reportSentAt: at + 1 }, () => ({ kind: 'none' })).source).toBe('legacy');
  expect(reportNutritionPatch(at + 1, { kind: 'none' }).reportNutrition).not.toHaveProperty('withoutFood');
});
