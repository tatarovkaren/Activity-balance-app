import { ageAt } from './dates';
import { getReportNutrition } from './reportNutrition';
import type { DayPlan } from './targets';
import type { DayEntry, Profile } from './types';

type SnapshotGoals = NonNullable<ReturnType<typeof getReportNutrition>['goals']>;

export type CuratorPlanView =
  | { kind: 'sharedPlan'; plan: DayPlan }
  | { kind: 'report'; goals: SnapshotGoals }
  | { kind: 'hidden' }
  | { kind: 'noReportTarget' }
  | { kind: 'missingSharedInputs'; missing: 'weight' | 'profile'; anchor: string; manualKcal?: number };

/** A coach sees only consent-scoped data. Do not substitute a later weigh-in or invent the client's plan. */
export function curatorPlanView(profile: Profile, entry: DayEntry | undefined, plan: DayPlan): CuratorPlanView {
  if (entry) {
    const captured = getReportNutrition(entry, () => plan);
    if (captured.source === 'hidden') return { kind: 'hidden' };
    if (captured.source === 'snapshot' && captured.goals) return { kind: 'report', goals: captured.goals };
    if (captured.source === 'snapshotMissing') return { kind: 'noReportTarget' };
  }
  if (plan.kind !== 'noData') return { kind: 'sharedPlan', plan };
  const manual = plan.setting.kcalManual;
  return {
    kind: 'missingSharedInputs', anchor: plan.anchor,
    missing: ageAt(profile.birthDate, plan.anchor) == null || !(profile.heightCm > 0) ? 'profile' : 'weight',
    manualKcal: manual != null && Number.isFinite(manual) && manual > 0 ? manual : undefined,
  };
}
