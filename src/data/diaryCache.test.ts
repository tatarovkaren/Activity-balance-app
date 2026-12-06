import { describe, expect, it } from 'vitest';
import { diaryCheckpoint, readDiaryCheckpoint } from './diaryCache';

const date = '2026-12-06', other = '2026-12-05';
const data = { days: { [date]: { weight: 75.2 } }, profile: { stepGoal: 11000 } };
const empty: typeof data = { days: {} as typeof data.days, profile: { stepGoal: 10000 } };
const key = 'cloud:test';

describe('diary checkpoint', () => {
  it('atomically restores edited values and their sync flags without leaking metadata into profile', () => {
    const flags = { days: [date], profile: true };
    const checkpoint = JSON.parse(JSON.stringify(diaryCheckpoint(data, key, flags)));
    expect(readDiaryCheckpoint(checkpoint, key, empty, { days: [other], profile: false })).toEqual({ data, pending: flags });
  });
  it('keeps an explicit deletion from an atomic checkpoint', () => {
    const flags = { days: [other], profile: false };
    expect(readDiaryCheckpoint(diaryCheckpoint(data, key, flags), key, empty, { days: [], profile: false }).pending).toEqual(flags);
  });
  it('never replays a legacy orphan flag as a cloud deletion', () => {
    expect(readDiaryCheckpoint(data, key, empty, { days: [date, other], profile: false }).pending.days).toEqual([date]);
  });
  it('does not restore a different account cache or reuse its flags', () => {
    const flags = { days: [date], profile: true };
    expect(readDiaryCheckpoint(diaryCheckpoint(data, key, flags), 'cloud:other', empty, flags)).toEqual({ data: empty, pending: { days: [], profile: false } });
  });
});
