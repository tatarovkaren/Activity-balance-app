import { shiftDate, type ISODate } from './dates';
import { diaryCoverage } from './diary-coverage';
import type { DayMap, Profile } from './types';

export type GuideMode = 'full' | 'brief' | 'off';
export type Topic = 'weight' | 'food' | 'steps' | 'tomorrow' | 'change' | 'return' | 'trend' | 'coverage' | 'energy';
export type Guide = NonNullable<Profile['firstGuide']>;
export const modes: GuideMode[] = ['full', 'brief', 'off'];

export function modeOf(guide?: Guide): GuideMode {
  return guide?.mode ?? (guide && !guide.dismissed ? 'brief' : 'off');
}

export function chooseGuide(guide: Guide | undefined, mode: GuideMode, today: ISODate): Guide {
  return { ...guide, mode, date: today, dismissed: mode === 'off', paused: undefined };
}

// Counts control teaching frequency only. Never infer forecast or expenditure availability from them.
export function nextTopic(days: DayMap, today: ISODate, guide: Guide, trend: boolean, expenditure: boolean): Topic | undefined {
  const mode = modeOf(guide);
  if (mode === 'off' || guide.dismissed || guide.paused === today) return;
  const unseen = (id: Topic) => !guide.learned?.includes(id);
  const current = diaryCoverage(days[today]);
  const yesterday = shiftDate(today, -1);
  const prior = days[yesterday];
  const food = current.food !== 'none' || !!days[today]?.photoMeals?.length;
  const previous = Object.keys(days).filter(d => d < today && diaryCoverage(days[d]).kind !== 'none');
  const full = mode === 'full';
  const starting = previous.length < 3;
  // A teaching trigger in grams, not a clinical threshold or an input to the model.
  if (current.weight && diaryCoverage(prior).weight && unseen('change') &&
      Math.abs(Math.round(days[today].weight! * 1000) - Math.round(prior.weight! * 1000)) >= 500) return 'change';
  if (full && !current.count && !food && previous.length && !previous.some(d => d >= shiftDate(today, -3)) && unseen('return')) return 'return';
  if (full && starting) {
    if (!current.weight && unseen('weight')) return 'weight';
    if (!food && unseen('food')) return 'food';
    if (!current.steps && unseen('steps')) return 'steps';
    if (current.weight && food && current.steps && unseen('tomorrow')) return 'tomorrow';
  }
  if (trend && unseen('trend')) return 'trend';
  if (full && previous.length >= 3 && unseen('coverage')) return 'coverage';
  if (expenditure && unseen('energy')) return 'energy';
  // A sparse diary may have many dates and no experience with one of the fields.
  if (full && !starting) {
    const history = previous.map(d => diaryCoverage(days[d]));
    if (!current.weight && unseen('weight') && !history.some(c => c.weight)) return 'weight';
    if (!food && unseen('food') && !history.some(c => c.food !== 'none')) return 'food';
    if (!current.steps && unseen('steps') && !history.some(c => c.steps)) return 'steps';
  }
}
