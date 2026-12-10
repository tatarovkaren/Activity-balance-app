import { shiftDate, type ISODate } from './dates';

export const DEMO_REPLY_KEY = 'demo_client_comment_replies';
export const COMMENT_REPLY_MAX = 2000;
export interface ClientCommentReply { id: string; commentId: string; text: string; createdAt: string }

/** Show the actual message time in the viewer's timezone, not the report's date.
 * A date alone or a missing/invalid server timestamp must not become midnight. */
export function formatMessageSentAt(createdAt: unknown, lang: 'ru' | 'en', timeZone?: string): string | null {
  if (typeof createdAt !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(createdAt) ||
      Number(createdAt.slice(11, 13)) > 23) return null;
  const date = new Date(createdAt);
  const calendarDay = new Date(createdAt.slice(0, 10) + 'T00:00:00Z');
  if (!Number.isFinite(date.getTime()) || !Number.isFinite(calendarDay.getTime()) ||
      calendarDay.toISOString().slice(0, 10) !== createdAt.slice(0, 10)) return null;
  return new Intl.DateTimeFormat(lang === 'ru' ? 'ru-RU' : 'en-GB', {
    day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone,
  }).format(date);
}

export function demoCoachComments(today: ISODate, russian: boolean) {
  return [-1, -8].map((offset) => {
    const date = shiftDate(today, offset);
    return {
      id: 'demo-' + date, date, createdAt: date + 'T17:00:00Z',
      curatorName: russian ? 'Демо-куратор' : 'Demo coach',
      text: russian ? 'Спасибо за отчёт! Продолжай отмечать тренировки в дневнике.' : 'Thanks for the report! Keep logging your workouts in the diary.',
    };
  });
}
