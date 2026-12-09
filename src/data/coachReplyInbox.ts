import { isISODate, type ISODate } from '../core/dates';
import type { DayComment } from './cloud';

export type ReplyGroup = { date: ISODate; count: number; latest: string };
export function unreadReplyGroups(replies: readonly DayComment[], seen: ReadonlySet<string>): ReplyGroup[] {
  const byDate = new Map<ISODate, ReplyGroup>();
  const ids = new Set<string>();
  for (const reply of replies) {
    if (!isISODate(reply.date) || seen.has(reply.id) || ids.has(reply.id)) continue;
    ids.add(reply.id);
    const group = byDate.get(reply.date);
    if (!group) byDate.set(reply.date, { date: reply.date, count: 1, latest: reply.createdAt });
    else {
      group.count++;
      if (reply.createdAt > group.latest) group.latest = reply.createdAt;
    }
  }
  return [...byDate.values()].sort((a, b) => b.latest.localeCompare(a.latest) || b.date.localeCompare(a.date));
}

/** Keep the inbox accessible after reading; lead with the newest unread report date. */
export function coachReplyInbox(replies: readonly DayComment[], seen: ReadonlySet<string>) {
  const unread = unreadReplyGroups(replies, seen);
  const all = unreadReplyGroups(replies, new Set());
  return {
    unread,
    dates: [...new Set([...unread, ...all].map(group => group.date))],
  };
}

export function seenReplyIds(value: unknown): Set<string> {
  return new Set(Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : []);
}
