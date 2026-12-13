import { describe, expect, it } from 'vitest';
import { streamTimeline } from './coachStream';

describe('one coach stream', () => {
  it('orders by send time without inventing a report link for ordinary messages', () => {
    const date = '2026-11-23';
    const at = (minute: string) => '2026-12-13T19:' + minute + ':00Z';
    const items = streamTimeline([{ id: '8', text: 'Review', date, createdAt: at('04') }], [
      { id: '8', commentId: '8', text: 'Thanks', createdAt: at('06') },
      { id: '99', commentId: '99', text: 'Outside this relationship', createdAt: at('05') },
    ], [
      { key: 'm:8', text: 'Hi', from: 'client', at: at('00') },
      { key: 'm:8', text: 'Hi', from: 'client', at: at('00') },
      { key: 'm:9', text: 'See you', from: 'coach', at: at('08') },
    ]);
    expect(items.map(m => [m.key, m.report])).toEqual([
      ['m:8', undefined], ['c:8', date], ['r:8', date], ['m:9', undefined],
    ]);
    expect(items[2].parent).toBe('c:8');
  });
});
