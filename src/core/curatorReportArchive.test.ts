import { describe, expect, it } from 'vitest';
import { curatorReportMonths } from './curatorReportArchive';

describe('reviewed curator reports', () => {
  it('groups by diary month rather than send order, including across years', () => {
    const a = { date: '2025-12-31', sentAt: 9 };
    const b = { date: '2026-01-03', sentAt: 1 };
    const c = { date: '2026-01-03', sentAt: 5 };
    const d = { date: '2026-01-02', sentAt: 2 };
    const list = [a, b, c, d];
    expect(curatorReportMonths(list)).toEqual([
      { month: '2026-01', items: [c, b, d] },
      { month: '2025-12', items: [a] },
    ]);
    expect(list).toEqual([a, b, c, d]);
  });
  it('does not create empty periods', () => {
    expect(curatorReportMonths([])).toEqual([]);
  });
});
