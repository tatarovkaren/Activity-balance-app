import { describe, expect, it } from 'vitest';
import type { AdaptiveResult, DataQuality } from './adaptive';
import { diaryFollowUpKind, diaryNeedsRestart, reachedGoal } from './goal-follow-up';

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

describe('maintenance offer for coached diaries', () => {
  const adaptive = trend(79) as AdaptiveResult;
  const baseline = {
    days: { [today]: { weight: 79 } },
    date: today, adaptive, weight: 80,
    goal: { start: today, mode: 'deficit' as const, by: 'user' as const },
  };

  it('offers maintenance only when the client has no linked curator', () => {
    expect(diaryFollowUpKind({ ...baseline, hasCurator: false })).toBe('maintenance');
    expect(diaryFollowUpKind({ ...baseline, hasCurator: true })).toBeNull();
    expect(diaryFollowUpKind({
      ...baseline, hasCurator: true, goal: { ...baseline.goal, by: 'curator' },
    })).toBeNull();
  });

  it('keeps the return-to-diary prompt for coached and uncoached clients', () => {
    const afterBreak = { ...baseline, days: { '2026-11-20': { weight: 80 } }, adaptive: null };
    expect(diaryFollowUpKind({ ...afterBreak, hasCurator: true })).toBe('restart');
    expect(diaryFollowUpKind({ ...afterBreak, hasCurator: false })).toBe('restart');
  });
});
