import { describe, expect, it } from 'vitest';
import { chooseGuide, modeOf, nextTopic, type Guide } from './guidance';
import type { DayMap } from './types';

const date = '2026-12-19';
const start = chooseGuide(undefined, 'full', date);
const decide = (days: DayMap, patch: Partial<Guide> = {}, trend = false, energy = false) =>
  nextTopic(days, date, { ...start, ...patch }, trend, energy);
const all = { weight: 80, steps: 0, kcal: 400 };
const history = { '2026-12-18': all, '2026-12-17': all, '2026-12-15': all };

describe('Guidance 1.0', () => {
  it('keeps existing accounts quiet and recognises old first-day tips', () => {
    expect(modeOf()).toBe('off');
    expect(modeOf({ date })).toBe('brief');
    expect(modeOf({ date, dismissed: true })).toBe('off');
  });
  it('does not treat an explicitly logged zero as missing steps', () => {
    expect(decide({})).toBe('weight');
    expect(decide({ [date]: { weight: 80 } })).toBe('food');
    expect(decide({ [date]: { weight: 80, kcal: 400 } })).toBe('steps');
    expect(decide({ [date]: all })).toBe('tomorrow');
  });
  it('does not fill in missed dates or use future entries', () => {
    expect(decide({ '2026-12-20': all })).toBe('weight');
    expect(decide({ '2026-12-01': all })).toBe('return');
    expect(decide({ '2026-12-01': all }, { learned: ['return','weight'] })).toBe('food');
  });
  it('offers a change explanation once, only with two consecutive measurements', () => {
    const data = { ...history, [date]: { weight: 80.6 } };
    expect(decide(data)).toBe('change');
    expect(decide(data, { learned: ['change'] })).toBe('coverage');
    expect(decide({ ...data, [date]: { weight: 80.49 } })).toBe('coverage');
    expect(decide({ ...data, '2026-12-18': { steps: 1500 } })).toBe('coverage');
  });
  it('does not promise estimates based on log counts', () => {
    const patch = { learned: ['coverage'] };
    expect(decide(history, patch)).toBeUndefined();
    expect(decide(history, patch, true, true)).toBe('trend');
    expect(decide(history, { learned: ['coverage','trend'] }, true, true)).toBe('energy');
  });
  it('respects pause, brief and off and preserves lessons across mode changes', () => {
    expect(decide(history, { paused: date }, true, true)).toBeUndefined();
    expect(decide(history, { paused: '2026-12-18' }, true)).toBe('trend');
    expect(decide(history, { mode: 'brief' })).toBeUndefined();
    expect(decide(history, { mode: 'off' }, true, true)).toBeUndefined();
    expect(chooseGuide({ ...start, learned: ['trend'] }, 'brief', date).learned).toEqual(['trend']);
  });
});
