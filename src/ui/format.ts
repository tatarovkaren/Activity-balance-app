// Тексты «расхода по факту» и прогноза цели на языке интерфейса. Ядро (core/adaptive) отдаёт
// коды и числа, здесь они превращаются в строки через словарь (src/i18n).

import { PARAMS, type AdaptiveResult, type AutoDetail, type ExclReason, type GoalForecast, type DataQuality, type QualityReason } from '../core/adaptive';
import type { WorkoutSession } from '../core/types';
import type { I18n } from '../i18n/core';

export function reasonText(L: I18n, r: ExclReason): string {
  return L.tx.common.reason[r];
}

export function detailText(L: I18n, d: AutoDetail | undefined): string {
  if (!d) return '';
  return d.kind === 'weightJump' ? L.tx.fact.detailWeight(L.f.signed(d.dv, 1)) : L.tx.fact.detailKcal(L.f.int(d.kcal), L.f.int(d.usual));
}

export function factLine(L: I18n, r: AdaptiveResult): string {
  return r.slope != null ? L.tx.fact.factLine(r.nWts, L.f.signed(r.slope * 7)) : L.tx.fact.factLineEmpty;
}

export function calibLine(L: I18n, r: AdaptiveResult): { main: string; sub: string } {
  const { tx, f } = L;
  if (r.alpha > 0 && r.E != null) {
    const diff = r.formula ? (r.formula / r.E - 1) * 100 : 0;
    const pct = Math.round(Math.abs(diff));
    const cmp = Math.abs(diff) < 5 ? tx.fact.cmpSame : diff > 0 ? tx.fact.cmpOver(pct) : tx.fact.cmpUnder(pct);
    return { main: `${f.int(r.E)} ${tx.common.kcalPerDay}`, sub: tx.fact.byFact(r.formula ? f.int(r.formula) : '—', cmp) };
  }
  if (r.formula)
    return {
      main: `${f.int(r.formula)} ${tx.common.kcalPerDay}`,
      sub: tx.fact.byFormula(r.nW28, PARAMS.MIN_W, r.nK28, PARAMS.MIN_K),
    };
  return { main: '—', sub: tx.fact.needData };
}

const qualityCopy = {
  ru: { tiers: { high: 'Высокая', good: 'Хорошая', medium: 'Средняя', low: 'Низкая', insufficient: 'Недостаточная' },
    reasons: { unevenFood: 'Неравномерное ведение питания', shortHistory: 'Короткая история', missingWeekends: 'Мало записей в выходные', missingWeekdays: 'Мало записей в будни', stale: 'Данные устарели', sparseWeight: 'Мало взвешиваний', sparseFood: 'Мало дней с питанием', inconsistent: 'Есть несогласованные записи', noTrend: 'Недостаточно данных для тренда' } },
  en: { tiers: { high: 'High', good: 'Good', medium: 'Medium', low: 'Low', insufficient: 'Insufficient' },
    reasons: { unevenFood: 'Uneven food logging', shortHistory: 'Short history', missingWeekends: 'Few weekend logs', missingWeekdays: 'Few weekday logs', stale: 'Stale records', sparseWeight: 'Few weigh-ins', sparseFood: 'Few food logs', inconsistent: 'Inconsistent entries', noTrend: 'Insufficient trend data' } },
} as const;
export function qualityLabel(L: I18n, q?: DataQuality): string {
  if (!q) return L.lang === 'ru' ? 'Нет оценки' : 'Not assessed';
  return qualityCopy[L.lang].tiers[q.tier] + ' · ' + q.score + '/100';
}
export function qualityReason(L: I18n, reason: QualityReason): string { return qualityCopy[L.lang].reasons[reason]; }
export function reliabilityDetails(L: I18n, r: AdaptiveResult): string {
  const reasons = (Object.keys(r.reasons) as ExclReason[]).map((k) => reasonText(L, k) + ' ' + r.reasons[k]).join(', ');
  const base = L.tx.fact.relDetails(r.normal28, r.excl28, reasons, r.gap);
  const q = r.quality;
  if (!q) return base;
  const detail = L.lang === 'ru' ? `Питание: будни ${q.weekdayFood}/20, выходные ${q.weekendFood}/8. Оценка качества записей, не вероятность точности.`
    : `Food: weekdays ${q.weekdayFood}/20, weekends ${q.weekendFood}/8. Evidence score, not probability of accuracy.`;
  return [detail, ...q.reasons.map(x => qualityReason(L, x)), base].join(' · ');
}

export function goalText(L: I18n, g: GoalForecast): string {
  const { tx, f } = L;
  const gs = (v: number) => f.num(v, 1);
  switch (g.kind) {
    case 'noGoal':
      return tx.goal.noGoal;
    case 'noWeight':
      return tx.goal.noWeight(gs(g.goal));
    case 'reached':
      return tx.goal.reached(gs(g.goal));
    case 'noTrend':
      return tx.goal.noTrend(gs(g.goal));
    case 'notApproaching':
      return tx.goal.notApproaching(gs(g.goal), f.signed(g.paceKgWeek), f.num(g.current));
    case 'tooLong':
      return tx.goal.tooLong(gs(g.goal), f.signed(g.paceKgWeek));
    case 'date':
      if (g.range) return L.lang === 'ru'
        ? `Цель ${gs(g.goal)} кг: ориентировочно ${f.dmy(g.range.from)} – ${f.dmy(g.range.to)} (если темп сохранится)`
        : `Goal ${gs(g.goal)} kg: roughly ${f.dmy(g.range.from)} – ${f.dmy(g.range.to)} (if pace continues)`;
      return tx.goal.date(
        gs(g.goal),
        f.dmy(g.date),
        g.days < 14 ? tx.common.days(g.days) : tx.common.weeks(Math.round(g.days / 7)),
        f.signed(g.paceKgWeek),
        f.num(Math.abs(g.left), 2),
        g.rough,
      );
  }
}

/** Короткий текст для колонки «До цели» в кабинете куратора. */
export function goalShort(L: I18n, g: GoalForecast): string {
  const { tx, f } = L;
  return g.kind === 'date'
    ? g.range ? `${f.dmy(g.range.from)} – ${f.dmy(g.range.to)}` : f.dmy(g.date)
    : g.kind === 'reached'
      ? tx.goal.shortReached
      : g.kind === 'notApproaching'
        ? tx.goal.shortNotApproaching
        : g.kind === 'noTrend'
          ? tx.goal.shortNoTrend
          : '—';
}

/** Итог импорта FatSecret на языке интерфейса. */
export function importSummaryText(L: I18n, s: { added: number; updated: number; skipped: number; from?: string; to?: string }): string {
  const n = s.added + s.updated;
  if (!n) return L.tx.importSummary.none(s.skipped);
  const range = s.from && s.to ? (s.from === s.to ? L.f.dm(s.from) : `${L.f.dm(s.from)}–${L.f.dm(s.to)}`) : '';
  return L.tx.importSummary.done(n, range, s.added, s.updated, s.skipped);
}

/** Подпись тренировки для куратора и отчёта: «Кардио · бег», «Силовая», «бег» (старые записи). */
export function workoutName(L: I18n, name: string | undefined, kind: 'cardio' | 'strength' | undefined): string {
  const k = kind ? L.tx.day.workout[kind] : '';
  const n = (name || '').trim();
  if (k && n && n.toLowerCase() !== k.toLowerCase()) return `${k} · ${n}`;
  return n || k || L.tx.report.workoutFallback;
}

export function workoutDetails(L: I18n, w: WorkoutSession) {
  const { tx, f } = L;
  return [
    `${f.input(w.workoutMin!)} ${tx.common.min}`,
    w.hrAvg ? `${tx.day.workout.hrAvg} ${f.int(w.hrAvg)}` : null,
    w.hrMax ? `${tx.day.workout.hrMax} ${f.int(w.hrMax)}` : null,
  ].filter(Boolean).join(' · ');
}
