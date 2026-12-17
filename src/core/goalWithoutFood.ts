import { ageAt, isISODate, shiftDate, type ISODate } from './dates';
import { progressWithoutFood } from './progressWithoutFood';
import { includesCategory } from './reinclude';
import { activeGoal } from './targets';
import type { DayMap, KeepMap, Profile } from './types';

const WINDOW = 28;
const CHECK_HORIZON = 10;
const CHECKS = 4;
const MAX_FORECAST_DAYS = 42;
const MIN_DAILY_SPEED = 0.1 / 7;

type WeightPoint = { date: ISODate; kg: number };
function recentMedian(points: WeightPoint[], at: ISODate) {
  const from = shiftDate(at, -6);
  const fresh = shiftDate(at, -3);
  const window = points.filter(p => p.date >= from && p.date <= at);
  if (window.length < 3 || !window.some(p => p.date >= fresh)) return null;
  const values = window.map(p => p.kg).sort((a, b) => a - b);
  const mid = Math.floor(values.length / 2);
  return values.length % 2 ? values[mid] : (values[mid - 1] + values[mid]) / 2;
}

/** A conditional range, not a confidence interval. All checks use only observations up to asOf. */
export function goalWithoutFood(days: DayMap, keep: KeepMap, profile: Profile, asOf: ISODate) {
  const mode = activeGoal(profile.goals, asOf)?.mode;
  const age = ageAt(profile.birthDate, asOf);
  const goal = profile.goalWeightKg;
  if (profile.trackingMode !== 'withoutFood' || profile.supervisedOnboarding || age == null || age < 18 ||
      goal == null || !Number.isFinite(goal) || goal <= 0 || (mode !== 'deficit' && mode !== 'surplus')) return null;

  const minDate = shiftDate(asOf, -(WINDOW - 1 + CHECKS * CHECK_HORIZON));
  const points = Object.keys(days).filter(d => isISODate(d) && d >= minDate && d <= asOf).flatMap(date => {
    const e = days[date];
    return e.weight != null && Number.isFinite(e.weight) && e.weight > 0 &&
      (!e.anomaly || e.anomaly === 'incomplete' || includesCategory(keep, date, 'weight', false))
      ? [{ date, kg: e.weight }] : [];
  });
  const cleanDays = Object.fromEntries(points.map(p => [p.date, { weight: p.kg }]));
  const slopeAt = (at: ISODate) => progressWithoutFood(cleanDays, {}, profile, at).trend?.kgPerWeek;
  const recentKg = recentMedian(points, asOf);
  const recentSlope = slopeAt(asOf);
  if (recentKg == null || recentSlope == null) return null;

  const direction = mode === 'deficit' ? -1 : 1;
  const latest = points.filter(p => p.date >= shiftDate(asOf, -3)).sort((a,b) => a.date.localeCompare(b.date)).at(-1);
  const distance = (goal - recentKg) * direction;
  const speed = direction * recentSlope / 7;
  if (!latest || (goal - latest.kg) * direction <= 0 || distance <= 0 || speed < MIN_DAILY_SPEED) return null;

  const trendErrors: number[] = [];
  const flatErrors: number[] = [];
  for (let i = 1; i <= CHECKS; i++) {
    const cutoff = shiftDate(asOf, -i * CHECK_HORIZON);
    const end = shiftDate(cutoff, CHECK_HORIZON);
    const anchorKg = recentMedian(points, cutoff);
    const observedKg = recentMedian(points, end);
    const slope = slopeAt(cutoff);
    if (anchorKg == null || observedKg == null || slope == null || direction * slope <= 0) return null;
    trendErrors.push(Math.abs(anchorKg + slope / 7 * CHECK_HORIZON - observedKg));
    flatErrors.push(Math.abs(anchorKg - observedKg));
  }
  const sum = (a: number[]) => a.reduce((s, n) => s + n, 0);
  if (sum(trendErrors) >= sum(flatErrors)) return null;
  const slopeMargin = Math.max(Math.max(...trendErrors) / CHECK_HORIZON, speed * 0.15);
  const slow = speed - slopeMargin;
  if (slow < MIN_DAILY_SPEED) return null;
  const earliest = Math.max(1, Math.floor(distance / (speed + slopeMargin) / 7) * 7);
  const latestDay = Math.ceil(distance / slow / 7) * 7;
  if (latestDay > MAX_FORECAST_DAYS || earliest >= latestDay) return null;
  return { from: shiftDate(asOf, earliest), to: shiftDate(asOf, latestDay), checks: CHECKS };
}
