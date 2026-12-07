export type ReportDelivery = 'local' | 'waiting' | 'sending' | 'server' | 'failed' | 'unconfirmed';

// Server confirmation is about this date's write, not connectivity or curator read status.
export function reportDelivery(input: {
  cloud: boolean; pending: boolean; offline: boolean;
  locallySaved: boolean; localSaveFailed: boolean; serverKnown: boolean;
}): ReportDelivery {
  if (input.cloud && !input.pending && input.serverKnown) return 'server';
  if (!input.locallySaved && input.localSaveFailed) return 'failed';
  if (!input.cloud) return input.locallySaved ? 'local' : 'sending';
  if (!input.pending) return 'unconfirmed';
  if (input.offline) return 'waiting';
  return 'sending';
}
