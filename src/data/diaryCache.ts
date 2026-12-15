import type { Changes } from './daySync';
import type { DayMap } from '../core/types';
import type { ISODate } from '../core/dates';

export interface PendingSync {
  days: ISODate[];
  bases?: Changes;
  profile: boolean;
}

const NONE: PendingSync = { days: [], profile: false };

type CacheMeta = { scope: string; pending: PendingSync };
export type DiaryCache<T> = T & { diaryCheckpoint?: CacheMeta };

/** Keep values and their sync intentions in the same storage write. */
export function diaryCheckpoint<T>(data: T, scope: string, pending: PendingSync): DiaryCache<T> {
  return { ...data, diaryCheckpoint: { scope, pending } };
}

export function readDiaryCheckpoint<T extends { days?: DayMap; profile?: object }>(
  cached: DiaryCache<T>, scope: string, fallback: T, legacy: PendingSync,
): { data: T; pending: PendingSync } {
  const { diaryCheckpoint: meta, ...data } = cached;
  if (meta) return meta.scope === scope ? { data: data as T, pending: meta.pending } : { data: fallback, pending: NONE };
  // In older builds flags and data were stored separately. An absent row is
  // ambiguous, so must never turn into a cloud DELETE after an upgrade/reload.
  const days = legacy.days.filter(date => data.days?.[date] != null);
  return { data: data as T, pending: { days, profile: legacy.profile && !!data.profile } };
}
