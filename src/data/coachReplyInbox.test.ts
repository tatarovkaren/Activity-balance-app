import { describe, expect, it } from 'vitest';
import { seenReplyIds, unreadReplyGroups } from './coachReplyInbox';

const samples = [
  { id: '1', date: '2026-10-01', text: 'Old report, new reply', createdAt: '2026-12-05T12:00:00Z' },
  { id: '2', date: '2026-12-04', text: 'Recent report', createdAt: '2026-12-04T12:00:00Z' },
  { id: '3', date: '2026-10-01', text: 'Second reply', createdAt: '2026-12-03T12:00:00Z' },
];
describe('coach reply inbox', () => {
  it('sorts unread by reply time, groups by report date and accepts old reports', () => {
    expect(unreadReplyGroups(samples, new Set()).map(({ date, count }) => [date, count]))
      .toEqual([['2026-10-01', 2], ['2026-12-04', 1]]);
  });
  it('counts only unread replies, including a new reply on an already opened date', () => {
    expect(unreadReplyGroups(samples, seenReplyIds(['1', '2'])))
      .toEqual([{ date: '2026-10-01', count: 1, latest: samples[2].createdAt }]);
    expect(unreadReplyGroups(samples, seenReplyIds(['1', '2', '3']))).toEqual([]);
  });
  it('ignores invalid dates and duplicate ids', () => {
    expect(unreadReplyGroups([samples[0], samples[0], { ...samples[1], date: 'bad' }], seenReplyIds([42, null])))
      .toEqual([{ date: samples[0].date, count: 1, latest: samples[0].createdAt }]);
  });
});
