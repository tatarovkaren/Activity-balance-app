export type SwipePoint = { x: number; y: number };
export type SwipeAxis = 'waiting' | 'left' | 'other';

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
  return axis === 'left' && start.x - end.x >= 56 && replySwipeAxis(start, end) === 'left';
}
