import type { AdaptiveResult } from './adaptive';
import type { ISODate } from './dates';
import { activeGoal } from './targets';
import type { Profile } from './types';

type Bounds = NonNullable<Profile['maintenanceCorridor']>;
const valid = (v: number) => Number.isFinite(v) && v >= 20 && v <= 400;

export function validCorridor(bounds: Bounds | undefined): bounds is Bounds {
  return !!bounds && valid(bounds.low) && valid(bounds.high) && bounds.low < bounds.high;
}

export function parseCorridor(low: string, high: string): Bounds | undefined {
  const parse = (text: string) => /^\d{1,3}(?:[.,]\d)?$/.test(text.trim()) ? Number(text.trim().replace(',', '.')) : NaN;
  const bounds = { low: parse(low), high: parse(high) };
  return validCorridor(bounds) ? bounds : undefined;
}

export function maintenanceStatus(profile: Profile, date: ISODate, adaptive: AdaptiveResult | null) {
  if (profile.supervisedOnboarding || activeGoal(profile.goals, date)?.mode !== 'maintain' || !validCorridor(profile.maintenanceCorridor)) return null;
  const { low, high } = profile.maintenanceCorridor;
  const weight = adaptive?.trendW;
  if (!adaptive?.quality || adaptive.quality.weightAge >= 7 || !weight || !Number.isFinite(weight)) return { kind: 'noTrend', low, high } as const;
  // Compare displayed precision to avoid labelling a value displayed on the boundary as outside.
  const trend = Math.round(weight * 10) / 10;
  const kind = trend < low ? 'below' : trend > high ? 'above' : 'inside';
  return { kind, low, high, trend } as const;
}
