import { COMMENT_REPLY_MAX, type ClientCommentReply } from './coachConversation';

export const MESSAGE_EMOJI = ['👍', '💪', '👏', '🙌', '🤔', '📌', '😭', '😁', '🫪'] as const;

type Selection = { start: number; end: number };

/** Compose at the native UTF-16 caret without altering the existing draft if it would overflow. */
export function editMessage(text: string, piece: string, selection?: Selection) {
  const clamp = (n: number) => {
    const at = Math.max(0, Math.min(text.length, n));
    return /[\uD800-\uDBFF]/.test(text.charAt(at - 1)) && /[\uDC00-\uDFFF]/.test(text.charAt(at)) ? at + 1 : at;
  };
  const start = clamp(selection?.start ?? text.length);
  const end = Math.max(start, clamp(selection?.end ?? start));
  const before = text.slice(0, start);
  const after = text.slice(end);
  const insert = (before && !/\s$/.test(before) ? ' ' : '') + piece + (after && !/^\s/.test(after) ? ' ' : '');
  const next = before + insert + after;
  if (Array.from(next).length > COMMENT_REPLY_MAX) return null;
  const at = start + insert.length;
  return { text: next, selection: { start: at, end: at } };
}

type CoachEntry = { id: string; createdAt: string; text: string; curatorName?: string };
type MessageItem = { kind: 'coach'; value: CoachEntry } | { kind: 'client'; value: ClientCommentReply };

export function conversationTimeline(comments: readonly CoachEntry[], replies: readonly ClientCommentReply[]): MessageItem[] {
  const ids = new Set(comments.map(item => item.id));
  const items: MessageItem[] = [
    ...comments.map(value => ({ kind: 'coach' as const, value })),
    ...replies.filter(reply => ids.has(reply.commentId)).map(value => ({ kind: 'client' as const, value })),
  ];
  return items.sort((a, b) => {
    const time = Date.parse(a.value.createdAt) - Date.parse(b.value.createdAt);
    if (Number.isFinite(time) && time) return time;
    return (a.kind === b.kind ? 0 : a.kind === 'coach' ? -1 : 1) || a.value.id.localeCompare(b.value.id);
  });
}
