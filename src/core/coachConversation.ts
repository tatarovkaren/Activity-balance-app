import { shiftDate, type ISODate } from './dates';

export const DEMO_REPLY_KEY = 'demo_client_comment_replies';
export const COMMENT_REPLY_MAX = 2000;
export interface ClientCommentReply { id: string; commentId: string; text: string; createdAt: string }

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
