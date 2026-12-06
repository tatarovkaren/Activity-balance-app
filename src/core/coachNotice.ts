import { isISODate, type ISODate } from './dates';

export const COACH_NOTICE_PARAM = 'ab_notice';
export const COACH_NOTICE_MESSAGE = 'ab-coach-notice';
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export function isCoachNoticeId(value: unknown): value is string {
  return typeof value === 'string' && UUID.test(value);
}

export type CoachNoticeTarget =
  | { kind: 'comment'; date: ISODate }
  | { kind: 'report'; date: ISODate; clientId: string };

export function coachNoticeTarget(row: unknown): CoachNoticeTarget | null {
  if (!row || typeof row !== 'object') return null;
  const { kind, diary_date, client_id } = row as Record<string, unknown>;
  if (typeof diary_date !== 'string' || !isISODate(diary_date)) return null;
  if (kind === 'comment' && client_id == null) return { kind, date: diary_date };
  if (kind === 'report' && isCoachNoticeId(client_id)) return { kind, date: diary_date, clientId: client_id };
  return null;
}
