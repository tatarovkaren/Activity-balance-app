import { describe, expect, it } from 'vitest';
import { scoreDay } from '../core/dayscore';
import type { DayPlan, Targets } from '../core/targets';
import type { DayEntry, Profile } from '../core/types';
import { i18nFor } from '../i18n/core';
import { DARK, colorblind } from './palette';
import { socialReportSvg } from './socialReportSvg';
import { reportSummary, reportSvg, wrapText } from './reportsvg';

// День со скрина Test Userа (22.11.2026): дефицит, перебор калорий, недобор белка, шагов чуть меньше цели.
const profile = { name: 'Test User', sex: 'male', heightCm: 178, stepGoal: 14000 } as Profile;
const e: DayEntry = { weight: 70.75, steps: 13089, kcal: 2183, protein: 115, fat: 103, carbs: 212, neck: 37, waist: 85.3, chest: 101.5, biceps: 36.1, hips: 92, wellbeing: 7 } as DayEntry;
const tg = { mode: 'deficit', pct: 0.71, kgPerWeek: -0.5, kcal: 1700, protein: 132, fat: 57, carbs: 165 } as Targets;
const plan = { kind: 'ok', anchor: '2026-11-20', targets: tg, adaptive: null } as unknown as DayPlan;
const now = new Date(2026, 10, 23, 12);
const score = scoreDay(e, '2026-11-22', tg, profile, now);
const base = {
  date: '2026-11-22',
  name: 'Test User',
  profile,
  e,
  energy: { intake: 2183, total: 2117 } as never,
  adaptive: { E: 2302, reliability: 'low' } as never,
  prevWeight: 70.75,
  plan,
  score,
};

describe('отчёт дня картинкой', () => {
  it('фраза-итог называет причины промаха', () => {
    const s = reportSummary(i18nFor('ru'), score, { fat: 103, carbs: 212, fatT: 57, carbsT: 165 })!;
    expect(s.head).toBe('Мимо цели: 3.');
    expect(s.text).toBe('Перебор калорий +483 за счёт жиров (+46 г) и углеводов (+47 г), не хватило белка 17 г и шагов 911.');
    const en = reportSummary(i18nFor('en'), score, { fat: 103, carbs: 212, fatT: 57, carbsT: 165 })!;
    expect(en.text).toBe('Calories over by 483 from fat (+46 g) and carbs (+47 g), short on protein by 17 g and steps by 911.');
  });

  it('день в цели и день, который идёт', () => {
    const ok = scoreDay({ ...e, kcal: 1700, protein: 140, steps: 15000 }, '2026-11-22', tg, profile, now);
    expect(reportSummary(i18nFor('ru'), ok, {})!.text).toBe('День в цели: калории, белок и шаги.');
    const open = scoreDay({ ...e, kcal: 900 }, '2026-11-23', tg, profile, now);
    expect(reportSummary(i18nFor('ru'), open, {})!.icon).toBe('◷');
  });

  it('рисует шапку, итог, шкалы и плитки; без «▼ 0,00» при неизменном весе', () => {
    const { svg, h } = reportSvg(i18nFor('ru'), base);
    expect(svg).toContain('Activity Balance');
    expect(svg).toContain('Подробный отчёт за день');
    expect(svg).toContain('M-301 0 A301');
    expect(svg).toContain('! мимо: 3');
    expect(svg).toContain('▲ перебор +483');
    expect(svg).toContain('= 0,00 к вчера');
    expect(svg).not.toContain('▼ 0,00');
    expect(svg).toContain('грудь 101,5 · бицепс 36,1 · бёдра 92');
    expect(h).toBeGreaterThan(500);
  });

  it('для дальтоников — тёмная основа, синий/оранжевый', () => {
    const { svg } = reportSvg(i18nFor('ru'), { ...base, colorblind: true });
    expect(svg).not.toContain('url(#brand)"/>');
    expect(svg).toContain(colorblind(DARK).red);
  });

  it('без цели — плитки без шкал и итога', () => {
    const { svg } = reportSvg(i18nFor('ru'), { ...base, plan: undefined, score: null });
    expect(svg).not.toContain('мимо');
    expect(svg).toContain('Калории');
  });

  it('uses app dark palette, preserves values and isolates overage', () => {
    const { svg } = reportSvg(i18nFor('ru'), base);
    expect(svg).toContain(`fill="${DARK.bg}"`);
    expect(svg).toContain(`fill="${DARK.card}"`);
    expect(svg).toContain(`fill="${DARK.teal}"`);
    expect(svg).toContain(`fill="${DARK.red}"`);
    expect(svg).toContain('fill="url(#hatch)"');
    // RU formatter uses U+00A0 non-breaking space as thousands separator in exported SVG.
    expect(svg).toContain('2\u00a0183');
    expect(svg).toContain('Перебор калорий +483');
    const accessible = reportSvg(i18nFor('ru'), { ...base, colorblind: true }).svg;
    expect(accessible).toContain(`fill="${DARK.bg}"`);
    expect(accessible).toContain(colorblind(DARK).red);
  });

  it('перенос по словам', () => {
    expect(wrapText('раз два три четыре', 9)).toEqual(['раз два', 'три', 'четыре']);
  });
});

it('показывает обе тренировки с длительностью и пульсом в отчёте', () => {
  const { svg } = reportSvg(i18nFor('ru'), {
    ...base,
    e: { ...e, workoutType: 'Бег', workoutMin: 30, hrAvg: 129,
      additionalWorkouts: [{ id: 'lifting', workoutType: 'Приседания', workoutMin: 40, hrMax: 141 }] },
  });
  expect(svg).toContain('Бег · 30 мин · Пульс ср. 129');
  expect(svg).toContain('Приседания · 40 мин · Пульс макс. 141');
  expect(svg).toContain('>70</tspan>');
});

describe('social PNG layout', () => {
  it('is square with a dark app palette and does not export private notes or measurements', () => {
    const input = { ...base, name: 'SECRET-NAME', e: { ...e, comment: 'SECRET-COMMENT', neck: 37, workoutKind: 'cardio' as const, workoutType: 'Эллипс', hrAvg: 129, workoutMin: 40 } };
    const { svg, w, h } = socialReportSvg(i18nFor('ru'), input);
    expect([w, h]).toEqual([540, 540]);
    expect(svg).toContain(`fill="${DARK.bg}"`);
    expect(svg).toContain('M-301 0 A301');
    expect(svg).toContain('Итоги дня');
    expect(svg).toContain('2 183 ккал');
    expect(svg).toContain('цель 1 700 ккал');
    expect(svg).toContain('40 мин');
    expect(svg).toContain('7/10');
    expect(svg).not.toMatch(/SECRET-|Пульс|Замеры|мимо/i);
    const full = reportSvg(i18nFor('ru'), input).svg;
    expect(full).toContain('SECRET-NAME');
    expect(full).toContain('SECRET-COMMENT');
  });

  it('localizes EN and distinguishes zeros and missing data', () => {
    const { svg } = socialReportSvg(i18nFor('en'), { ...base, energy: null, e: { steps: 0, protein: 0 } });
    expect(svg).toContain('Daily snapshot');
    expect(svg).toContain('goal 14,000');
    expect(svg).toContain('>0</text>');
    expect(svg).toContain('>—</text>');
  });
});
