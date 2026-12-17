// Рекомендации по корректировке планки калорий и шагов (вариант Б, решение Карэна 23.11.2026).
// Раз в неделю (с понедельника, вместе с пересчётом планки) приложение ищет причину, почему результат
// не совпадает с целью, и предлагает одно действие (или выбор из 2–3) с кнопками «Применить» / «Не сейчас».
// Само ничего не меняет. Если есть куратор — рекомендация сначала уходит ему.
// Ядро отдаёт коды и числа, тексты — в src/i18n.

import { adaptiveTDEE, wls, type AdaptiveResult, type QualityReason } from './adaptive';
import { ageAt, dayDiff, parseISO, shiftDate, type ISODate } from './dates';
import { analysisKcal, KCAL_PER_KG, mifflin } from './energy';
import { planCache } from './dayscore';
import { activeGoal, CARBS_MIN, FAT_MIN_PER_KG, KCAL_FLOOR, KCAL_MANUAL_LIMITS, MIN_PAL, mondayOf, savedPlanRisks, type GoalSetting, type Targets } from './targets';
import type { AdviceMark, DayMap, KeepMap, Profile } from './types';

export const ADVICE = {
  /** Окно анализа, дней. */
  WINDOW: 28,
  /** Цель должна действовать не меньше, дней. */
  GOAL_MIN_DAYS: 14,
  /** Пауза после смены цели или применённой рекомендации, дней. */
  PAUSE_DAYS: 14,
  /** Pause the same dismissed non-safety signal, even across a new diary week. */
  DISMISS_DAYS: 28,
  MIN_WEEK_WEIGHINGS: 4,
  MIN_WEEK_FOOD_DAYS: 5,
  MIN_WEIGHINGS: 10,
  MIN_KCAL_DAYS: 20,
  /** Ест больше планки: в среднем выше +5 %. */
  OVER_SHARE: 0.05,
  /** Вес отстаёт от плана больше чем на 30 %. */
  LAG_SHARE: 0.3,
  /** Худеет быстрее 1 % веса в неделю. */
  FAST_PCT: 1,
  /** Расход по факту ниже формулы на 15 % — признак недоучёта. */
  UNDER_FORMULA: 0.15,
  /** Потолок шагов. */
  STEPS_MAX: 14000,
} as const;

/** Что можно применить одной кнопкой. */
export type AdviceAction =
  | { kind: 'kcal'; delta: number; from: number; to: number }
  | { kind: 'steps'; from: number; to: number; kcalMin: number; kcalMax: number; kgMonth: number }
  | { kind: 'date'; from: ISODate; to: ISODate };

/** Признаки недоучёта еды. */
export type UnderSign = 'lowExpenditure' | 'atMinimum' | 'emptyWeekends' | 'flatWeekdays';

export type Advice =
  /** Мало данных: взвешиваться 4 раза в неделю и вносить все дни. Планку не трогаем. */
  | { reason: 'lowData'; weighings: number; kcalDays: number; qualityScore?: number; qualityReasons?: QualityReason[] }
  | { reason: 'progress'; mode: GoalSetting['mode']; factKgWeek: number }
  | { reason: 'review'; factKgWeek: number }
  /** Ест больше планки (в профиците — меньше): где перебор. Планку не трогаем. */
  | { reason: 'overeat'; avgPct: number; weekendPct: number | null; weekdayPct: number | null; under: boolean; mode: GoalSetting['mode'] }
  /** Вносит по планке, а вес отстаёт: подозрение на недоучёт. Чек-лист и контрольная неделя. */
  | { reason: 'underreport'; signs: UnderSign[]; planKgWeek: number; factKgWeek: number }
  /** Данные надёжные, соблюдает, а темп ниже плана: на выбор — калории, шаги, дата. */
  | { reason: 'slow'; planKgWeek: number; factKgWeek: number; actions: AdviceAction[] }
  /** Худеет быстрее 1 %/нед (или набирает быстрее плана): поднять (в профиците — снизить) планку. */
  | { reason: 'fast'; planKgWeek: number; factKgWeek: number; pctWeek: number; actions: AdviceAction[] };

export interface AdviceResult {
  /** Понедельник недели, к которой относится рекомендация. */
  week: ISODate;
  advice: Advice;
}

export type { AdviceMark };

/**
 * Шаг снижения калорий по запасу до нижней границы max(минимум 1500/1200, БМР):
 * запас ≥300 → 150, 150–300 → 100, 50–150 → 50, меньше 50 → 0 (калории не снижаем).
 */
export function kcalStepDown(kcal: number, floor: number): number {
  const room = kcal - floor;
  if (room >= 300) return 150;
  if (room >= 150) return 100;
  if (room >= 50) return 50;
  return 0;
}

const round500 = (x: number) => Math.round(x / 500) * 500;

/** Новая цель по шагам от своей средней за 4 недели; null — шаги не предлагаем (больше 14 тыс.). */
export function stepsUp(avg: number): number | null {
  if (!Number.isFinite(avg) || avg < 0 || avg >= ADVICE.STEPS_MAX) return null;
  const target = Math.min(ADVICE.STEPS_MAX, round500(avg + (avg < 5000 ? 500 : 1000)));
  return target > avg ? target : null;
}

/** Честный эффект добавленных шагов: ≈ 0,5–0,65 ккал на шаг на 1000 кг (+2000 при 70 кг ≈ 70–90 ккал). */
export function stepsEffect(extra: number, weight: number): { kcalMin: number; kcalMax: number; kgMonth: number } {
  const kcalMin = Math.round((extra * weight * 0.0005) / 5) * 5;
  const kcalMax = Math.round((extra * weight * 0.00065) / 5) * 5;
  const kgMonth = Math.round((((kcalMin + kcalMax) / 2) * 30) / 7700 * 10) / 10;
  return { kcalMin, kcalMax, kgMonth };
}

/** Последняя дата, когда что-то меняли в цели: смена режима или применённая рекомендация. */
function lastChange(profile: Profile, today: ISODate): ISODate | undefined {
  const g = profile.goals || [];
  const applied = (profile.advice || []).filter((m) => m.action === 'applied').map((m) => m.at);
  return [...g.map((x) => x.start), ...applied].filter(d => d <= today).sort().pop();
}

/**
 * Рекомендация на неделю, в которую входит today. Считается по данным до конца прошлой недели
 * (окно 4 недели, необычные дни исключены). null — рекомендации нет (рано, пауза, всё по плану, отложена).
 */
export function weeklyAdvice(profile: Profile, days: DayMap, keep: KeepMap, today: ISODate): AdviceResult | null {
  if (profile.trackingMode === 'withoutFood') return null;
  const week = mondayOf(today);
  if ((profile.advice || []).some((m) => m.week === week && m.action === 'applied' && m.at <= today)) return null;
  const g = activeGoal(profile.goals, today);
  if (!g) return null;
  const end = shiftDate(week, -1);
  if (dayDiff(g.start, week) < ADVICE.GOAL_MIN_DAYS) return null;
  const changed = lastChange(profile, today);
  if (changed && dayDiff(changed, today) < ADVICE.PAUSE_DAYS) return null;
  const advice = analyze(profile, days, keep, g, end);
  if (!advice) return null;
  const dismissed = (profile.advice || []).some(m => m.action === 'dismissed' && m.reason === advice.reason &&
    m.at <= today && dayDiff(m.at, today) < ADVICE.DISMISS_DAYS && m.at >= g.start);
  return dismissed ? null : { week, advice };
}

/** Разбор окна из 4 недель, заканчивающегося днём end. */
export function analyze(profile: Profile, days: DayMap, keep: KeepMap, g: GoalSetting, end: ISODate): Advice | null {
  if (profile.trackingMode === 'withoutFood') return null;
  const r = adaptiveTDEE(end, { profile, days }, keep);
  const excl = new Set((r?.exclList || []).filter(x => x.why === 'incomplete').map((x) => x.d));
  const win: ISODate[] = [];
  for (let i = ADVICE.WINDOW - 1; i >= 0; i--) {
    const d = shiftDate(end, -i);
    if (!excl.has(d) && days[d]?.anomaly !== 'incomplete' && d >= g.start) win.push(d);
  }
  const weighings = r?.nW28 ?? 0;
  const kcalDays = win.filter((d) => (analysisKcal(days[d]) || 0) > 0);
  if (weighings < ADVICE.MIN_WEIGHINGS || kcalDays.length < ADVICE.MIN_KCAL_DAYS || r?.quality?.tier !== 'high')
    return { reason: 'lowData', weighings, kcalDays: kcalDays.length, qualityScore: r?.quality?.score, qualityReasons: r?.quality?.reasons };

  // соблюдение планки: среднее отклонение съеденного от планки дня
  const plan = planCache(profile, days, keep);
  const dev: { d: ISODate; pct: number }[] = [];
  for (const d of kcalDays) {
    const p = plan(d);
    if (p.kind === 'ok') dev.push({ d, pct: (analysisKcal(days[d])! - p.targets.kcal) / p.targets.kcal });
  }
  if (!dev.length) return null;
  const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
  const isWeekend = (d: ISODate) => [0, 6].includes(parseISO(d).getDay());
  const avgPct = avg(dev.map((x) => x.pct))!;
  const weekendPct = avg(dev.filter((x) => isWeekend(x.d)).map((x) => x.pct));
  const weekdayPct = avg(dev.filter((x) => !isWeekend(x.d)).map((x) => x.pct));
  const mode = g.mode;
  const pct100 = (x: number | null) => (x == null ? null : Math.round(x * 1000) / 10);

  const over = avgPct > ADVICE.OVER_SHARE;
  const under = avgPct < -ADVICE.OVER_SHARE;
  const intakeNote: Advice = { reason: 'overeat', avgPct: pct100(avgPct)!, weekendPct: pct100(weekendPct), weekdayPct: pct100(weekdayPct), under, mode };
  const cur = plan(end);
  if (cur.kind !== 'ok' || !r || r.slope == null || !r.trendW) return null;
  const tg = cur.targets;
  const planKgWeek = tg.kgPerWeek;
  const factKgWeek = r.slope * 7;
  const weight = r.trendW;
  const pctWeek = (Math.abs(factKgWeek) / weight) * 100;
  const kgW = (x: number) => Math.round(x * 100) / 100;
  const age = ageAt(profile.birthDate, end) ?? 30;
  const bmr = mifflin(profile.sex, weight, profile.heightCm, age);
  const floor = Math.max(KCAL_FLOOR[profile.sex], Math.ceil(bmr), Math.ceil(tg.protein * 4 + Math.round(FAT_MIN_PER_KG * tg.weight) * 9 + CARBS_MIN * 4));
  if ((cur.snapshot && savedPlanRisks(tg,r,profile,end).length) || tg.warnings.includes('balanceConflict') || tg.decision?.source === 'held') return { reason: 'review', factKgWeek: kgW(factKgWeek) };
  // Calories alone do not mean the outcome is off track. Confirm the weight
  // and calorie patterns independently in two completed calendar weeks.
  const weightExcluded = new Set(r.weightExcluded ?? []);
  const foodExcluded = new Set(r.foodExcluded ?? []);
  const support = [7, 0].map(back => {
    const last = shiftDate(end, -back);
    const first = shiftDate(last, -6);
    const weights = win.filter(d => d >= first && d <= last && !weightExcluded.has(d) &&
      Number.isFinite(days[d]?.weight) && (days[d]?.weight ?? 0) > 0);
    const food = dev.filter(x => x.d >= first && x.d <= last && !foodExcluded.has(x.d));
    const fit = weights.length >= ADVICE.MIN_WEEK_WEIGHINGS &&
      dayDiff(weights[0], weights[weights.length - 1]) >= 3
      ? wls(weights.map(d => [dayDiff(first, d), days[d].weight!, 1])) : null;
    return { kgWeek: fit ? fit.slope * 7 : null, intake: food.length >= ADVICE.MIN_WEEK_FOOD_DAYS ? avg(food.map(x => x.pct)) : null };
  });
  const corridor = weight * 0.0025;
  // Near-zero movement (including floating-point noise in a flat series) is not progress.
  const flatBand = weight * 0.001;
  const offTrend = (value: number) => mode === 'maintain' ? Math.abs(value) > corridor
    : mode === 'deficit' ? value >= -flatBand : value <= flatBand;
  const matchingIntakeDeviation = mode === 'deficit' ? over : mode === 'surplus' ? under
    : (factKgWeek > 0 && over) || (factKgWeek < 0 && under);
  const persistentIntakeMismatch = offTrend(factKgWeek) && matchingIntakeDeviation &&
    support.every(w => w.kgWeek != null && offTrend(w.kgWeek) &&
      (mode !== 'maintain' || Math.sign(w.kgWeek) === Math.sign(factKgWeek)) &&
      w.intake != null && (over ? w.intake > ADVICE.OVER_SHARE : w.intake < -ADVICE.OVER_SHARE));
  if (mode === 'maintain') {
    if (!offTrend(factKgWeek)) return { reason: 'progress', mode, factKgWeek: kgW(factKgWeek) };
    return persistentIntakeMismatch ? intakeNote : { reason: 'review', factKgWeek: kgW(factKgWeek) };
  }
  const kcalAction = (delta: number): AdviceAction[] => {
    const action = safeKcalAction(tg, delta, floor);
    return action ? [action] : [];
  };

  if (mode === 'deficit') {
    // 5. худеет быстрее 1 % в неделю — поднять планку, чтобы сберечь мышцы
    if (factKgWeek < 0 && pctWeek > ADVICE.FAST_PCT) {
      // ест заметно меньше планки — дело не в планке: добирать её, а не поднимать
      if (under) return intakeNote;
      const delta = pctWeek > 1.25 ? 150 : 100;
      return { reason: 'fast', planKgWeek: kgW(planKgWeek), factKgWeek: kgW(factKgWeek), pctWeek: Math.round(pctWeek * 100) / 100, actions: kcalAction(delta) };
    }
    // A deficit below the plan is not a reason to restrict further.
    if (under) return null;
    if (persistentIntakeMismatch) return intakeNote;
    if (!offTrend(factKgWeek) && (over || factKgWeek <= planKgWeek * (1 - ADVICE.LAG_SHARE)))
      return { reason: 'progress', mode, factKgWeek: kgW(factKgWeek) };
    // 3–4. вес отстаёт от плана больше чем на 30 %
    if (!over && planKgWeek < 0 && factKgWeek > planKgWeek * (1 - ADVICE.LAG_SHARE)) {
      const signs = underSigns(r, days, win, bmr);
      if (signs.length) return { reason: 'underreport', signs, planKgWeek: kgW(planKgWeek), factKgWeek: kgW(factKgWeek) };
      const actions: AdviceAction[] = [];
      const step = kcalStepDown(tg.kcal, floor);
      if (step) actions.push(...kcalAction(-step));
      const steps = win.map((d) => days[d]?.steps || 0).filter((x) => x > 0);
      const avgSteps = avg(steps);
      const to = avgSteps != null && steps.length >= 10 ? stepsUp(avgSteps) : null;
      if (to != null && to > profile.stepGoal) actions.push({ kind: 'steps', from: profile.stepGoal, to, ...stepsEffect(to - Math.max(avgSteps!, 0), weight) });
      const shifted = shiftedDate(g, profile, weight, factKgWeek, end);
      if (shifted) actions.push(shifted);
      if (!actions.length) return null;
      return { reason: 'slow', planKgWeek: kgW(planKgWeek), factKgWeek: kgW(factKgWeek), actions };
    }
    return factKgWeek < 0 && Math.abs(factKgWeek) >= Math.abs(planKgWeek) * 0.7 && Math.abs(factKgWeek) <= Math.abs(planKgWeek) * 1.3
      ? { reason: 'progress', mode, factKgWeek: kgW(factKgWeek) } : null;
  }

  // профицит: набирает быстрее плана — снизить планку; медленнее — поднять
  if (planKgWeek > 0 && factKgWeek > planKgWeek * (1 + ADVICE.LAG_SHARE)) {
    if (under) return { reason: 'review', factKgWeek: kgW(factKgWeek) };
    return { reason: 'fast', planKgWeek: kgW(planKgWeek), factKgWeek: kgW(factKgWeek), pctWeek: Math.round(pctWeek * 100) / 100, actions: kcalAction(-100) };
  }
  if (persistentIntakeMismatch) return intakeNote;
  if (!offTrend(factKgWeek) && under) return { reason: 'progress', mode, factKgWeek: kgW(factKgWeek) };
  if (!over && planKgWeek > 0 && factKgWeek < planKgWeek * (1 - ADVICE.LAG_SHARE)) {
    const actions: AdviceAction[] = kcalAction(100);
    const shifted = shiftedDate(g, profile, weight, factKgWeek, end);
    if (shifted) actions.push(shifted);
    return { reason: 'slow', planKgWeek: kgW(planKgWeek), factKgWeek: kgW(factKgWeek), actions };
  }
  return factKgWeek > 0 && planKgWeek > 0 && Math.abs(factKgWeek - planKgWeek) <= planKgWeek * ADVICE.LAG_SHARE
    ? { reason: 'progress', mode, factKgWeek: kgW(factKgWeek) } : null;
}

/** Every actionable calorie proposal must still fit the selected direction and computational limits. */
export function safeKcalAction(tg: Targets, delta: number, floor: number): Extract<AdviceAction, { kind: 'kcal' }> | null {
  const to = tg.kcal + delta;
  if (!Number.isFinite(to) || !delta || to < floor || to < KCAL_MANUAL_LIMITS[0] || to > KCAL_MANUAL_LIMITS[1]) return null;
  if (tg.warnings.includes('balanceConflict') || tg.decision?.source === 'held') return null;
  const balance = to - tg.E;
  const pace = balance * 7 / KCAL_PER_KG / tg.weight * 100;
  if (tg.mode === 'deficit' && (balance >= 0 || pace < -1) || tg.mode === 'surplus' && (balance <= 0 || pace > 0.5)) return null;
  return { kind: 'kcal', delta, from: tg.kcal, to };
}

/** A separate non-actionable safety notice, unaffected by ordinary recommendation pauses or a curator.
 * Requires two agreeing, recent trends; never infers body composition from scale weight.
 */
export function safetyNotice(profile: Profile, days: DayMap, keep: KeepMap, today: ISODate): { pctWeek: number } | null {
  const r = adaptiveTDEE(shiftDate(today, -1), { profile, days }, keep);
  if (!r?.quality || r.quality.weightAge > 3 || r.nW28 < 14 || !r.trendW || r.slope == null || r.recentSlope == null) return null;
  const pct = -Math.max(r.slope, r.recentSlope) * 7 / r.trendW * 100;
  return pct > ADVICE.FAST_PCT ? { pctWeek: Math.round(pct * 100) / 100 } : null;
}

/** Признаки недоучёта еды в окне. */
function underSigns(r: AdaptiveResult, days: DayMap, win: ISODate[], bmr: number): UnderSign[] {
  const out: UnderSign[] = [];
  const fact = r.fact ?? r.E;
  if (fact != null && r.formula != null && fact <= r.formula * (1 - ADVICE.UNDER_FORMULA)) out.push('lowExpenditure');
  if (fact != null && fact <= bmr * MIN_PAL + 1) out.push('atMinimum');
  const wd = (d: ISODate) => parseISO(d).getDay();
  const weekend = win.filter((d) => wd(d) === 0 || wd(d) === 6);
  const weekdays = win.filter((d) => wd(d) !== 0 && wd(d) !== 6);
  const filled = (list: ISODate[]) => list.filter((d) => (analysisKcal(days[d]) || 0) > 0);
  if (weekend.length >= 4 && filled(weekend).length <= weekend.length / 2 && filled(weekdays).length >= weekdays.length * 0.8)
    out.push('emptyWeekends');
  const k = filled(weekdays).map((d) => analysisKcal(days[d])!);
  if (out.length && k.length >= 8) {
    const m = k.reduce((a, b) => a + b, 0) / k.length;
    const sd = Math.sqrt(k.reduce((a, b) => a + (b - m) ** 2, 0) / k.length);
    if (m > 0 && sd / m < 0.03) out.push('flatWeekdays');
  }
  return out;
}

/** «Сдвинуть дату цели» — только если цель задана датой: новая дата по фактическому темпу. */
function shiftedDate(g: GoalSetting, profile: Profile, weight: number, factKgWeek: number, end: ISODate): AdviceAction | null {
  if (!g.targetDate || !profile.goalWeightKg) return null;
  const need = profile.goalWeightKg - weight;
  if (!factKgWeek || Math.sign(need) !== Math.sign(factKgWeek)) return null;
  const to = shiftDate(end, Math.ceil((need / factKgWeek) * 7));
  if (to <= g.targetDate || dayDiff(end, to) > 730) return null;
  return { kind: 'date', from: g.targetDate, to };
}

/** Настройка цели после применения действия (для setGoal или предложения куратора). */
export function applyAction(g: GoalSetting, a: AdviceAction): Omit<GoalSetting, 'start' | 'by'> | null {
  const { start: _s, by: _b, ...rest } = g;
  if (a.kind === 'kcal') {
    if (!Number.isFinite(a.delta) || !a.delta || a.to !== a.from + a.delta || a.to < KCAL_MANUAL_LIMITS[0] || a.to > KCAL_MANUAL_LIMITS[1]) return null;
    return g.kcalManual != null ? { ...rest, kcalManual: a.to } : { ...rest, kcalAdjust: (g.kcalAdjust || 0) + a.delta || undefined };
  }
  if (a.kind === 'date') return { ...rest, targetDate: a.to };
  return null;
}
