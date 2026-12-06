/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { MessageChannel } from 'node:worker_threads';
import { runInNewContext } from 'node:vm';
import { describe, expect, it, vi } from 'vitest';
import { coachPushMessage, normPrefs } from '../../supabase/functions/notify/logic.ts';
import { isBrowserPushEndpoint } from '../../supabase/functions/notify/webpush.ts';
import { coachNoticeTarget, isCoachNoticeId } from './coachNotice';

const notice = '11111111-1111-4111-8111-111111111111';
const client = '22222222-2222-4222-8222-222222222222';
const date = '2026-11-30';

describe('coach notifications', () => {
  it('sends only generic notification copy, an opaque identifier and a per-event tag', () => {
    const report = coachPushMessage('report', 'ru', notice);
    const comment = coachPushMessage('comment', 'en', client);
    expect(Object.keys(report).sort()).toEqual(['body', 'noticeId', 'tag', 'title']);
    expect(report).toMatchObject({ noticeId: notice, title: 'Новый отчёт клиента' });
    expect(comment.title).toBe('New coach comment');
    expect(report.tag).not.toBe(comment.tag);
    expect(normPrefs({ report: { on: false } }).report.on).toBe(false);
  });

  it('accepts only structured targets resolved by the server', () => {
    expect(coachNoticeTarget({ kind: 'report', diary_date: date, client_id: client })).toEqual({ kind: 'report', date, clientId: client });
    expect(coachNoticeTarget({ kind: 'comment', diary_date: date, client_id: null })).toEqual({ kind: 'comment', date });
    expect(coachNoticeTarget({ kind: 'comment', diary_date: date, client_id: client })).toBeNull();
    expect(coachNoticeTarget({ kind: 'report', diary_date: date, client_id: undefined })).toBeNull();
    expect(isCoachNoticeId('/external')).toBe(false);
  });

  it('restricts server requests to HTTPS push providers and their normal ports', () => {
    expect(isBrowserPushEndpoint('https://fcm.googleapis.com/fcm/send/id')).toBe(true);
    expect(isBrowserPushEndpoint('https://updates.push.services.mozilla.com/wpush/v2/id')).toBe(true);
    expect(isBrowserPushEndpoint('https://web.push.apple.com/q/id')).toBe(true);
    expect(isBrowserPushEndpoint('https://example.invalid/push')).toBe(false);
    expect(isBrowserPushEndpoint('https://fcm.googleapis.com:8443/push')).toBe(false);
    expect(isBrowserPushEndpoint('https://fcm.googleapis.com.example.invalid/push')).toBe(false);
  });
});

function worker(windows: unknown[] = []) {
  const handlers = new Map<string, (event: any) => void>();
  const scope = 'https://preview.example.invalid/';
  const openWindow = vi.fn();
  const showNotification = vi.fn();
  runInNewContext(readFileSync('public/sw.js', 'utf8'), {
    self: {
      addEventListener: (name: string, handler: (event: any) => void) => handlers.set(name, handler),
      registration: { scope, showNotification },
      clients: { matchAll: async () => windows, openWindow },
    },
    MessageChannel, URL, setTimeout, clearTimeout,
  });
  async function click(data: unknown) {
    let pending: Promise<unknown> | undefined;
    handlers.get('notificationclick')!({ notification: { close() {}, data }, waitUntil: (p: Promise<unknown>) => { pending = p; } });
    await pending;
  }
  return { handlers, scope, openWindow, showNotification, click };
}

describe('service worker push routing', () => {
  it('on a closed page opens a URL on its own origin with only the opaque identifier', async () => {
    const { click, openWindow, scope } = worker();
    await click({ noticeId: notice, url: 'https://other.example.invalid/bad' });
    expect(openWindow).toHaveBeenCalledWith(scope + '?ab_notice=' + notice);
  });
  it('focuses a live page and passes the target without reloading', async () => {
    const focus = vi.fn(), navigate = vi.fn();
    const w = worker([{
      url: 'https://preview.example.invalid/',
      focus, navigate,
      postMessage: (msg: unknown, ports: MessageChannel['port2'][]) => {
        expect(msg).toEqual({ type: 'ab-coach-notice', id: notice });
        ports[0].postMessage(true);
        ports[0].close();
      },
    }]);
    await w.click({ noticeId: notice });
    expect(focus).toHaveBeenCalledOnce();
    expect(navigate).not.toHaveBeenCalled();
  });
  it('keeps a verified destination when an old open tab cannot handle the event', async () => {
    const focus = vi.fn(), navigate = vi.fn(async () => ({ focus }));
    const w = worker([{
      url: 'https://preview.example.invalid/',
      focus, navigate, postMessage: () => { throw new Error('Unavailable'); },
    }]);
    await w.click({ noticeId: notice });
    expect(navigate).toHaveBeenCalledWith(w.scope + '?ab_notice=' + notice);
    expect(focus).toHaveBeenCalledOnce();
  });
  it('does not open destinations outside this app', async () => {
    const { click, openWindow, scope } = worker();
    await click({ noticeId: 'bad', url: 'https://other.example.invalid/bad' });
    expect(openWindow).toHaveBeenCalledWith(scope);
  });
});
