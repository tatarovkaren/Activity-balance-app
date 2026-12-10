// Формулы расхода энергии (ТЗ v35, раздел 5) с режимом мужчина / женщина.
// Итог = БМР + шаги + тренировка + переваривание. Всё, кроме БМР, — «сверх покоя».

import { ageAt, shiftDate, type ISODate } from './dates';
import { completedWorkouts } from './workout-sessions';
import type { DayEntry, DayMap, Profile, Sex } from './types';

export const KCAL_PER_KG = 7700;
export const DEFAULT_PACE = 130; // шаг/мин, пока нет своих тренировок с шагами
export const PACE_MIN = 40;
export const PACE_MAX = 200;

export type WorkoutKind = 'none' | 'strength' | 'cardioNoSteps' | 'cardioLegs';

// Тип тренировки — свободный текст на любом языке интерфейса (русские и английские слова).
const STRENGTH_RE =
  /сил|зал|желез|отжим|присед|подтяг|выпад|планк|пресс|собствен|турник|брус|гантел|штанг|гири|гиря|strength|gym|weight|lift|push-?up|squat|pull-?up|chin-?up|lunge|plank|\babs\b|calisthenic|dumbbell|barbell|kettlebell|resistance/;
const NO_STEP_RE = /вело|плав|бассейн|гребл|байдар|bike|cycl|swim|pool|\brow|kayak|canoe/;

export function classifyWorkout(type: string | undefined, minutes: number | undefined, choice?: 'cardio' | 'strength'): WorkoutKind {
  if (!(minutes && minutes > 0)) return 'none';
  const t = String(type || '').toLowerCase();
  // вид выбран явно: «силовая» — по нагрузке; «кардио» — по пульсу, а шаги вычитаются,
  // только если по названию это не вело/плавание/гребля
  if (choice === 'strength') return 'strength';
  if (choice === 'cardio') return NO_STEP_RE.test(t) ? 'cardioNoSteps' : 'cardioLegs';
  if (/^\s*(нет|none|no)\s*$/.test(t)) return 'none';
  if (STRENGTH_RE.test(t)) return 'strength';
  if (NO_STEP_RE.test(t)) return 'cardioNoSteps';
  return 'cardioLegs';
}

export function mifflin(sex: Sex, w: number, h: number, age: number): number {
  return 10 * w + 6.25 * h - 5 * age + (sex === 'male' ? 5 : -161);
}

/** БМР по сухой массе (Кетч — МакАрдл): 370 + 21,6 × сухая масса. */
export function leanMassBmr(w: number, bodyFatPct: number): number {
  return 370 + 21.6 * w * (1 - bodyFatPct / 100);
}

/** Формула Кейтеля, валовые ккал/мин по среднему пульсу. */
export function keytelGross(sex: Sex, hr: number, w: number, age: number): number {
  return sex === 'male'
    ? (-55.0969 + 0.6309 * hr + 0.1988 * w + 0.2017 * age) / 4.184
    : (-20.4022 + 0.4472 * hr - 0.1263 * w + 0.074 * age) / 4.184;
}

export function macroKcal(p?: number, f?: number, c?: number): number | undefined {
  if (p == null && f == null && c == null) return undefined;
  return (p || 0) * 4 + (f || 0) * 9 + (c || 0) * 4;
}

/**
 * Ккал, введённые вручную (или из FatSecret / фото), не сходятся с Б×4 + Ж×9 + У×4.
 * Допуск — max(100 ккал, 15 %): у FatSecret и этикеток бывают расхождения из‑за клетчатки
 * (≈2 ккал/г вместо 4), алкоголя (7 ккал/г, в БЖУ не входит) и округлений.
 * Если БЖУ введены не все, предупреждаем только когда они уже дают больше калорий, чем введено.
 */
export const KCAL_MISMATCH_ABS = 100;
export const KCAL_MISMATCH_REL = 0.15;
export type KcalMismatch = { kcal: number; macro: number; diff: number };
export function kcalMismatch(e: Pick<DayEntry, 'kcal' | 'kcalManual' | 'protein' | 'fat' | 'carbs'> | undefined): KcalMismatch | undefined {
  if (!e || !e.kcalManual || e.kcal == null || e.kcal <= 0) return undefined;
  const m = macroKcal(e.protein, e.fat, e.carbs);
  if (m == null || m <= 0) return undefined;
  const macro = Math.round(m);
  const diff = Math.round(e.kcal - macro);
  const tol = Math.max(KCAL_MISMATCH_ABS, KCAL_MISMATCH_REL * Math.max(e.kcal, macro));
  if (Math.abs(diff) <= tol) return undefined;
  const full = e.protein != null && e.fat != null && e.carbs != null;
  if (!full && diff > 0) return undefined;
  return { kcal: e.kcal, macro, diff };
}

/** Coverage of recorded fields, not proof that all food was logged.
 * A calorie-only diary remains usable for energy estimates, but is not confirmed complete.
 * Zero macros are valid; missing or invalid values are not zero.
 */
export function nutritionEvidence(e: DayEntry | undefined) {
  const valid = (v: number | undefined): v is number => v != null && Number.isFinite(v) && v >= 0;
  const macros = [e?.protein, e?.fat, e?.carbs];
  const macroCount = macros.filter(valid).length;
  const fullMacros = macroCount === 3;
  const explicit = valid(e?.kcal) && e.kcal > 0 && (e.kcalManual !== false || fullMacros);
  const derived = fullMacros ? macroKcal(e?.protein, e?.fat, e?.carbs) : undefined;
  const total = explicit ? e.kcal : derived != null && derived > 0 ? derived : undefined;
  const partial = e?.anomaly === 'incomplete';
  const coverage: 'none' | 'partial' | 'complete' = total != null && fullMacros && !partial
    ? 'complete' : total != null || macroCount > 0 || partial ? 'partial' : 'none';
  return { coverage, total, macroCount, explicitlyIncomplete: partial, source: explicit ? 'recorded' as const : total != null ? 'macros' as const : undefined };
}

/** Daily total, not the sum of an incomplete set of macros. */
export function dayKcal(e: DayEntry | undefined): number | undefined {
  return nutritionEvidence(e).total;
}

/** Explicitly incomplete days cannot establish a full-day energy balance. */
export function analysisKcal(e: DayEntry | undefined): number | undefined {
  const n = nutritionEvidence(e);
  return n.explicitlyIncomplete ? undefined : n.total;
}

/** Вес из записи дня, а если его нет — ближайший за предыдущие 3 дня. */
export function weightNear(days: DayMap, iso: ISODate): number | undefined {
  for (let i = 0; i < 4; i++) {
    const w = days[shiftDate(iso, -i)]?.weight;
    if (w && w > 0) return w;
  }
  return undefined;
}

/**
 * Личный темп шагов на кардио на ногах = Σ введённых шагов / Σ минут по прошлым дням,
 * ограничение 40–200 шаг/мин; без своих данных — 130.
 */
export class PaceIndex {
  private dates: ISODate[] = [];
  private cumSteps: number[] = [];
  private cumMin: number[] = [];

  constructor(days: DayMap) {
    let s = 0;
    let m = 0;
    for (const date of Object.keys(days).sort()) {
      const previousMin = m;
      for (const w of completedWorkouts(days[date])) {
        if (classifyWorkout(w.workoutType, w.workoutMin, w.workoutKind) !== 'cardioLegs' || !(w.workoutSteps && w.workoutSteps > 0)) continue;
        s += w.workoutSteps;
        m += w.workoutMin!;
      }
      if (m === previousMin) continue;
      this.dates.push(date);
      this.cumSteps.push(s);
      this.cumMin.push(m);
    }
  }

  /** Темп по тренировкам строго до даты iso. */
  paceBefore(iso: ISODate): { pace: number; personal: boolean } {
    let lo = 0;
    let hi = this.dates.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.dates[mid] < iso) lo = mid + 1;
      else hi = mid;
    }
    if (lo === 0) return { pace: DEFAULT_PACE, personal: false };
    const p = this.cumSteps[lo - 1] / this.cumMin[lo - 1];
    return { pace: Math.min(PACE_MAX, Math.max(PACE_MIN, p)), personal: true };
  }
}

export interface EnergyResult {
  bmr: number;
  neat: number;
  train: number;
  tef: number;
  total: number;
  intake: number | undefined;
  weight: number;
  age: number;
  kind: WorkoutKind;
  /** Сколько шагов вычтено из дневных как уже учтённые в тренировке. */
  workoutStepsDeducted: number;
  workoutStepsSource: 'tracker' | 'estimate' | 'mixed' | 'none';
  pace: number;
  pacePersonal: boolean;
}

export interface EnergyCtx {
  profile: Pick<Profile, 'sex' | 'birthDate' | 'heightCm' | 'bmrFormula'>;
  /** Вес на случай, если в записи дня его нет. */
  fallbackWeight?: number;
  pace?: { pace: number; personal: boolean };
  /** Последний известный % жира (для БМР по сухой массе). */
  bodyFatPct?: number;
}

export function energyModel(e: DayEntry, iso: ISODate, ctx: EnergyCtx): EnergyResult | null {
  const { sex, heightCm: h, birthDate, bmrFormula } = ctx.profile;
  const age = ageAt(birthDate, iso);
  const w = e.weight && e.weight > 0 ? e.weight : ctx.fallbackWeight;
  if (!(w && w > 0 && h > 0 && age != null)) return null;

  const bmr =
    bmrFormula === 'lean' && ctx.bodyFatPct && ctx.bodyFatPct > 0
      ? leanMassBmr(w, ctx.bodyFatPct)
      : mifflin(sex, w, h, age);

  const steps = e.steps || 0;
  const pace = ctx.pace || { pace: DEFAULT_PACE, personal: false };
  let trackerSteps = 0;
  let estimatedSteps = 0;
  let hasTracker = false;
  let hasEstimate = false;
  let train = 0;
  let kind: WorkoutKind = 'none';
  for (const session of completedWorkouts(e)) {
    const min = session.workoutMin!;
    const sessionKind = classifyWorkout(session.workoutType, min, session.workoutKind);
    if (kind === 'none') kind = sessionKind;
    if (sessionKind === 'cardioLegs') {
      if (session.workoutSteps != null && session.workoutSteps >= 0) {
        trackerSteps += session.workoutSteps;
        hasTracker = true;
      } else {
        estimatedSteps += Math.round(min * pace.pace);
        hasEstimate = true;
      }
    }
    if (sessionKind === 'strength') {
      train += (3.5 * w * min) / 60;
    } else {
      const hr = session.hrAvg || 0;
      train += hr > 0 ? Math.max(0, keytelGross(sex, hr, w, age) - bmr / 1440) * min : (4 * w * min) / 60;
    }
  }

  // Шаги всех тренировок вычитаются из дневного итога один раз.
  const deducted = Math.min(steps, trackerSteps + estimatedSteps);
  const source = hasTracker ? (hasEstimate ? 'mixed' : 'tracker') : hasEstimate ? 'estimate' : 'none';
  const neat = (steps - deducted) * 0.00042 * w;

  const intake = dayKcal(e);
  const P = e.protein || 0;
  const F = e.fat || 0;
  const C = e.carbs || 0;
  const knownTef = 0.25 * P * 4 + 0.07 * C * 4 + 0.02 * F * 9;
  // Estimate unallocated energy only when macros are incomplete; never double-count them.
  const remaining = nutritionEvidence(e).macroCount < 3 ? Math.max(0, (intake || 0) - (P * 4 + F * 9 + C * 4)) : 0;
  const tef = knownTef + 0.1 * remaining;

  return {
    bmr,
    neat,
    train,
    tef,
    total: bmr + neat + train + tef,
    intake,
    weight: w,
    age,
    kind,
    workoutStepsDeducted: deducted,
    workoutStepsSource: source,
    pace: pace.pace,
    pacePersonal: pace.personal,
  };
}

/** Средние за окно дней (для блока «7 дней»). */
export function windowStats(
  days: DayMap,
  sel: ISODate,
  n: number,
  model: (e: DayEntry, d: ISODate) => EnergyResult | null,
): { intake: number; total: number; n: number } | null {
  let si = 0;
  let st = 0;
  let k = 0;
  for (let i = 0; i < n; i++) {
    const d = shiftDate(sel, -i);
    const e = days[d];
    if (!e) continue;
    const m = model(e, d);
    if (!m || !(m.intake && m.intake > 0) || analysisKcal(e) == null) continue;
    si += m.intake;
    st += m.total;
    k++;
  }
  return k ? { intake: si / k, total: st / k, n: k } : null;
}
