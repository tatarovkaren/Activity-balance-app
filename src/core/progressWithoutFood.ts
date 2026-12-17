import { navyBodyFat } from './body';
import { dayDiff, isISODate, shiftDate, type ISODate } from './dates';
import { includesCategory } from './reinclude';
import type { DayMap, KeepMap, Profile } from './types';

export function tracksFood(profile: Pick<Profile, 'trackingMode'>): boolean {
  return profile.trackingMode !== 'withoutFood';
}

type Point = { d: ISODate; v: number };
const valid = (value: number | undefined): value is number =>
  value != null && Number.isFinite(value) && value > 0;

function median(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  const i = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[i] : (sorted[i - 1] + sorted[i]) / 2;
}

function measuredChange(points: Point[], from: ISODate) {
  const latest = points.at(-1);
  const first = points.find(p => p.d >= from);
  return {
    latest,
    change: latest && first && first.d !== latest.d ? { from: first.d, to: latest.d, value: latest.v - first.v } : null,
  };
}

/** Descriptive only. No expenditure, calorie target, or forecast inferred from these data. */
export function progressWithoutFood(days: DayMap, keep: KeepMap, profile: Pick<Profile, 'sex' | 'heightCm'>, asOf: ISODate) {
  const from = shiftDate(asOf, -27);
  const dates = Object.keys(days).filter(d => isISODate(d) && d <= asOf).sort();
  const weight: Point[] = [], waist: Point[] = [], fat: Point[] = [];
  const rawWeight: Point[] = [];
  for (const d of dates) {
    const e = days[d];
    if (valid(e.weight)) {
      rawWeight.push({ d, v: e.weight });
      // This existing marker concerns food only; it must not exclude the recorded weight.
      if (d >= from && (!e.anomaly || e.anomaly === 'incomplete' || includesCategory(keep, d, 'weight', false))) weight.push({ d, v: e.weight });
    }
    if (valid(e.waist)) waist.push({ d, v: e.waist });
    const estimated = navyBodyFat(profile.sex, e, profile.heightCm);
    if (estimated != null) fat.push({ d, v: estimated });
  }
  const latest = weight.at(-1);
  const span = latest && weight.length ? dayDiff(weight[0].d, latest.d) : 0;
  const enough = latest && weight.length >= 7 && span >= 14 && dayDiff(latest.d, asOf) <= 7;
  let trend: { kgPerWeek: number; from: ISODate; to: ISODate; count: number } | null = null;
  if (enough && latest) {
    const slopes = weight.flatMap((a, i) => weight.slice(i + 1).flatMap(b => {
      const daysApart = dayDiff(a.d, b.d);
      return daysApart >= 3 ? [(b.v - a.v) / daysApart] : [];
    }));
    if (slopes.length) trend = { kgPerWeek: median(slopes) * 7, from: weight[0].d, to: latest.d, count: weight.length };
  }
  return { from, asOf, lastWeight: rawWeight.at(-1), trend, waist: measuredChange(waist, from), estimatedFat: measuredChange(fat, from) };
}
