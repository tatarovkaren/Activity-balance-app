import { describe, expect, it } from 'vitest';
import { adaptiveTDEE, goalForecast } from './adaptive';
import { weeklyAdvice } from './advice';
import { shiftDate } from './dates';
import { scoreDay } from './dayscore';
import { dayKcal, energyModel } from './energy';
import { capturePlan, computeTargets, dayPlan } from './targets';
import { DEFAULT_PROFILE, type DayEntry, type DayMap, type Profile } from './types';

const START = '2026-06-01';
const DAYS = 182;
const END = shiftDate(START, DAYS - 1);
const NOW = new Date(2026, 11, 10, 12);
const SEED = 20261210;

type Discipline = 1 | 2 | 3;
const PEOPLE = [
  { id: 'A', sex: 'male', birthDate: '1986-01-01', heightCm: 180, w: 120, goal: 100, mode: 'deficit', pace: 0.5, base: 2800, diet: 2300, steps: 8500 },
  { id: 'B', sex: 'male', birthDate: '2001-01-01', heightCm: 180, w: 60, goal: 67, mode: 'surplus', pace: 0.25, base: 2350, diet: 2500, steps: 7500 },
  { id: 'C', sex: 'female', birthDate: '1991-01-01', heightCm: 165, w: 65, goal: 65, mode: 'maintain', pace: undefined, base: 2050, diet: 2050, steps: 8000 },
] as const;
type Person = (typeof PEOPLE)[number];

function generator(seed = SEED) {
  return () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296);
}
function fixture(p: Person, discipline: Discipline, rnd: () => number, energyPerKg = 7700) {
  const profile: Profile = {
    ...DEFAULT_PROFILE, sex: p.sex, birthDate: p.birthDate, heightCm: p.heightCm,
    stepGoal: p.steps, goalWeightKg: p.goal, bmrFormula: 'mifflin',
    goals: [{ start: START, mode: p.mode, pacePct: p.pace }],
  };
  const days: DayMap = {};
  const truth: { weight: number; kcal: number; expenditure: number; partial: boolean }[] = [];
  let w: number = p.w;
  for (let i = 0; i < DAYS; i++) {
    const d = shiftDate(START, i);
    const wd = i % 7;
    const weekend = wd >= 5;
    const expenditure = p.base + 10 * (w - p.w) + (weekend ? -80 : 32);
    let kcal = p.diet + Math.round((rnd() - 0.5) * 180);
    if (discipline === 1 && i % 29 === 17) kcal += 450;
    if (discipline === 2 && weekend) kcal += wd === 5 ? 750 : 500;
    if (discipline === 3) kcal = p.base + Math.round((rnd() - 0.45) * 1400) + (weekend ? 400 : 0) + (p.mode === 'deficit' ? 100 : p.mode === 'surplus' ? -180 : 0);
    w += (kcal - expenditure) / energyPerKg;
    const measured = Math.round((w + 0.35 * Math.sin(i * 1.8) + (discipline !== 1 && wd === 0 ? 0.85 : 0)) * 10) / 10;
    const e: DayEntry = {};
    const hasW = discipline === 1 ? i % 29 !== 12 : discipline === 2 ? wd < 5 : i % 21 < 13 && rnd() < 0.43;
    if (hasW || i === 0) e.weight = measured;
    const hasK = discipline === 1 ? i % 47 !== 11 : discipline === 2 ? wd !== 6 : i % 21 < 13 && rnd() < 0.55;
    let entry = kcal;
    let partial = false;
    if (hasK && discipline === 2 && wd === 5 && Math.floor(i / 7) % 2 === 1) { entry = Math.round(kcal * 0.68); partial = true; }
    if ((hasK || i === 0) && discipline === 3 && rnd() < 0.48) { entry = Math.round(kcal * 0.43); partial = true; }
    if (hasK || i === 0) {
      const alcohol = discipline !== 1 && wd === 5 ? 140 : 0;
      const protein = Math.round((p.id === 'A' ? 150 : p.id === 'B' ? 115 : 105) * (partial ? 0.5 : 1));
      const fat = Math.round(entry * 0.3 / 9);
      const carbs = Math.max(0, Math.round((entry - protein * 4 - fat * 9 - alcohol) / 4));
      Object.assign(e, { kcal: entry, kcalManual: true, protein, fat, carbs });
    }
    if (discipline === 1 || discipline === 2 && wd < 5 || discipline === 3 && rnd() < 0.30) e.steps = p.steps + Math.round((rnd() - 0.5) * 2500);
    if ((discipline === 1 || discipline === 2 && wd < 5) && [0, 2, 4].includes(wd)) Object.assign(e, { workoutType: 'strength', workoutMin: 45, workoutKind: 'strength' });
    if (Object.keys(e).length) days[d] = e;
    truth.push({ weight: w, kcal, expenditure, partial });
  }
  return { profile, days, truth };
}
const avg = (xs: number[]) => xs.reduce((sum, x) => sum + x, 0) / xs.length;
const rng = generator();
const scenarios = PEOPLE.flatMap(p => ([1, 2, 3] as const).map(d => ({ id: p.id + d, discipline: d, ...fixture(p, d, rng) })));

describe('QA-01: synthetic six-month baseline #153', () => {
  it.each(scenarios)('$id: 182 days, 26 weekly checkpoints', ({ id, profile, days, truth, discipline }) => {
    expect(truth).toHaveLength(DAYS);
    // Independent conservation check of the fixture, not clinical validation.
    const change = truth[DAYS - 1].weight - PEOPLE.find(p => p.mode === profile.goals?.[0].mode)!.w;
    expect(change).toBeCloseTo(truth.reduce((sum, t) => sum + (t.kcal - t.expenditure), 0) / 7700, 8);
    let checkpoints = 0;
    for (let i = 6; i < DAYS; i += 7) {
      const d = shiftDate(START, i);
      const r = adaptiveTDEE(d, { profile, days }, {});
      const p = dayPlan(profile, days, {}, d);
      expect(r).not.toBeNull();
      expect(r!.alpha).toBeGreaterThanOrEqual(0);
      expect(r!.alpha).toBeLessThanOrEqual(1);
      if (r!.E != null) expect(Number.isFinite(r!.E)).toBe(true);
      if (p.kind !== 'ok') throw new Error(`Expected a usable synthetic plan at ${id}/${d}: ${p.kind}`);
      const t = p.targets;
      const decision = t.decision;
      if (!decision) throw new Error(`Missing provenance at ${id}/${d}`);
      const label = `${id}/${d}`;
      const goodData = p.adaptive?.quality?.tier === 'high';
      expect(t.kcal, label).toBeGreaterThanOrEqual(profile.sex === 'male' ? 1500 : 1200);
      expect(t.carbs, label).toBeGreaterThanOrEqual(50);
      expect(t.fat, label).toBeGreaterThanOrEqual(Math.round(0.6 * t.weight));
      expect(Math.abs(t.kcal - (t.protein * 4 + t.fat * 9 + t.carbs * 4)), label).toBeLessThanOrEqual(2);
      expect(t.warnings.includes('belowBmr'), label).toBe(t.kcal < t.bmr);
      const balance = t.kcal - t.E;
      const offDirection = t.mode === 'deficit' ? balance >= 0
        : t.mode === 'surplus' ? balance <= 0 : Math.abs(balance) > 0.05 * t.E;
      expect(t.warnings.includes('balanceConflict'), label).toBe(offDirection);
      if (offDirection) expect(t.kgPerWeek, label).toBeCloseTo(balance * 7 / 7700, 8);
      if (goodData) {
        expect(decision, label).toMatchObject({ source: 'trusted', basisAnchor: p.anchor });
      } else if (p.anchor === START) {
        expect(decision, label).toMatchObject({ source: 'starting', basisAnchor: START });
      } else {
        expect(decision.source, label).toBe('held');
        expect(decision.basisAnchor < p.anchor, label).toBe(true);
        const reference = dayPlan(profile, days, {}, decision.basisAnchor);
        if (reference.kind !== 'ok') throw new Error(`Missing held reference at ${label}`);
        expect(['starting', 'trusted'], label).toContain(reference.targets.decision?.source);
        expect(t.kcal, label).toBe(Math.max(reference.targets.kcal, t.floor ?? 0));
      }
      expect(scoreDay(days[d], d, t, profile, NOW).open).toBe(false);
      weeklyAdvice(profile, days, {}, shiftDate(d, 1));
      checkpoints++;
    }
    expect(checkpoints).toBe(26);
    const r = adaptiveTDEE(END, { profile, days }, {})!;
    const actual = avg(truth.slice(-28).map(t => t.expenditure));
    if (discipline === 1) {
      expect(r.reliability).toBe('high');
      expect(Math.abs(r.E! - actual) / actual).toBeLessThan(0.03);
    }
    if (discipline === 2) expect(r.quality?.tier).not.toBe('high');
    if (discipline === 3) expect(r.reliability).toBe('low');
    const finalPlan = dayPlan(profile, days, {}, END);
    // Machine-readable evidence from actual production functions, with separate synthetic ground truth.
    console.info('QA153_METRIC ' + JSON.stringify({ id, endWeight: Number(truth[DAYS-1].weight.toFixed(2)),
      actualTDEE: Math.round(actual), estimate: r.E == null ? null : Math.round(r.E),
      absoluteErrorPct: r.E == null ? null : Number((100*Math.abs(r.E-actual)/actual).toFixed(2)),
      quality: r.quality?.tier, score: r.quality?.score, alpha: r.alpha,
      plan: finalPlan.kind==='ok' ? finalPlan.targets.kcal : null,
      planSource: finalPlan.kind==='ok' ? finalPlan.targets.decision?.source : null,
      loggedDays: Object.values(days).filter(e=>e.kcal!=null).length,
      weighings: Object.values(days).filter(e=>e.weight!=null).length,
      partialDays: truth.filter(t=>t.partial).length }));
  });
  it.each(scenarios.filter(s => s.id === 'A1' || s.discipline !== 1))('$id: progress or low-data advice without weekly repetition', ({ id, profile, days }) => {
    let saved = structuredClone(profile);
    const shown: { reason: string; at: string }[] = [];
    for (let i = 7; i <= DAYS; i += 7) {
      const at = shiftDate(START, i);
      const card = weeklyAdvice(saved, days, {}, at);
      if (!card) continue;
      const reason = card.advice.reason;
      const prior = shown.filter(r => r.reason === reason).pop();
      if (prior) expect(at >= shiftDate(prior.at, 28), `${id}/${reason}/${at}`).toBe(true);
      shown.push({ reason, at });
      saved = structuredClone({ ...saved, advice: [...(saved.advice || []), { week: card.week, at, reason, action: 'dismissed' }] });
    }
    if (id === 'A1') {
      expect(shown.map(x => x.reason)).toContain('progress');
      expect(shown.map(x => x.reason)).not.toContain('overeat');
    } else {
      expect(shown.some(x => x.reason === 'lowData')).toBe(true);
      expect(shown.filter(x => x.reason === 'lowData').length).toBeLessThanOrEqual(7);
    }
  });
  it.each(scenarios)('$id: manual plan and adopted history survive a recalculation', ({ profile, days }) => {
    const first = shiftDate(START, 7 * 10);
    const later = shiftDate(first, 14);
    const manual = { ...profile, goals: [{ ...profile.goals![0], kcalManual: 2400 }] };
    const accepted = capturePlan(manual, days, {}, first, 1000, true);
    expect(accepted.planHistory).toHaveLength(1);
    const firstRecord = accepted.planHistory![0];
    expect(firstRecord.targets).toMatchObject({ decision: { source: 'manual' }, kcal: 2400 });
    expect(capturePlan(accepted, days, {}, first, 1001, true)).toBe(accepted);
    const revisedDiary = { ...days, [shiftDate(first, -1)]: { weight: 90, kcal: 2800 } };
    const after = capturePlan(accepted, revisedDiary, {}, later, 1100, true);
    expect(after.planHistory).toHaveLength(2);
    expect(after.planHistory![0]).toEqual(firstRecord);
    expect(dayPlan(after, revisedDiary, {}, first)).toMatchObject({
      kind: 'ok', targets: firstRecord.targets, snapshot: { id: firstRecord.id },
    });
  });
  it('fixture is reproducible and truth is separate from recorded data', () => {
    const a = fixture(PEOPLE[0], 3, generator());
    const b = fixture(PEOPLE[0], 3, generator());
    expect(a).toEqual(b);
    expect(Object.values(a.days).filter(e => e.kcal != null).length).toBeLessThan(DAYS);
    expect(a.truth.some(t => t.partial)).toBe(true);
  });
  it('alternative energy-density assumption does not make a clinical claim', () => {
    const a = fixture(PEOPLE[0], 1, generator(), 6500);
    const b = fixture(PEOPLE[0], 1, generator(), 9500);
    expect(a.truth[DAYS - 1].weight).toBeLessThan(b.truth[DAYS - 1].weight);
    for (const f of [a, b]) {
      const r = adaptiveTDEE(END, { profile: f.profile, days: f.days }, {})!;
      expect(Number.isFinite(r.E)).toBe(true);
    }
  });
});

// Explicit characterization of known defects, not desired behavior.
// Replace each characterization with the opposite safety assertion in the corresponding fix.
describe('0.69.8 known defects — #153 baseline', () => {
  const profile = scenarios[0].profile;
  const days: DayMap = {};
  for (let i = 0; i < 84; i++) {
    if (i < 56 || i % 7 < 5) days[shiftDate(START, i)] = { weight: 120 - i * 0.05, kcal: 2300, steps: 8000 };
  }
  it('REL-03: weekdays only cannot qualify as high confidence', () => {
    const r = adaptiveTDEE(shiftDate(START, 83), { profile, days }, {})!;
    expect(r.nK28).toBe(20);
    expect(r.reliability).toBe('low');
    expect(r.quality?.reasons).toContain('missingWeekends');
    expect(r.alpha).toBeLessThanOrEqual(0.35);
  });
  it('REL-03: forecast is withheld after a month of missing records', () => {
    const date = shiftDate(START, 115);
    const r = adaptiveTDEE(date, { profile, days }, {})!;
    expect(r.reliability).toBe('low');
    expect(goalForecast(r, date, 100, undefined).kind).toBe('noTrend');
  });
  it('DATA-02: partial macros are not total calories, missing goals are not success', () => {
    expect(dayKcal({ protein: 100 })).toBeUndefined();
    const date = shiftDate(START, 83);
    const p = dayPlan(profile, days, {}, date);
    if (p.kind !== 'ok') throw new Error('Expected baseline plan');
    expect(scoreDay({ kcal: p.targets.kcal }, date, p.targets, profile, NOW)).toMatchObject({ verdict: 'noData', goalAssessment: 'unknown' });
    const a = energyModel({ weight: 100, kcal: 2400, protein: 100 }, START, { profile })!;
    const b = energyModel({ weight: 100, kcal: 2400 }, START, { profile })!;
    expect(a.tef).toBe(300);
    expect(b.tef).toBe(240);
  });
  it('SAFE-04: floor wins and reversed balance is disclosed', () => {
    const t = computeTargets({ setting: { start: START, mode: 'deficit', pacePct: 0.5, proteinPerKg: 3 },
      E: 1600, weight: 100, weightSource: 'last', sex: 'male', age: 40, heightCm: 180, asOf: START });
    if ('error' in t) throw new Error('Expected baseline plan');
    expect(t.kcal).toBe(1940);
    expect(t.kcal - t.E).toBe(340);
    expect(t.kgPerWeek).toBeCloseTo(340 * 7 / 7700, 8);
    expect(t.warnings).toContain('balanceConflict');
  });
});
