export type SwipePoint = { x: number; y: number };
export type SwipeAxis = 'waiting' | 'left' | 'other';

export const REPLY_SWIPE_LIMIT = 56;

export function replySwipeDistance(start: SwipePoint, current: SwipePoint) {
  return Math.max(0, Math.min(REPLY_SWIPE_LIMIT, start.x - current.x));
}

export function canStartReplySwipe(x: number, screenWidth: number) {
  // Leave both edges to Android Back and browser navigation gestures.
  return x >= 24 && x <= screenWidth - 24;
}

export function replySwipeAxis(start: SwipePoint, current: SwipePoint): SwipeAxis {
  const left = start.x - current.x;
  const vertical = Math.abs(current.y - start.y);
  if (Math.max(Math.abs(left), vertical) < 12) return 'waiting';
  return left >= 1.6 * vertical && left > 0 ? 'left' : 'other';
}

export function completesReplySwipe(start: SwipePoint, end: SwipePoint, axis: SwipeAxis) {
  return axis === 'left' && start.x - end.x >= REPLY_SWIPE_LIMIT && replySwipeAxis(start, end) === 'left';
}
