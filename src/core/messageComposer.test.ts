import { describe, expect, it } from 'vitest';
import { COMMENT_REPLY_MAX } from './coachConversation';
import { conversationTimeline, editMessage, MESSAGE_EMOJI } from './messageComposer';

describe('coach and client message composer', () => {
  it('inserts an emoji at the caret without losing any words', () => {
    expect(editMessage('Отчёт готов', MESSAGE_EMOJI[0], { start: 5, end: 6 })).toEqual({
      text: 'Отчёт 👍 готов', selection: { start: 9, end: 9 },
    });
    expect(editMessage('👍', '👏', { start: 1, end: 1 })?.text).toBe('👍 👏');
    expect(editMessage('x'.repeat(COMMENT_REPLY_MAX), '👍')).toBeNull();
  });

  it('orders both sides by real send time and excludes replies to another report', () => {
    const coach = { id: 'coach', text: 'a', createdAt: '2026-12-13T09:10:00+03:00' };
    const later = { id: 'later', text: 'b', createdAt: '2026-12-13T07:00:00Z' };
    const reply = { id: 'reply', commentId: 'coach', createdAt: '2026-12-13T06:30:00Z', text: 'c' };
    expect(conversationTimeline([later, coach], [reply, { ...reply, id: 'foreign', commentId: 'other' }])
      .map(row => row.value.id)).toEqual(['coach', 'reply', 'later']);
  });
});
