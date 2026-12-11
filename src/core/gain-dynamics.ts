import { navyBodyFat } from './body';
import { ageAt, isISODate, shiftDate, type ISODate } from './dates';
import { classifyWorkout } from './energy';
import { activeGoal } from './targets';
import type { DayEntry, DayMap, Profile } from './types';
import { completedWorkouts } from './workout-sessions';

type Point = { d: ISODate; v: number };
type Direction = 'up' | 'down' | 'unclear';
type Phase = { weight: Point[]; waist: Point[]; paired: { d: ISODate; weight: number; fat: number }[]; strength: number };
const MIN = 2;
const FIRST_WINDOW = 14;

function collect(anchor: ISODate, size: number, profile: Profile, days: DayMap): Phase {
  const phase: Phase = { weight: [], waist: [], paired: [], strength: 0 };
  for (let offset = 1 - size; offset <= 0; offset++) {
    const d = shiftDate(anchor, offset);
    const row: DayEntry | undefined = days[d];
    if (!row || activeGoal(profile.goals, d)?.mode !== 'surplus' || (ageAt(profile.birthDate, d) ?? 0) < 18) continue;
    phase.strength += completedWorkouts(row).filter(w => classifyWorkout(w.workoutType, w.workoutMin, w.workoutKind) === 'strength').length;
    // An incomplete food log alone doesn't invalidate a body measurement.
    if (row.anomaly && row.anomaly !== 'incomplete') continue;
    const wt = row.weight;
    const validWeight = wt != null && Number.isFinite(wt) && wt >= 20 && wt <= 400;
    const validCm = (value?: number) => value != null && Number.isFinite(value) && value > 0 && value <= 300;
    if (validWeight) phase.weight.push({ d, v: wt });
    if (validCm(row.waist)) phase.waist.push({ d, v: row.waist! });
    if (!validWeight || !validCm(row.neck) || !validCm(row.waist) || (profile.sex === 'female' && !validCm(row.hips))) continue;
    const pct = navyBodyFat(profile.sex, row, profile.heightCm);
    if (pct != null) phase.paired.push({ d, weight: wt, fat: wt * pct / 100 });
  }
  return phase;
}

function median(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function change(previous: number[], current: number[], noiseFloor: number) {
  if (previous.length < MIN || current.length < MIN) return null;
  const a = median(previous), b = median(current);
  const noise = median(previous.map(v => Math.abs(v - a))) + median(current.map(v => Math.abs(v - b)));
  const delta = b - a;
  const threshold = Math.max(noiseFloor, noise);
  const direction: Direction = delta > threshold ? 'up' : delta < -threshold ? 'down' : 'unclear';
  return { delta, direction, noise, baseline: a };
}

/** Descriptive only. Never feeds the energy model, advice, or calorie targets. */
export function gainDynamics(anchor: ISODate, profile: Profile, days: DayMap) {
  if (!isISODate(anchor) || profile.supervisedOnboarding || (ageAt(profile.birthDate, anchor) ?? 0) < 18 ||
    activeGoal(profile.goals, anchor)?.mode !== 'surplus') return null;
  // Do not mix an earlier gain phase with the current one after an intervening non-gain goal.
  const stop = profile.goals?.filter(g => g.start <= anchor && g.mode !== 'surplus').map(g => g.start).sort().at(-1);
  const eligible = stop ? Object.fromEntries(Object.entries(days).filter(([d]) => d > stop)) : days;
  const pair = (size: number) => ({
    size, previous: collect(shiftDate(anchor, -size), size, profile, eligible), current: collect(anchor, size, profile, eligible),
  });
  const short = pair(FIRST_WINDOW);
  const extended = profile.measureFreq === 'month' ? 63 : profile.measureFreq === '2weeks' ? 28 : FIRST_WINDOW;
  const enough = (p: typeof short) => p.previous.paired.length >= MIN && p.current.paired.length >= MIN;
  const fallback = !enough(short) && extended !== FIRST_WINDOW ? pair(extended) : null;
  const { size, previous, current } = fallback && enough(fallback) ? fallback : short;
  const weight = change(previous.weight.map(p => p.v), current.weight.map(p => p.v), 0.3);
  const waist = change(previous.waist.map(p => p.v), current.waist.map(p => p.v), 1);
  const fat = change(previous.paired.map(p => p.fat), current.paired.map(p => p.fat), 0.5);
  const pairedWeight = change(previous.paired.map(p => p.weight), current.paired.map(p => p.weight), 0.3);
  // A UI noise filter for this preview, not a calibrated error band or medical cutoff.
  const composition = fat && pairedWeight && fat.noise <= 1 && pairedWeight.noise <= 2 ? {
    fat, leanDelta: pairedWeight.delta - fat.delta, pairedWeight,
  } : null;
  const series = [...previous.paired, ...current.paired];
  const from = shiftDate(anchor, 1 - 2 * size);
  const middle = shiftDate(anchor, -size);
  return {
    from, middle, to: anchor, windowDays: size, weight, waist, composition, noisy: !!fat && !composition,
    pairCounts: [previous.paired.length, current.paired.length] as const,
    strength: [previous.strength, current.strength] as const,
    points: {
      weight: [...previous.weight, ...current.weight].map(p => ({ d: p.d, v: p.v - (weight?.baseline ?? 0) })),
      fat: composition ? series.map(p => ({ d: p.d, v: p.fat - composition.fat.baseline })) : [],
      lean: composition ? series.map(p => ({ d: p.d, v: p.weight - p.fat - (composition.pairedWeight.baseline - composition.fat.baseline) })) : [],
    },
  };
}
