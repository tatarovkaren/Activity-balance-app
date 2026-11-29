import { adaptiveTDEE, makeDayModel } from '../core/adaptive';
import { shiftDate, type ISODate } from '../core/dates';
import { scoreDay } from '../core/dayscore';
import { dayPlan } from '../core/targets';
import { DEFAULT_PROFILE, type DayEntry, type DayMap, type Profile } from '../core/types';
import { i18nFor } from '../i18n/core';
import { reportSvg } from './reportsvg';

type SampleWeight = readonly [day: number, weight: number];

export function makePreviewReport(date: ISODate, entry: DayEntry, sampleWeights: SampleWeight[]) {
  const L = i18nFor('ru');
  // Match the daily screen with fictional profile and goals. Missing entries stay empty.
  const profile: Profile = {
    ...DEFAULT_PROFILE,
    name: 'Демо',
    stepGoal: 10000,
    goals: [{ start: shiftDate(date, -14), mode: 'deficit', kcalManual: 1800 }],
  };
  const days: DayMap = { [date]: entry };
  for (const [daysAgo, weight] of sampleWeights) {
    const day = shiftDate(date, -daysAgo);
    if (day !== date) days[day] = { weight };
  }
  const ctx = { profile, days };
  const plan = dayPlan(profile, days, {}, date);
  const score = plan.kind === 'ok' ? scoreDay(entry, date, plan.targets, profile) : null;
  return reportSvg(L, {
    date,
    name: profile.name,
    profile,
    e: entry,
    energy: makeDayModel(ctx)(entry, date),
    adaptive: adaptiveTDEE(date, ctx, {}),
    prevWeight: days[shiftDate(date, -1)]?.weight,
    plan,
    score,
    days,
  });
}

export async function downloadPreviewReport(date: ISODate, entry: DayEntry, sampleWeights: SampleWeight[]) {
  const report = makePreviewReport(date, entry, sampleWeights);
  const url = URL.createObjectURL(new Blob([report.svg], { type: 'image/svg+xml;charset=utf-8' }));
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = report.w * 2;
    canvas.height = report.h * 2;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('PNG canvas unavailable');
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    const link = document.createElement('a');
    link.download = `activity-balance-demo-report-${date}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
  } finally {
    URL.revokeObjectURL(url);
  }
}
