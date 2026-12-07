import { describe, expect, it } from 'vitest';
import { reportDelivery } from './reportDelivery';

describe('report delivery status', () => {
  const cloud = { cloud: true, pending: true, offline: false, locallySaved: true, localSaveFailed: false, serverKnown: false };
  it('does not equate a connected device or a cached report with delivery', () => {
    expect(reportDelivery(cloud)).toBe('sending');
    expect(reportDelivery({ ...cloud, offline: true })).toBe('waiting');
    expect(reportDelivery({ ...cloud, pending: false })).toBe('unconfirmed');
  });
  it('shows success only after this write is no longer queued and the server status is confirmed', () => {
    expect(reportDelivery({ ...cloud, serverKnown: true })).toBe('sending');
    expect(reportDelivery({ ...cloud, serverKnown: true, pending: false })).toBe('server');
  });
  it('distinguishes local persistence from failed writes', () => {
    expect(reportDelivery({ ...cloud, cloud: false })).toBe('local');
    expect(reportDelivery({ ...cloud, locallySaved: false, localSaveFailed: true })).toBe('failed');
  });
});
