import { adaptiveTDEE, wls } from './adaptive';
import { ADVICE, weeklyAdvice } from './advice';
import { ageAt, dateRange, dayDiff, parseISO, shiftDate, toLocalISO, type ISODate } from './dates';
import { dayKcal } from './energy';
import { activeGoal, mondayOf } from './targets';
import { DEFAULT_PROFILE, type DayMap, type KeepMap, type Lang, type Profile } from './types';

type Trend = 'down' | 'steady' | 'up';
type Status = 'neutral' | 'archive' | 'noGoal' | 'needWeight' | 'needFood' | 'coach' | 'recentPlan'
  | 'loggedAbove' | 'loggedBelow' | 'reviewLogs' | 'slowerLoss' | 'fasterLoss'
  | 'slowerGain' | 'fasterGain' | 'maintenanceSteady' | 'maintenanceDrift'
  | 'atGoal' | 'activityLower' | 'lossTrend' | 'gainTrend' | 'observe';

interface EvidenceWindow {
  from: ISODate;
  to: ISODate;
  weights: number;
  foodDays: number;
}

export interface LightProgress {
  trend?: Trend;
  status: Status;
  evidence?: {
    observation: EvidenceWindow;
    comparison?: EvidenceWindow;
    stepCoverage?: {
      recent: number;
      previous: number;
    };
  };
}

const direction = (slope: number): Trend =>
  slope * 7 < -0.1 ? 'down' : slope * 7 > 0.1 ? 'up' : 'steady';

function finitePositive(n: number | undefined): n is number {
  return typeof n === 'number' && Number.isFinite(n) && n > 0;
}

export function canShowLightProgress(profile: Profile, today: ISODate): boolean {
  const age = ageAt(profile.birthDate, today);
  return !!profile.onboarded && profile.birthDate !== DEFAULT_PROFILE.birthDate
    && age != null && age >= 18 && age <= 120 && toLocalISO(parseISO(profile.birthDate)) === profile.birthDate;
}

function sampleWindow(profile: Profile, days: DayMap, keep: KeepMap, to: ISODate) {
  const from = shiftDate(to, 1 - ADVICE.WINDOW);
  const flagged = new Set((adaptiveTDEE(to, { profile, days }, keep)?.exclList ?? []).map(({ d }) => d));
  const dates = dateRange(from, to).filter(d => !days[d]?.anomaly && !flagged.has(d));
  const weights = dates.filter(d => finitePositive(days[d]?.weight)).length;
  const foodDays = dates.filter(d => finitePositive(dayKcal(days[d]))).length;
  return { dates, evidence: { from, to, weights, foodDays } };
}

export function lightProgress(profile: Profile, days: DayMap, keep: KeepMap, date: ISODate,
  today: ISODate, hasCurator: boolean): LightProgress {
  if (!canShowLightProgress(profile, today) || date > today) return { status: 'neutral' };

  const { dates, evidence: observation } = sampleWindow(profile, days, keep, date);
  const { from, foodDays } = observation;
  const points: [number, number, number][] = [];
  for (const day of dates) {
    const weight = days[day]?.weight;
    if (finitePositive(weight)) points.push([dayDiff(from, day), weight, 1]);
  }
  // Same fitted weight-trend method as Charts, with a fixed 28-day window.
  const spread = (points.at(-1)?.[0] ?? 0) - (points[0]?.[0] ?? 0);
  const fit = points.length >= ADVICE.MIN_WEIGHINGS && spread >= 13 ? wls(points) : null;
  const trend = fit ? direction(fit.slope) : undefined;
  const result = (status: Status, details?: Omit<NonNullable<LightProgress['evidence']>, 'observation'>): LightProgress =>
    ({ trend, status, evidence: { observation, ...details } });
  if (date < today) return result('archive');
  if (hasCurator) return result('coach');
  const goal = activeGoal(profile.goals, today);
  if (!goal) return result('noGoal');
  if (!fit) return result('needWeight');
  if (foodDays < ADVICE.MIN_KCAL_DAYS) return result('needFood');

  // The existing weekly selector enforces cadence and its prior-week boundaries.
  // Its returned numeric actions are never rendered or applied here.
  const lastChange = [...(profile.goals ?? []).map(g => g.start),
    ...(profile.advice ?? []).filter(m => m.action === 'applied').map(m => m.at)]
    .filter(day => day <= today).sort().at(-1);
  if (lastChange && dayDiff(lastChange, today) < ADVICE.PAUSE_DAYS) return result('recentPlan');
  const week = weeklyAdvice(profile, days, keep, today);
  const advice = week?.advice;
  const weeklyResult = (status: Status) => result(status, {
    comparison: sampleWindow(profile, days, keep, shiftDate(week?.week ?? mondayOf(today), -1)).evidence,
  });
  if (advice?.reason === 'fast' && goal.mode === 'deficit' && advice.factKgWeek < advice.planKgWeek) return weeklyResult('fasterLoss');
  if (advice?.reason === 'overeat') return weeklyResult(advice.under ? 'loggedBelow' : 'loggedAbove');
  if (advice?.reason === 'underreport') return weeklyResult('reviewLogs');
  if (advice?.reason === 'slow') return weeklyResult(goal.mode === 'surplus' ? 'slowerGain' : 'slowerLoss');
  if (advice?.reason === 'fast' && goal.mode === 'surplus') return weeklyResult('fasterGain');
  if (advice?.reason === 'lowData') return weeklyResult('observe');

  const target = profile.goalWeightKg;
  if (finitePositive(target) && goal.mode !== 'maintain'
    && points.filter(([x]) => x >= ADVICE.WINDOW - 7).length >= 3
    && [ADVICE.WINDOW - 7, ADVICE.WINDOW - 1].every(x =>
      goal.mode === 'deficit' ? fit.at(x) <= target : fit.at(x) >= target)) return result('atGoal');

  const weeklySteps = (a: number, b: number) => dates
    .filter(d => dayDiff(d, today) >= a && dayDiff(d, today) <= b)
    .map(d => days[d]?.steps)
    .filter((n): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0);
  const recent = weeklySteps(1, 7), past = weeklySteps(8, 14);
  if (recent.length >= 5 && past.length >= 5) {
    const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
    const gap = mean(past) - mean(recent);
    if (gap >= 500 && gap >= mean(past) * 0.15) return result('activityLower', { stepCoverage: { recent: recent.length, previous: past.length } });
  }
  if (goal.mode === 'maintain') return result(trend === 'steady' ? 'maintenanceSteady' : 'maintenanceDrift');
  if (goal.mode === 'deficit' && trend === 'down') return result('lossTrend');
  if (goal.mode === 'surplus' && trend === 'up') return result('gainTrend');
  return result('observe');
}

export type ProgressRoute = 'charts' | 'weight' | 'food' | 'profile';
type Copy = { text: string; route?: ProgressRoute };
export const lightProgressCopy: Record<Lang, Record<Status, Copy>> = {
  ru: {
    neutral: { text: 'Здесь можно посмотреть записи дневника.' },
    archive: { text: 'Сводка на выбранную дату.', route: 'charts' },
    noGoal: { text: 'Цель не указана. Её можно посмотреть или задать в профиле.', route: 'profile' },
    needWeight: { text: 'Замеров пока недостаточно, чтобы показать тенденцию за 28 дней.', route: 'weight' },
    needFood: { text: 'Данных о питании пока недостаточно, чтобы сравнить записи с планом.', route: 'food' },
    coach: { text: 'Записи и план можно обсудить с куратором.' },
    recentPlan: { text: 'Цель или план недавно изменились. Для сравнения нужно больше данных.' },
    loggedAbove: { text: 'В дни с записями калорий в среднем больше, чем указано в плане. Сравнение не учитывает дни без записей.', route: 'food' },
    loggedBelow: { text: 'В дни с записями калорий в среднем меньше, чем указано в плане. Сравнение не учитывает дни без записей.', route: 'food' },
    reviewLogs: { text: 'Записи питания и динамика веса не дают однозначной картины. Дневник можно просмотреть за отдельные дни.', route: 'food' },
    slowerLoss: { text: 'По записям за завершённый период динамика веса не соответствует темпу снижения, указанному в плане.', route: 'charts' },
    fasterLoss: { text: 'По замерам за завершённый период снижение веса было быстрее темпа в плане.', route: 'charts' },
    slowerGain: { text: 'По записям за завершённый период динамика веса не соответствует темпу набора, указанному в плане.', route: 'charts' },
    fasterGain: { text: 'По замерам за завершённый период прибавка веса была больше, чем в плане.', route: 'charts' },
    maintenanceSteady: { text: 'По замерам за этот период заметной тенденции к росту или снижению веса не видно.', route: 'charts' },
    maintenanceDrift: { text: 'По замерам за этот период видна тенденция изменения веса.', route: 'charts' },
    atGoal: { text: 'В последнюю неделю линия тренда была на отметке цели или за ней. Это оценка по записям, не вывод о состоянии здоровья.', route: 'charts' },
    activityLower: { text: 'В дни с записями шагов их среднее за последнюю неделю ниже, чем за предыдущую. Дни без записей исключены.' },
    lossTrend: { text: 'В отдельных замерах вес может расти, даже когда линия тренда снижается.', route: 'charts' },
    gainTrend: { text: 'В отдельных замерах вес может снижаться, даже когда линия тренда растёт.', route: 'charts' },
    observe: { text: 'Дневные значения могут колебаться. Динамику можно посмотреть на графике.', route: 'charts' },
  },
  en: {
    neutral: { text: 'You can view your diary entries here.' },
    archive: { text: 'Summary for the selected date.', route: 'charts' },
    noGoal: { text: 'No goal is set. You can view or set one in Profile.', route: 'profile' },
    needWeight: { text: 'There are not enough measurements yet to show a 28-day trend.', route: 'weight' },
    needFood: { text: 'There are not enough food entries yet to compare them with the plan.', route: 'food' },
    coach: { text: 'You can discuss your entries and plan with your coach.' },
    recentPlan: { text: 'Your goal or plan changed recently. More data is needed for comparison.' },
    loggedAbove: { text: 'On days with entries, logged calories averaged higher than the plan. Days without entries are not included.', route: 'food' },
    loggedBelow: { text: 'On days with entries, logged calories averaged lower than the plan. Days without entries are not included.', route: 'food' },
    reviewLogs: { text: 'Food entries and weight trends do not give a clear picture. You can review individual days in the diary.', route: 'food' },
    slowerLoss: { text: 'The recorded weight trend did not match the planned rate of weight loss over the completed period.', route: 'charts' },
    fasterLoss: { text: 'Recorded weight loss was faster than planned over the completed period.', route: 'charts' },
    slowerGain: { text: 'The recorded weight trend did not match the planned rate of weight gain over the completed period.', route: 'charts' },
    fasterGain: { text: 'Recorded weight gain was higher than planned over the completed period.', route: 'charts' },
    maintenanceSteady: { text: 'The measurements do not show a clear upward or downward trend over this period.', route: 'charts' },
    maintenanceDrift: { text: 'The measurements show a change in the weight trend over this period.', route: 'charts' },
    atGoal: { text: 'The trend line has been at or beyond the goal for the last week. This is an estimate from entries, not an assessment of health.', route: 'charts' },
    activityLower: { text: 'On days with step entries, the latest weekly average was lower than the previous week. Days without entries are excluded.' },
    lossTrend: { text: 'Individual measurements can go up even when the trend line is going down.', route: 'charts' },
    gainTrend: { text: 'Individual measurements can go down even when the trend line is going up.', route: 'charts' },
    observe: { text: 'Daily readings can fluctuate. You can view the trend in Charts.', route: 'charts' },
  },
};
