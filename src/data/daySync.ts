import type { DayEntry, DayMap } from '../core/types';
import type { SupabaseClient } from '@supabase/supabase-js';
import { keepBotWrites } from '../core/merge';

export type Day = DayEntry | null;
export type Changes = Record<string, Day>;
type Field = keyof DayEntry;

// JSONB may return object keys in a different order. Array order is significant.
function canonical(value: unknown): string {
  return JSON.stringify(value, (_, v) => v && typeof v === 'object' && !Array.isArray(v)
    ? Object.fromEntries(Object.keys(v).sort().map(k => [k, v[k]])) : v);
}
const same = (a: unknown, b: unknown) => canonical(a) === canonical(b);
const groups: Field[][] = [
  ['kcal','protein','fat','carbs','kcalManual','photoMeals','fatsecretImportId'],
  ['workoutType','workoutKind','workoutMin','hrAvg','hrMax','workoutSteps','additionalWorkouts'],
  ['reportSentAt','reportNutrition'],
];

export class DayConflict extends Error {
  constructor(readonly date: string, readonly remote: Day, readonly localChoice: Day,
    readonly cloudChoice: Day, readonly fields: Field[], readonly submitted: Day) {
    super('day_conflict');
  }
}

export function reconcile(date: string, base: Day | undefined, input: Day, remote: Day): Day {
  // A deletion must never silently remove a concurrently edited day.
  if (same(base, remote)) return input;
  if (!input && remote) throw new DayConflict(date, remote, null, remote, [], input);
  const local = keepBotWrites(input, remote);
  if (same(local, remote)) return local;
  if (same(base, local)) return remote;
  // Legacy unacknowledged drafts have no trustworthy baseline.
  if (base === undefined || !local || (!remote && base)) {
    throw new DayConflict(date, remote, local, remote, [], input);
  }
  if (!remote) return local;
  const keys = new Set(Object.keys({ ...base, ...local, ...remote }) as Field[]);
  keys.delete('updatedAt');
  const blocks = [...groups, ...[...keys].filter(k => !groups.some(g => g.includes(k))).map(k => [k])];
  const mine = { ...remote }, theirs = { ...remote };
  const conflicts: Field[] = [];
  for (const block of blocks) {
    if (block.every(k => same(local[k], base?.[k]))) continue;
    const clash = block.some(k => !same(remote[k], base?.[k])) && block.some(k => !same(local[k], remote[k]));
    if (clash) conflicts.push(...block.filter(k => !same(local[k], remote[k])));
    for (const entry of clash ? [mine] : [mine, theirs]) {
      for (const k of block) {
        if (local[k] === undefined) delete entry[k];
        else Object.assign(entry, { [k]: local[k] });
      }
    }
  }
  const stamp = Math.max(local.updatedAt ?? 0, remote.updatedAt ?? 0);
  if (stamp) mine.updatedAt = theirs.updatedAt = stamp;
  if (conflicts.length) throw new DayConflict(date, remote, mine, theirs, conflicts, input);
  return mine;
}

export async function readDays(sb: SupabaseClient, owner: string): Promise<DayMap> {
  const days: DayMap = {};
  let cursor = '', remaining: number | undefined;
  do {
    let query = sb.from('day_entries').select('date,data', { count: 'exact' }).eq('user_id', owner);
    if (cursor) query = query.gt('date', cursor);
    const { data, count, error } = await query.order('date').limit(500);
    if (error) throw error;
    if (!data || count == null || (remaining !== undefined && remaining !== count)
        || count < data.length || (count && !data.length)) throw Error('incomplete_diary');
    for (const row of data) {
      if (!row.data || !/^\d{4}-\d\d-\d\d$/.test(row.date) || row.date <= cursor) throw Error('invalid_diary_page');
      cursor = row.date;
      days[cursor] = row.data;
    }
    remaining = count - data.length;
  } while (remaining);
  return days;
}

export async function writeDays(sb: SupabaseClient, owner: string, changes: Changes, bases: Changes): Promise<Changes> {
  const dates = Object.keys(changes).sort();
  const accepted: Changes = {};
  for (let i = 0; i < dates.length; i += 100) {
    const batch = dates.slice(i, i + 100);
    const { data, error, count } = await sb.from('day_entries').select('date,data', {count:'exact'})
      .eq('user_id', owner).in('date', batch);
    if (error) throw error;
    if (!data || count !== data.length) throw Error('incomplete_diary');
    const current = new Map(data.map(row => [row.date, row.data]));
    const rows = batch.map(date => {
      const prior = current.get(date) ?? null;
      const next = reconcile(date, bases[date], changes[date], prior);
      return { date, prior, next };
    });
    const result = await sb.rpc('sync_diary_days', { p_owner: owner, p_rows: rows });
    if (result.error) throw result.error;
    for (const { date } of rows) {
      if (!Object.prototype.hasOwnProperty.call(result.data ?? {}, date)) throw Error('missing_diary_ack');
      accepted[date] = result.data[date];
    }
  }
  return accepted;
}
