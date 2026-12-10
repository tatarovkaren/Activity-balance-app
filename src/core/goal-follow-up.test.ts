import { describe, expect, it } from 'vitest';
import type { DataQuality } from './adaptive';
import { diaryNeedsRestart, reachedGoal } from './goal-follow-up';

const today = '2026-12-10';
const quality: DataQuality = {
  score: 92, tier: 'high', reasons: [],
  components: { nutrition: 30, weight: 22, distribution: 20, recency: 15, consistency: 5 },
  foodAge: 0, weightAge: 1, weekendFood: 7, weekdayFood: 20,
};
const trend = (trendW: number) => ({ trendW, quality, reliability: 'high' as const });

describe('diary follow-up', () => {
  it('recognizes a trend that crosses the target in the selected direction', () => {
    expect(reachedGoal({ start: today, mode: 'deficit' }, 80, trend(79))).toBe(true);
    expect(reachedGoal({ start: today, mode: 'surplus' }, 80, trend(81))).toBe(true);
    expect(reachedGoal({ start: today, mode: 'surplus' }, 80, trend(79))).toBe(false);
    expect(reachedGoal({ start: today, mode: 'maintain' }, 80, trend(80))).toBe(false);
  });
  it('does not suggest switching based on stale data', () => {
    expect(reachedGoal({ start: today, mode: 'deficit' }, 80,
      { ...trend(79), quality: { ...quality, foodAge: 7 } })).toBe(false);
  });
  it('recognizes an ongoing break or a recent return but not a brand-new diary', () => {
    const previous = { '2026-11-20': { weight: 80 } };
    expect(diaryNeedsRestart(previous, today, null)).toBe(true);
    expect(diaryNeedsRestart({ ...previous, [today]: { weight: 80 }, '2026-12-01': { steps: 100 } }, today, null)).toBe(true);
    expect(diaryNeedsRestart({ [today]: { weight: 80 } }, today, null)).toBe(false);
    expect(diaryNeedsRestart({ ...previous, '2026-11-29': { weight: 80 } }, today, null)).toBe(false);
  });
});
