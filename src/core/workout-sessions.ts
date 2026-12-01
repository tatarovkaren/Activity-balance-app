import type { DayEntry, WorkoutSession } from './types';

const FIRST = 'first';

export function workoutSessions(entry?: DayEntry): WorkoutSession[] {
  if (!entry) return [];
  const { workoutType, workoutKind, workoutMin, hrAvg, hrMax, workoutSteps } = entry;
  const first = { id: FIRST, workoutType, workoutKind, workoutMin, hrAvg, hrMax, workoutSteps };
  const extra = Array.isArray(entry.additionalWorkouts) ? entry.additionalWorkouts : [];
  return [first, ...extra];
}

export function completedWorkouts(entry?: DayEntry) {
  return workoutSessions(entry).filter((w) => w.workoutMin != null && w.workoutMin > 0);
}

export function workoutSessionPatch(sessions: WorkoutSession[], previous?: DayEntry): Partial<DayEntry> {
  const { workoutType, workoutKind, workoutMin, hrAvg, hrMax, workoutSteps } = sessions[0] ?? {};
  return {
    workoutType, workoutKind, workoutMin, hrAvg, hrMax, workoutSteps,
    additionalWorkouts: sessions.length > 1 || previous?.additionalWorkouts ? sessions.slice(1) : undefined,
  };
}
