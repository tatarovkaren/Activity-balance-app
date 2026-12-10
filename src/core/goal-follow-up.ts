import type { AdaptiveResult } from './adaptive';
import { dayDiff, shiftDate, type ISODate } from './dates';
import { diaryCoverage } from './diary-coverage';
import type { DayMap } from './types';
import type { GoalSetting } from './targets';

export function reachedGoal(goal: GoalSetting | undefined, weight: number | undefined, result: Pick<AdaptiveResult, 'trendW' | 'quality' | 'reliability'> | null): boolean {
  const trend = result?.trendW;
  const quality = result?.quality;
  if (!goal || goal.mode === 'maintain' || !weight || !trend || !quality || result?.reliability === 'low') return false;
  if (quality.foodAge >= 7 || quality.weightAge >= 7) return false;
  return goal.mode === 'deficit' ? trend <= weight + 0.1 : trend >= weight - 0.1;
}

export function diaryNeedsRestart(days: DayMap, today: ISODate, result: AdaptiveResult | null): boolean {
  if (result?.quality?.tier === 'high') return false;
  const from = shiftDate(today, -27);
  const dates = Object.keys(days).filter(date => {
    if (date > today) return false;
    const coverage = diaryCoverage(days[date]);
    return coverage.weight || coverage.calories;
  }).sort();
  return dates.some((date, index) => {
    const next = dates[index + 1] ?? shiftDate(today, 1);
    const gapStarts = date < from ? from : shiftDate(date, 1);
    return dayDiff(gapStarts, next) >= 14;
  });
}

export function diaryFollowUpKind({ days, date, adaptive, goal, weight, hasCurator }: {
  days: DayMap; date: ISODate; adaptive: AdaptiveResult | null;
  goal: GoalSetting | undefined; weight: number | undefined; hasCurator: boolean;
}): 'restart' | 'maintenance' | null {
  if (diaryNeedsRestart(days, date, adaptive)) return 'restart';
  if (hasCurator) return null;
  return reachedGoal(goal, weight, adaptive) ? 'maintenance' : null;
}
