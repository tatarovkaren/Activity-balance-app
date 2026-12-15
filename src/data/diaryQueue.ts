import { compactEntry } from '../core/merge';
import { mergePlanHistory } from '../core/targets';
import { migrateBasicMode } from '../core/uiModeMigration';
import type { DayEntry, DayMap, KeepMap, Profile } from '../core/types';
import type { ISODate } from '../core/dates';
import type { DayComment } from './cloud';
import type { AppData } from './store';
import type { PendingSync } from './diaryCache';
import type { Changes } from './daySync';

export interface CloudDraft {
  bases?: Changes;
  days: Record<ISODate, DayEntry | null>;
  profile?: Profile;
  keep?: KeepMap;
}

export function pendingDraft(data: AppData, pending: PendingSync): CloudDraft {
  return {
    bases: pending.bases,
    days: Object.fromEntries(pending.days.map((date) => [date, data.days[date] ?? null])),
    ...(pending.profile ? { profile: data.profile, keep: data.keep } : {}),
  };
}

export function applyDraft(data: AppData, draft: CloudDraft): AppData {
  const days = { ...data.days };
  for (const [date, entry] of Object.entries(draft.days)) {
    if (entry) days[date] = entry;
    else delete days[date];
  }
  const profile=draft.profile ? {...draft.profile,planHistory:mergePlanHistory(data.profile.planHistory,draft.profile.planHistory)} : data.profile;
  return migrateBasicMode({ ...data, days, profile, keep: draft.keep ?? data.keep });
}

export function sameComments(a: DayComment[] | undefined, b: DayComment[]) {
  return (a?.length ?? 0) === b.length && b.every((item, i) => {
    const old = a?.[i];
    return old && old.id === item.id && old.text === item.text && old.date === item.date
      && old.curatorName === item.curatorName && old.createdAt === item.createdAt;
  });
}

export function pendingChanges(days: DayMap, dates: Iterable<string>): Changes {
  const changes: Changes = {};
  for (const date of dates) {
    const entry = days[date];
    changes[date] = entry && Object.keys(compactEntry(entry)).length ? entry : null;
  }
  return changes;
}

// A subsequent edit must survive a delayed acknowledgement.
export function patchAcknowledged<T extends {days: DayMap}>(cur: T, sent: DayMap, accepted: Changes): T {
  let next: DayMap | undefined;
  for (const [date, entry] of Object.entries(accepted)) {
    if (cur.days[date] !== sent[date] || (cur.days[date] ?? null) === entry) continue;
    next ??= { ...cur.days };
    if (entry) next[date] = entry;
    else delete next[date];
  }
  return next ? { ...cur, days: next } : cur;
}
