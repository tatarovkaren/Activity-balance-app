import { describe, expect, it } from 'vitest';
import { canStartReplySwipe, completesReplySwipe, replySwipeAxis, replySwipeDistance, REPLY_SWIPE_LIMIT } from './replySwipe';

describe('swipe left to start a reply', () => {
  const start = { x: 175, y: 200 };
  it('accepts only a deliberate left swipe starting away from screen edges', () => {
    expect(canStartReplySwipe(175, 390)).toBe(true);
    expect(canStartReplySwipe(12, 390)).toBe(false);
    expect(canStartReplySwipe(378, 390)).toBe(false);
    const end = { x: 105, y: 207 };
    expect(completesReplySwipe(start, end, replySwipeAxis(start, end))).toBe(true);
  });
  it('tracks the finger but clamps the visible offset to the reply threshold', () => {
    expect(replySwipeDistance(start, { x: 190, y: 200 })).toBe(0);
    expect(replySwipeDistance(start, { x: 145, y: 200 })).toBe(30);
    expect(replySwipeDistance(start, { x: 50, y: 200 })).toBe(REPLY_SWIPE_LIMIT);
  });
  it('ignores taps, short drags, right swipes and vertical or diagonal scrolling', () => {
    for (const end of [{ x: 174, y: 198 }, { x: 146, y: 197 }, { x: 250, y: 201 },
      { x: 165, y: 130 }, { x: 99, y: 147 }]) {
      expect(completesReplySwipe(start, end, replySwipeAxis(start, end))).toBe(false);
    }
  });
  it('stays cancelled if scrolling started vertically, even if it later moves left', () => {
    const axis = replySwipeAxis(start, { x: 172, y: 182 });
    expect(completesReplySwipe(start, { x: 78, y: 199 }, axis)).toBe(false);
  });
});
