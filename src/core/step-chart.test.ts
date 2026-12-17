import { describe, expect, it } from 'vitest';
import { dateRange } from './dates';
import { medianRecordedSteps, recordedStepPoints } from './step-chart';

describe('daily steps chart', () => {
  const range = dateRange('2026-12-10', '2026-12-14');
  it('keeps logged zero and skips blank days, food-only days, and invalid values', () => {
    expect(recordedStepPoints(range, {
      '2026-12-10': { steps: 0 },
      '2026-12-12': { kcal: 2100 },
      '2026-12-13': { steps: -15 },
      '2026-12-14': { steps: 7854 },
    })).toEqual([{ d: '2026-12-10', v: 0 }, { d: '2026-12-14', v: 7854 }]);
  });
  it('uses only the selected date range and does not exclude unusual days', () => {
    expect(recordedStepPoints(range, {
      '2026-12-09': { steps: 1500 },
      '2026-12-12': { steps: 4000, anomaly: 'incomplete' },
      '2026-12-14': { steps: Number.NaN },
      '2026-12-15': { steps: 1250 },
    })).toEqual([{ d: '2026-12-12', v: 4000 }]);
  });
  it('returns no chart points when no steps were logged', () => {
    expect(recordedStepPoints(range, {})).toEqual([]);
  });
});

describe('median recorded steps', () => {
  it('uses the two middle values for an even count, without rounding', () => {
    expect(medianRecordedSteps([{v: 14600}, {v: 9999}, {v: 3000}, {v: 0}])).toBe(6499.5);
  });
  it('keeps a real zero and does not manufacture values for missing dates', () => {
    const points = recordedStepPoints(dateRange('2026-12-10', '2026-12-15'), {
      '2026-12-10': {steps: 0}, '2026-12-12': {steps: 1}, '2026-12-15': {steps: 99999},
    });
    expect(medianRecordedSteps(points)).toBe(1);
    expect(medianRecordedSteps([{v: 0}])).toBe(0);
    expect(medianRecordedSteps([])).toBeNull();
  });
});
