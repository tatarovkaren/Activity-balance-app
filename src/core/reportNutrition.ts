import type { DayPlan } from './targets';
import type { DayEntry } from './types';

type SavedNutrition = NonNullable<DayEntry['reportNutrition']>;
type NutritionGoals = NonNullable<SavedNutrition['targets']>;

function readGoals(value: unknown): NutritionGoals | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const { kcal, protein, fat, carbs } = value as Partial<NutritionGoals>;
  if (typeof kcal !== 'number' || !Number.isFinite(kcal) || kcal <= 0) return undefined;
  if (typeof protein !== 'number' || !Number.isFinite(protein) || protein < 0) return undefined;
  if (typeof fat !== 'number' || !Number.isFinite(fat) || fat < 0) return undefined;
  if (typeof carbs !== 'number' || !Number.isFinite(carbs) || carbs < 0) return undefined;
  return { kcal, protein, fat, carbs };
}

/** Save only the final goals, not the inputs used to calculate them. */
export function reportNutritionPatch(sentAt: number, plan: DayPlan, withoutFood = false): Pick<DayEntry, 'reportSentAt' | 'reportNutrition'> {
  return {
    reportSentAt: sentAt,
    reportNutrition: withoutFood ? { sentAt, withoutFood: true, targets: null } : { sentAt, targets: (plan.kind === 'ok' ? readGoals(plan.targets) : undefined) ?? null },
  };
}

export function isWithoutFoodReport(entry: DayEntry): boolean {
  return entry.reportSentAt != null && entry.reportNutrition?.sentAt === entry.reportSentAt && entry.reportNutrition?.withoutFood === true;
}

/** The server sends null when nutrition sharing is disabled. An older sender may have no snapshot. */
export function getReportNutrition(entry: DayEntry, legacyPlan: () => DayPlan): {
  goals?: NutritionGoals;
  source: 'snapshot' | 'snapshotMissing' | 'legacy' | 'hidden';
} {
  const saved = entry.reportNutrition;
  if (saved === null || isWithoutFoodReport(entry)) return { source: 'hidden' };
  if (saved && entry.reportSentAt != null && saved.sentAt === entry.reportSentAt) {
    const goals = readGoals(saved.targets);
    return goals ? { source: 'snapshot', goals } : { source: 'snapshotMissing' };
  }
  const plan = legacyPlan();
  return { source: 'legacy', goals: plan.kind === 'ok' ? readGoals(plan.targets) : undefined };
}
