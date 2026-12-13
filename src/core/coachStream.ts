import type { ISODate } from './dates';
import type { ClientCommentReply } from './coachConversation';

export type StreamPair = { curatorId: string; clientId: string; linkedAt: string; diaryFrom: ISODate };
export type ArchivedStream = Pick<StreamPair, 'curatorId' | 'clientId' | 'linkedAt'> & { endedAt?: string; name?: string };
export type StreamComment = { id: string; date: ISODate; text: string; createdAt: string };
export type StreamMessage = {
  key: string;
  from: 'coach' | 'client';
  text: string;
  at: string;
  report?: ISODate;
  parent?: string;
  legacyComment?: string;
};

export function streamTimeline(comments: readonly StreamComment[], replies: readonly ClientCommentReply[],
  direct: readonly StreamMessage[]): StreamMessage[] {
  const parents = new Map(comments.map(c => [c.id, c]));
  const messages = new Map<string, StreamMessage>(direct.map(m => [m.key, m]));
  for (const c of parents.values()) messages.set('c:' + c.id, {
    key: 'c:' + c.id, from: 'coach', text: c.text, at: c.createdAt, report: c.date, legacyComment: c.id,
  });
  for (const r of replies) {
    const parent = parents.get(r.commentId);
    if (parent) messages.set('r:' + r.id, {
      key: 'r:' + r.id, from: 'client', text: r.text, at: r.createdAt, report: parent.date,
      parent: 'c:' + parent.id,
    });
  }
  return [...messages.values()].sort((a, b) => Date.parse(a.at) - Date.parse(b.at) || a.key.localeCompare(b.key));
}
