import { nutritionEvidence } from './energy';
import type { DayEntry } from './types';

/** Recorded fields, not a guarantee of complete intake or adherence. Optional measurements are not required. */
export function diaryCoverage(e?: DayEntry, withFood = true) {
  const n = withFood ? nutritionEvidence(e) : {coverage: 'none' as const, total: undefined, explicitlyIncomplete: false};
  const weight = e?.weight != null && Number.isFinite(e.weight) && e.weight > 0;
  const steps = e?.steps != null && Number.isFinite(e.steps) && e.steps >= 0;
  const count = Number(weight) + Number(steps) + Number(n.total != null && !n.explicitlyIncomplete);
  const kind: 'none' | 'partial' | 'core' = count === (withFood ? 3 : 2) ? 'core' : count > 0 || n.coverage !== 'none' ? 'partial' : 'none';
  return { kind, count, weight, steps, food: n.coverage, calories: n.total != null && !n.explicitlyIncomplete };
}
