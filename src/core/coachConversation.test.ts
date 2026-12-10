import { describe, expect, it } from 'vitest';
import { formatMessageSentAt } from './coachConversation';

describe('message send timestamps', () => {
  it('shows the actual local date across midnight and uses a 24-hour clock', () => {
    expect(formatMessageSentAt('2026-12-10T22:03:22.174591+00:00', 'ru', 'Europe/Moscow'))
      .toMatch(/^11\.12\.2026.*01:03$/);
    expect(formatMessageSentAt('2026-12-11T02:07:05+03:00', 'en', 'UTC'))
      .toMatch(/^10\/12\/2026.*23:07$/);
  });

  it.each([undefined, '', '2026-12-10', '2026-12-10T13:15:00', '2026-02-30T13:15:00Z', 'not-a-time'])(
    'does not fabricate a message time for %s', value => {
      expect(formatMessageSentAt(value, 'ru', 'UTC')).toBeNull();
    },
  );
});
