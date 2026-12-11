import type { ISODate } from './dates';
import type { KeepCategory, KeepMap } from './types';

const key = (date: ISODate, category: KeepCategory) => date + ':' + category;

/** Legacy day-wide flags affected automatic detections only. */
export function includesCategory(map: KeepMap, date: ISODate, category: KeepCategory, auto: boolean): boolean {
  const decision = map[key(date, category)];
  return decision === 'explicit' || (auto && (decision === 'auto' || map[date] === true));
}

export function changeIncludedCategory(map: KeepMap, date: ISODate, category: KeepCategory, enabled: boolean): KeepMap {
  const next = {...map};
  if (next[date] === true) {
    // Older clients ignore namespaced keys, rather than accidentally including both.
    for (const each of ['weight', 'food'] as const) next[key(date, each)] ??= 'auto';
    delete next[date];
  }
  if (enabled) next[key(date, category)] = 'explicit';
  else delete next[key(date, category)];
  return next;
}
