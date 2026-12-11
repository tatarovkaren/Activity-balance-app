import { includesCategory } from './reinclude';
// «Расход по факту» — адаптивная оценка без необычных дней (ТЗ v35, раздел «Баланс энергии»).
// Ключевая функция продукта: честность важнее скорости реакции.

import { dayDiff, parseISO, shiftDate, type ISODate } from './dates';
import { lastBodyFat } from './body';
import { analysisKcal, dayKcal, nutritionEvidence, kcalMismatch, energyModel, KCAL_PER_KG, PaceIndex, weightNear, type EnergyResult } from './energy';
import type { AnomalyReason, DayEntry, DayMap, KeepMap, Profile } from './types';

export const PARAMS = {
  MIN_W: 14, // взвешиваний за 28 дней для полного доверия
  MIN_K: 20, // дней с калориями за 28 дней для полного доверия
  GAP_WARN: 3,
  HALF_LIFE: 14,
  WIN: 56,
  STEP: 50, // максимальный сдвиг показателя за день, ккал
  MAX_DAYS: 400,
  EXCL_SHARE: 0.2,
};

export interface WLSFit {
  slope: number;
  at: (x: number) => number;
}

/** Взвешенный МНК: pts = [x, y, w]. */
export function wls(pts: [number, number, number][]): WLSFit | null {
  let sw = 0;
  let sx = 0;
  let sy = 0;
  for (const p of pts) {
    sw += p[2];
    sx += p[2] * p[0];
    sy += p[2] * p[1];
  }
  if (!sw) return null;
  const mx = sx / sw;
  const my = sy / sw;
  let nu = 0;
  let de = 0;
  for (const p of pts) {
    nu += p[2] * (p[0] - mx) * (p[1] - my);
    de += p[2] * (p[0] - mx) * (p[0] - mx);
  }
  if (!de) return null;
  const b = nu / de;
  return { slope: b, at: (x) => my + b * (x - mx) };
}

/**
 * Причина исключения дня: ручная отметка или автонаходка.
 * Автонаходка «мало калорий» считается как «неполный дневник» (incomplete), скачок веса — weightJump.
 * Текст подписей — в словарях src/i18n, ядро отдаёт только коды и числа.
 */
export type ExclReason = AnomalyReason | 'weightJump' | 'afterUnusual';

/** Пояснение автонаходки: отклонение веса от тренда (кг) или калории дня против обычных. */
export type AutoDetail = { kind: 'weightJump'; dv: number } | { kind: 'lowKcal'; kcal: number; usual: number };

export interface AutoItem {
  d: ISODate;
  detail: AutoDetail;
}

export interface ExclItem {
  d: ISODate;
  why: ExclReason;
  auto: boolean;
  /** Пояснение автонаходки (только для auto). */
  detail?: AutoDetail;
}

export interface SeriesPoint {
  d: ISODate;
  qualityTier?: QualityTier;
  E: number | null;
  formula: number | null;
  excl: boolean;
}

export type Reliability = 'high' | 'medium' | 'low';

export type QualityTier = 'high' | 'good' | 'medium' | 'low' | 'insufficient';
export type QualityReason = 'shortHistory' | 'missingWeekends' | 'missingWeekdays' | 'stale' | 'sparseWeight' | 'sparseFood' | 'inconsistent' | 'noTrend' | 'unevenFood';
export interface DataQuality {
  score: number;
  tier: QualityTier;
  reasons: QualityReason[];
  components: { nutrition: number; weight: number; distribution: number; recency: number; consistency: number };
  foodAge: number;
  weightAge: number;
  weekendFood: number;
  weekdayFood: number;
}
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
/** Evidence score, not a calibrated probability or proof of complete food logging. */
export function assessQuality(i: { nW: number; nK: number; fullMacros: number; weekdayFood: number; weekendFood: number;
  foodAge: number; weightAge: number; history: number; excluded: number; mismatches: number; trend: boolean }): DataQuality {
  const components = {
    nutrition: 30 * clamp01((i.nK + 0.15 * i.fullMacros) / 28),
    weight: 25 * clamp01(i.nW / 20),
    distribution: 20 * Math.min(clamp01(i.weekdayFood / 20), clamp01(i.weekendFood / 8)),
    recency: 15 * clamp01(1 - Math.max(0, Math.max(i.foodAge, i.weightAge) - 1) / 7),
    consistency: 10 * clamp01(1 - (i.excluded + i.mismatches) / 14),
  };
  let score = Math.round(Object.values(components).reduce((sum, v) => sum + v, 0));
  const reasons: QualityReason[] = [];
  const cap = (reason: QualityReason, max: number) => { reasons.push(reason); score = Math.min(score, max); };
  if (i.history < 28) cap('shortHistory', i.history < 15 ? 24 : 69);
  if (i.weekendFood < 4) cap('missingWeekends', i.weekendFood === 0 ? 49 : 69);
  if (i.weekdayFood < 12) cap('missingWeekdays', 49);
  // Missing weekend observations are not random evidence. Complete macro fields do not
  // establish that unlogged meals were included.
  if (i.weekendFood >= 4 && (i.weekendFood < 6 || i.weekdayFood < 16 || i.nK < 25)) cap('unevenFood', 84);
  if (i.foodAge >= 7 || i.weightAge >= 7) cap('stale', Math.max(i.foodAge, i.weightAge) >= 14 ? 24 : 49);
  else if (i.foodAge >= 3 || i.weightAge >= 4) cap('stale', 69);
  if (i.nW < 14) cap('sparseWeight', i.nW < 8 ? 24 : 69);
  if (i.nK < 20) cap('sparseFood', i.nK < 12 ? 24 : 69);
  if (i.excluded / 28 > PARAMS.EXCL_SHARE || i.mismatches >= 5) cap('inconsistent', 69);
  if (!i.trend) cap('noTrend', 24);
  const tier: QualityTier = score >= 85 ? 'high' : score >= 70 ? 'good' : score >= 50 ? 'medium' : score >= 25 ? 'low' : 'insufficient';
  return { score, tier, reasons, components, foodAge: i.foodAge, weightAge: i.weightAge, weekendFood: i.weekendFood, weekdayFood: i.weekdayFood };
}
export interface AdaptiveResult {
  /** Optional only for compatibility with older test fixtures. Live results always have quality. */
  quality?: DataQuality;
  recentSlope?: number | null;
  E: number | null;
  formula: number | null;
  fact: number | null;
  /** Наклон тренда, кг/день. */
  slope: number | null;
  trendW: number | null;
  alpha: number;
  nW28: number;
  nK28: number;
  nWts: number;
  excl28: number;
  normal28: number;
  exclShare: number;
  reasons: Partial<Record<ExclReason, number>>;
  gap: number;
  reliability: Reliability;
  autoList: AutoItem[];
  exclList: ExclItem[];
  kept: ExclItem[];
  recList: ISODate[];
  /** Independent masks, across the modeled history, not just the visible 28-day reasons. */
  weightExcluded?: ISODate[];
  foodExcluded?: ISODate[];
  series: SeriesPoint[];
}

export function reliabilityOf(r: Pick<AdaptiveResult, 'alpha' | 'exclShare' | 'gap'>): Reliability {
  if (r.alpha >= 1 && r.exclShare <= PARAMS.EXCL_SHARE && r.gap < PARAMS.GAP_WARN) return 'high';
  if (r.alpha < 0.5 || r.gap >= PARAMS.GAP_WARN) return 'low';
  return 'medium';
}

export interface ModelCtx {
  profile: Profile;
  days: DayMap;
}

/** Модель расхода для дня с учётом темпа шагов, веса за прошлые дни и % жира. */
export function makeDayModel(ctx: ModelCtx) {
  const pace = new PaceIndex(ctx.days);
  return (e: DayEntry, d: ISODate, fallbackWeight?: number): EnergyResult | null =>
    energyModel(e, d, {
      profile: ctx.profile,
      fallbackWeight: fallbackWeight ?? weightNear(ctx.days, d),
      pace: pace.paceBefore(d),
      bodyFatPct:
        ctx.profile.bmrFormula === 'lean'
          ? lastBodyFat(ctx.days, d, ctx.profile.sex, ctx.profile.heightCm)
          : undefined,
    });
}

export function adaptiveTDEE(sel: ISODate, ctx: ModelCtx, keep: KeepMap): AdaptiveResult | null {
  const { days: all } = ctx;
  const P = PARAMS;
  const model = makeDayModel(ctx);
  const kcalForAnalysis = (d: ISODate) => {
    const e = all[d];
    return (includesCategory(keep, d, 'food', false) ? dayKcal(e) : analysisKcal(e)) || 0;
  };
  const has = (d: ISODate) => {
    const e = all[d];
    return !!e && ((e.weight || 0) > 0 || kcalForAnalysis(d) > 0);
  };
  const known = Object.keys(all)
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && d <= sel && has(d))
    .sort();
  if (!known.length) return null;
  let start = known[0];
  const lim = shiftDate(sel, -P.MAX_DAYS);
  if (start < lim) start = lim;
  const n = dayDiff(start, sel) + 1;
  const days: ISODate[] = [];
  for (let i = 0; i < n; i++) days.push(shiftDate(start, i));

  const W: Record<string, number> = {};
  const K: Record<string, number> = {};
  const man: Record<string, AnomalyReason | undefined> = {};
  const F: Record<string, number> = {};
  let lastW = 0;
  for (const d of days) {
    const e = all[d] || {};
    const wv = e.weight || 0;
    W[d] = wv > 0 ? wv : 0;
    if (wv > 0) lastW = wv;
    const k = kcalForAnalysis(d);
    K[d] = k > 0 ? k : 0;
    man[d] = e.anomaly;
    const m = all[d] && K[d] > 0 ? model(e, d, lastW || undefined) : null;
    F[d] = m ? m.total : 0;
  }

  // Legacy day-level flags remain auto-only. An explicit restore affects one category.
  const weightExcl: Record<string, ExclReason> = {};
  const foodExcl: Record<string, ExclReason> = {};
  const exclusions: ExclItem[] = [];
  const rec: Record<string, boolean> = {};
  const autoList: AutoItem[] = [];
  const kept: ExclItem[] = [];
  let wRun = 0;
  let exRun = 0;
  let lastExEnd = -99;
  let lastExRun = 0;
  days.forEach((d, i) => {
    const manual = man[d];
    const mark = (why: ExclReason, detail?: AutoDetail) => {
      const category = why === 'incomplete' ? 'food' : 'weight';
      const item = { d, why, auto: detail != null, detail };
      if ((category === 'food' ? K[d] > 0 : W[d] > 0) && includesCategory(keep, d, category, item.auto)) {
        // Report only one restored reason per category and date (manual takes precedence).
        if (!kept.some(k => k.d === d && (k.why === 'incomplete') === (why === 'incomplete'))) kept.push(item);
        return;
      }
      if (category === 'food') foodExcl[d] = why;
      else weightExcl[d] = why;
      exclusions.push(item);
      if (detail) autoList.push({ d, detail });
    };
    if (manual) mark(manual);
    let weightJump: AutoDetail | undefined;
    // A manual intake flag does not suppress independent weight detection.
    if (!weightExcl[d] && W[d] > 0 && wRun < 3) {
      const pts: [number, number, number][] = [];
      for (let j = Math.max(0, i - 21); j < i; j++) {
        const dj = days[j];
        if (W[dj] > 0 && !weightExcl[dj] && !rec[dj]) pts.push([j, W[dj], 1]);
      }
      if (pts.length >= 5) {
        const f = wls(pts);
        if (f) {
          const pred = f.at(i);
          const dv = W[d] - pred;
          if (Math.abs(dv) > Math.max(1.0, 0.015 * pred))
            weightJump = { kind: 'weightJump', dv: Math.round(dv * 10) / 10 };
        }
      }
    }
    if (weightJump) mark('weightJump', weightJump);
    wRun = weightJump ? wRun + 1 : 0;
    // A manual weight anomaly does not suppress detection of unusually low intake.
    if (!foodExcl[d] && K[d] > 0) {
      const ks: number[] = [];
      for (let j = Math.max(0, i - 14); j < i; j++) {
        const dj = days[j];
        if (K[dj] > 0 && !foodExcl[dj]) ks.push(K[dj]);
      }
      if (ks.length >= 5) {
        ks.sort((x, y) => x - y);
        const med = ks[Math.floor(ks.length / 2)];
        if (K[d] < 0.5 * med) {
          const detail: AutoDetail = { kind: 'lowKcal', kcal: Math.round(K[d]), usual: Math.round(med) };
          mark('incomplete', detail);
        }
      }
    }
    // Recovery affects only weight, not the intake series.
    if (weightExcl[d]) {
      exRun++;
      lastExEnd = i;
      lastExRun = exRun;
    } else {
      exRun = 0;
      if (i - lastExEnd <= (lastExRun >= 2 ? 3 : 2)) {
        if (W[d] > 0 && includesCategory(keep, d, 'weight', false)) {
          if (!kept.some(k => k.d === d && k.why !== 'incomplete'))
            kept.push({ d, why: 'afterUnusual', auto: false });
        } else rec[d] = true;
      }
    }
  });

  // Проход 2: оценка день за днём.
  let E: number | null = null;
  let out: AdaptiveResult | null = null;
  const series: SeriesPoint[] = [];
  days.forEach((t, i) => {
    const wp: [number, number, number][] = [];
    const kp: [number, number][] = [];
    let nW28 = 0;
    let nK28 = 0;
    let fullMacros = 0;
    let weekdayFood = 0;
    let weekendFood = 0;
    let foodAge = 28;
    let weightAge = 28;
    let mismatches = 0;
    let excl28 = 0;
    let normal28 = 0;
    const reasons: Partial<Record<ExclReason, number>> = {};
    for (let j = Math.max(0, i - P.WIN + 1); j <= i; j++) {
      const d = days[j];
      const age = i - j;
      const w = Math.pow(0.5, age / P.HALF_LIFE);
      if (!weightExcl[d] && !rec[d] && W[d] > 0) wp.push([j, W[d], w]);
      if (!foodExcl[d] && K[d] > 0) kp.push([K[d], w]);
      if (age < 28) {
        const wr = weightExcl[d], fr = foodExcl[d];
        if (wr || fr) {
          excl28++;
          if (wr) reasons[wr] = (reasons[wr] || 0) + 1;
          if (fr) reasons[fr] = (reasons[fr] || 0) + 1;
        } else if (W[d] > 0 || K[d] > 0) normal28++;
        if (!wr && !rec[d] && W[d] > 0) { nW28++; weightAge = Math.min(weightAge, age); }
        if (!fr && K[d] > 0) {
          nK28++;
          foodAge = Math.min(foodAge, age);
          const weekday = parseISO(d).getDay();
          if (weekday === 0 || weekday === 6) weekendFood++; else weekdayFood++;
          if (nutritionEvidence(all[d]).coverage === 'complete') fullMacros++;
          if (kcalMismatch(all[d])) mismatches++;
        }
      }
    }
    let slope: number | null = null;
    let trendW: number | null = null;
    if (wp.length >= 8 && wp[wp.length - 1][0] - wp[0][0] >= 15) {
      const f = wls(wp);
      if (f) {
        slope = f.slope;
        trendW = f.at(i);
      }
    }
    let fact: number | null = null;
    if (slope != null && kp.length) {
      let sw = 0;
      let sk = 0;
      for (const p of kp) {
        sw += p[1];
        sk += p[1] * p[0];
      }
      fact = sk / sw - slope * KCAL_PER_KG;
    }
    const fs: number[] = [];
    for (let j = i; j >= 0 && fs.length < 7 && i - j < 28; j--) {
      const d = days[j];
      // Formula uses ordinary complete days; the two observed series remain independent.
      if (!weightExcl[d] && !foodExcl[d] && F[d] > 0) fs.push(F[d]);
    }
    const formula = fs.length ? fs.reduce((a, b) => a + b, 0) / fs.length : null;
    const exclShare = excl28 / 28;
    let alpha = fact == null ? 0 : Math.min(1, nW28 / P.MIN_W, nK28 / P.MIN_K);
    if (exclShare > P.EXCL_SHARE) alpha *= 0.5;
    const quality = assessQuality({ nW: nW28, nK: nK28, fullMacros, weekdayFood, weekendFood, foodAge, weightAge,
      history: i + 1, excluded: excl28, mismatches, trend: slope != null });
    // Keep measured expenditure and confidence separate. Limit influence of biased samples.
    const cap = { high: 1, good: 0.85, medium: 0.65, low: 0.35, insufficient: 0 }[quality.tier];
    alpha = Math.min(alpha, cap);
    if (formula != null) {
      const T = (1 - alpha) * formula + alpha * (fact != null ? fact : formula);
      E = E == null ? formula : E + Math.max(-P.STEP, Math.min(P.STEP, T - E));
    }
    if (n - 1 - i < P.WIN) series.push({ d: t, E, formula, excl: !!(weightExcl[t] || foodExcl[t]), qualityTier: quality.tier });
    if (i === n - 1) {
      let gapW = 0;
      let runW = 0;
      let gapK = 0;
      let runK = 0;
      for (let j = Math.max(0, i - 27); j <= i; j++) {
        const d = days[j];
        if (W[d] > 0 && !weightExcl[d] && !rec[d]) runW = 0;
        else {
          runW++;
          gapW = Math.max(gapW, runW);
        }
        if (K[d] > 0 && !foodExcl[d]) runK = 0;
        else {
          runK++;
          gapK = Math.max(gapK, runK);
        }
      }
      const first28 = Math.max(0, i - 27);
      const gapLimit = i - first28 + 1;
      const recent = wp.filter(p => p[0] >= i - 27);
      const recentSlope = recent.length >= 8 && recent[recent.length - 1][0] - recent[0][0] >= 14 ? wls(recent)?.slope ?? null : null;
      const base = {
        quality,
        recentSlope,
        E,
        formula,
        fact,
        slope,
        alpha,
        nW28,
        nK28,
        nWts: wp.length,
        excl28,
        normal28,
        exclShare,
        reasons,
        gap: Math.min(Math.max(gapW, gapK), gapLimit),
        trendW,
      };
      out = {
        ...base,
        reliability: quality.tier === 'high' ? 'high' : quality.tier === 'good' || quality.tier === 'medium' ? 'medium' : 'low',
        autoList: autoList.filter((a) => dayDiff(a.d, sel) < 28),
        exclList: exclusions.filter(x => dayDiff(x.d, sel) < 28),
        weightExcluded: days.filter(d => weightExcl[d] || rec[d]),
        foodExcluded: days.filter(d => foodExcl[d]),
        kept: kept.filter((a) => dayDiff(a.d, sel) < 28),
        recList: days.filter((d) => rec[d] && dayDiff(d, sel) < 28),
        series,
      };
    }
  });
  return out;
}

// ---- Прогноз даты цели ----

export type GoalForecast =
  | { kind: 'noGoal' }
  | { kind: 'noWeight'; goal: number }
  | { kind: 'reached'; goal: number }
  | { kind: 'noTrend'; goal: number }
  | { kind: 'notApproaching'; goal: number; paceKgWeek: number; current: number }
  | { kind: 'tooLong'; goal: number; paceKgWeek: number }
  | {
      kind: 'date';
      goal: number;
      date: ISODate;
      days: number;
      paceKgWeek: number;
      left: number;
      rough: boolean;
      /** Sensitivity range, not a statistical confidence interval. */
      range?: { from: ISODate; to: ISODate };
    };

export function goalForecast(
  r: AdaptiveResult | null,
  sel: ISODate,
  goal: number | undefined,
  currentWeight: number | undefined,
): GoalForecast {
  if (!goal) return { kind: 'noGoal' };
  if (r?.quality && (r.quality.weightAge >= 7 || r.quality.foodAge >= 7 || r.reliability === 'low')) {
    return { kind: 'noTrend', goal };
  }
  const cur = (r && r.trendW) || currentWeight;
  if (!cur) return { kind: 'noWeight', goal };
  const need = goal - cur;
  if (Math.abs(need) < 0.1) return { kind: 'reached', goal };
  if (!r || r.slope == null) return { kind: 'noTrend', goal };
  const wk = r.slope * 7;
  if (Math.sign(wk) !== Math.sign(need) || Math.abs(wk) < 0.05)
    return { kind: 'notApproaching', goal, paceKgWeek: wk, current: cur };
  const days = Math.round(need / r.slope);
  if (days > 730) return { kind: 'tooLong', goal, paceKgWeek: wk };
  if (r.quality && r.reliability === 'medium') {
    const recent = r.recentSlope;
    if (recent == null || Math.sign(recent) !== Math.sign(need) || Math.abs(recent * 7) < 0.05) return { kind: 'noTrend', goal };
    const fast = Math.max(Math.abs(r.slope), Math.abs(recent)) * 1.25;
    const slow = Math.min(Math.abs(r.slope), Math.abs(recent)) * 0.75;
    const from = Math.max(1, Math.ceil(Math.abs(need) / fast));
    const to = Math.ceil(Math.abs(need) / slow);
    if (to > 730 || to / from > 3) return { kind: 'noTrend', goal };
    return { kind: 'date', goal, date: shiftDate(sel, days), days, paceKgWeek: wk, left: need, rough: true,
      range: { from: shiftDate(sel, from), to: shiftDate(sel, to) } };
  }
  return { kind: 'date', goal, date: shiftDate(sel, days), days, paceKgWeek: wk, left: need, rough: r.alpha < 1 };
}
