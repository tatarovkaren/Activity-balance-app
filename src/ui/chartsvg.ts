// Графики как SVG-строка: одна и та же разметка показывается на экране (SvgXml) и выгружается в PNG/PDF.

import { dayDiff, type ISODate } from '../core/dates';
import type { Fmt } from '../i18n/format';
import type { Palette } from './theme';

export interface Series {
  label: string;
  color: string;
  points: { d: ISODate; v: number }[];
  dash?: boolean;
  dots?: boolean;
  width?: number;
  /** Period reference, not an observation, so it is not selectable by date. */
  periodReference?: boolean;
  axis?: 'left' | 'right';
  /** Столбики вместо линии. */
  bars?: boolean;
  /** Разрыв линии при пропуске больше N дней (по умолчанию 7). */
  gapDays?: number;
  /** Connect otherwise disconnected points visually; never interpolate values in the gap. */
  bridgeGaps?: boolean;
}

export interface ChartSpec {
  title?: string;
  width: number;
  height: number;
  from: ISODate;
  to: ISODate;
  series: Series[];
  /** Метки у оси X (необычные дни). */
  marks?: ISODate[];
  markColor?: string;
  markLabel?: string;
  yUnit?: string;
  yRightUnit?: string;
  /** Offset the left and right y scales vertically on a common time axis. */
  separateAxes?: boolean;
  yStep?: number;
  zeroLine?: boolean;
  /** For naturally nonnegative counts, keep the left axis anchored at zero. */
  nonnegativeScale?: boolean;
  /** Optional exact decimal precision used by point labels and axes. */
  valueDigits?: number;
  /** Export only: do not let edge bars overlap axes outside the plotting frame. */
  trimEdgeBars?: boolean;
  legend?: boolean;
  /** Ползунок: вертикальная линия и точки серий в этот день (только на экране, в выгрузку не идёт). */
  cursor?: ISODate;
  inlineCursor?: boolean;
  /** Множитель подписей: 1 — обычный шрифт, 1,2 — «Крупный» в профиле. Выгрузка всегда 1. */
  fontScale?: number;
  /** Форматы дат и чисел по языку интерфейса (подписи осей). */
  fmt: Pick<Fmt, 'dm' | 'num'>;
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const FONT = 'font-family="ui-monospace, Menlo, Consolas, monospace"';

function niceRange(vals: number[], step?: number): [number, number] {
  let lo = Math.min(...vals);
  let hi = Math.max(...vals);
  if (!(Number.isFinite(lo) && Number.isFinite(hi))) return [0, 1];
  if (step) {
    lo = Math.floor((lo - step / 2) / step) * step;
    hi = Math.ceil((hi + step / 2) / step) * step;
    if (hi - lo < 2 * step) hi = lo + 2 * step;
    return [lo, hi];
  }
  const pad = (hi - lo) * 0.08 || Math.abs(hi) * 0.02 || 1;
  return [lo - pad, hi + pad];
}

function nonnegativeCountRange(values: number[]): [number, number] {
  const minimumStep = Math.max(1, Math.max(0, ...values) / 3);
  const magnitude = 10 ** Math.floor(Math.log10(minimumStep));
  const step = ([1, 2, 5, 10].find(n => n * magnitude >= minimumStep) ?? 10) * magnitude;
  return [0, 3 * step];
}

const fmtY = (v: number, f: ChartSpec['fmt'], digits?: number) => f.num(v, digits ?? (Math.abs(v) >= 100 ? 0 : 1));

type FrameSpec = Pick<ChartSpec, 'width' | 'height' | 'from' | 'to' | 'series' | 'legend' | 'marks' | 'markColor' | 'markLabel' | 'fontScale' | 'yUnit' | 'yRightUnit'>;

/** Подписи легенды, разложенные по строкам: не влезает в ширину — переносится на следующую строку. */
function legendRows(spec: FrameSpec, k: number, left: number, right: number) {
  const items = spec.series.filter((s) => s.points.length).map((s) => ({ c: s.color, l: s.label, dash: s.dash }));
  if (spec.marks?.length) items.push({ c: spec.markColor || '', l: spec.markLabel || '', dash: false });
  const rows: { c: string; l: string; dash?: boolean; x: number }[][] = [[]];
  let lx = left;
  for (const it of items) {
    const w = (26 + it.l.length * 5.4) * k;
    if (lx > left && lx + w - 8 * k > right) {
      rows.push([]);
      lx = left;
    }
    rows[rows.length - 1].push({ ...it, x: lx });
    lx += w;
  }
  return rows;
}

/** Поля области построения — общие для рисования и для ползунка. */
function frame(spec: FrameSpec) {
  const k = spec.fontScale || 1;
  const pL = Math.round(40 * k);
  const hasRight = spec.series.some((s) => s.axis === 'right' && s.points.length);
  const pR = hasRight ? Math.round(38 * k) : 10;
  const rows = spec.legend === false ? [] : legendRows(spec, k, pL, spec.width - pR);
  const rowH = Math.round(14 * k);
  const legendH = rows.length ? Math.round(18 * k) + (rows.length - 1) * rowH : 0;
  const pT = spec.yUnit || (hasRight && spec.yRightUnit) ? Math.round(24 * k) : 10;
  const pB = Math.round(20 * k) + legendH;
  const span = Math.max(1, dayDiff(spec.from, spec.to));
  const x = (d: ISODate) => pL + (dayDiff(spec.from, d) / span) * (spec.width - pL - pR);
  return { k, rows, rowH, legendH, pL, pR, pT, pB, hasRight, span, x };
}

/** Число для подписи ползунка: крупные — целыми, вес и % — с десятыми, малые изменения — с сотыми. */
export const fmtValue = (v: number, f: Pick<Fmt, 'num'>, digits?: number) =>
  f.num(v, digits ?? (Math.abs(v) >= 100 ? 0 : Math.abs(v) >= 10 ? 1 : 2));

/** Ближайший к точке касания день, в который есть хотя бы одно значение. */
export function nearestDate(
  spec: FrameSpec,
  px: number,
): ISODate | null {
  const { x } = frame(spec);
  let best: ISODate | null = null;
  let bestDist = Infinity;
  for (const s of spec.series.filter(s => !s.periodReference))
    for (const p of s.points) {
      const dist = Math.abs(x(p.d) - px);
      if (dist < bestDist || (dist === bestDist && best != null && p.d < best)) {
        best = p.d;
        bestDist = dist;
      }
    }
  return best;
}

/**
 * Значение серии в день d: точное, а для сплошной линии без точек (тренд, формула) — по линии между соседними точками.
 * Замеры (точки) и столбики берутся только точно: выдумывать взвешивание нельзя.
 */
export function seriesAt(s: Series, d: ISODate): number | null {
  if (s.periodReference) return null;
  const exact = s.points.find((q) => q.d === d);
  if (exact) return exact.v;
  if (s.bars || s.dots || s.bridgeGaps || s.points.length < 2) return null;
  let a: Series['points'][number] | null = null;
  let b: Series['points'][number] | null = null;
  for (const p of s.points) {
    if (p.d < d && (!a || p.d > a.d)) a = p;
    if (p.d > d && (!b || p.d < b.d)) b = p;
  }
  if (!a || !b || dayDiff(a.d, b.d) > (s.gapDays ?? 7)) return null;
  return a.v + ((b.v - a.v) * dayDiff(a.d, d)) / dayDiff(a.d, b.d);
}

/** Значения всех серий в выбранный день (серии без значения в этот день пропускаются). */
export function valuesAt(spec: Pick<ChartSpec, 'series'>, d: ISODate) {
  const out: { label: string; color: string; v: number }[] = [];
  for (const s of spec.series) {
    const v = seriesAt(s, d);
    if (v != null) out.push({ label: s.label, color: s.color, v });
  }
  return out;
}

export function chartSvg(spec: ChartSpec, t: Palette): string {
  const { width: W, height: H } = spec;
  const { k, rows, rowH, legendH, pL, pR, pT, pB, hasRight, span, x } = frame(spec);
  const fz = (n: number) => +(n * k).toFixed(1);
  const leftVals = spec.series.filter((s) => s.axis !== 'right').flatMap((s) => s.points.map((p) => p.v));
  const rightVals = spec.series.filter((s) => s.axis === 'right').flatMap((s) => s.points.map((p) => p.v));
  if (spec.zeroLine) leftVals.push(0);
  const [lo, hi] = spec.nonnegativeScale
    ? nonnegativeCountRange(leftVals)
    : leftVals.length ? niceRange(leftVals, spec.yStep) : [0, 1];
  const [rlo, rhi] = rightVals.length ? niceRange(rightVals) : [0, 1];
  const stacked = !!spec.separateAxes && hasRight && leftVals.length > 0;
  const plotBottom = H - pB;
  // Bring the bands closer without changing their data ranges or horizontal alignment.
  const offset = stacked ? Math.round((plotBottom - pT) * 0.32) : 0;
  const upperBottom = plotBottom - offset;
  const lowerTop = pT + offset;
  const yL = (v: number) => pT + (1 - (v - lo) / (hi - lo || 1)) * (upperBottom - pT);
  const yR = (v: number) => lowerTop + (1 - (v - rlo) / (rhi - rlo || 1)) * (plotBottom - lowerTop);
  let g = '';
  const leftColor = spec.yUnit ? spec.series.find(s => s.axis !== 'right' && s.points.length)?.color || t.muted : t.muted;
  const rightColor = spec.yRightUnit ? spec.series.find(s => s.axis === 'right' && s.points.length)?.color || t.muted : t.muted;
  if (spec.yUnit)
    g += `<text x="${pL - 5}" y="${fz(10)}" fill="${leftColor}" font-size="${fz(10)}" text-anchor="end" ${FONT}>${esc(spec.yUnit)}</text>`;
  if (hasRight && spec.yRightUnit)
    g += `<text x="${W - pR + 5}" y="${stacked ? lowerTop - fz(7) : fz(10)}" fill="${rightColor}" font-size="${fz(10)}" ${FONT}>${esc(spec.yRightUnit)}</text>`;
  const gridLine = (y: string) => `<line x1="${pL}" y1="${y}" x2="${W - pR}" y2="${y}" stroke="${t.line}" stroke-width="1"/>`;
  const ticks = stacked ? 2 : 3;
  for (let i = 0; i <= ticks; i++) {
    const v = lo + (i * (hi - lo)) / ticks;
    const gy = yL(v).toFixed(1);
    g += gridLine(gy);
    g += `<text x="${pL - 5}" y="${+gy + fz(3)}" fill="${leftColor}" font-size="${fz(9)}" text-anchor="end" ${FONT}>${fmtY(v, spec.fmt, spec.valueDigits)}</text>`;
    if (hasRight) {
      const rv = rlo + (i * (rhi - rlo)) / ticks;
      const ry = stacked ? yR(rv).toFixed(1) : gy;
      if (stacked) g += `<line x1="${W - pR - 4}" y1="${ry}" x2="${W - pR}" y2="${ry}" stroke="${rightColor}" stroke-width="1"/>`;
      g += `<text x="${W - pR + 5}" y="${+ry + fz(3)}" fill="${rightColor}" font-size="${fz(9)}" ${FONT}>${fmtY(rv, spec.fmt)}</text>`;
    }
  }
  if (spec.zeroLine && lo < 0 && hi > 0)
    g += `<line x1="${pL}" y1="${yL(0).toFixed(1)}" x2="${W - pR}" y2="${yL(0).toFixed(1)}" stroke="${t.muted}" stroke-width="1"/>`;
  const bw = Math.max(2, ((W - pL - pR) / (span + 1)) * 0.9);
  const barEdges = (d: ISODate) => {
    const start = x(d) - bw / 2;
    if (!spec.trimEdgeBars) return { start, width: bw };
    const left = Math.max(pL, start);
    return { start: left, width: Math.max(0, Math.min(W - pR, start + bw) - left) };
  };
  for (const m of spec.marks || []) {
    const bar = barEdges(m);
    if (bar.width > 0)
      g += `<rect x="${bar.start.toFixed(1)}" y="${H - pB - 4}" width="${bar.width.toFixed(1)}" height="4" fill="${spec.markColor || t.red}" opacity=".75"/>`;
  }
  for (const s of spec.series) {
    if (!s.periodReference || !s.points.length) continue;
    const sy = (s.axis === 'right' ? yR : yL)(s.points[0].v).toFixed(1);
    g += `<line x1="${pL}" y1="${sy}" x2="${W - pR}" y2="${sy}" stroke="${s.color}" stroke-width="${s.width ?? 1}" />`;
  }
  for (const s of spec.series) {
    if (s.periodReference || !s.points.length) continue;
    const y = s.axis === 'right' ? yR : yL;
    const pts = [...s.points].sort((a, b) => (a.d < b.d ? -1 : 1));
    if (s.bars) {
      const base = yL(Math.max(lo, Math.min(hi, 0)));
      for (const p of pts) {
        const yy = y(p.v);
        const bar = barEdges(p.d);
        if (bar.width > 0)
          g += `<rect x="${bar.start.toFixed(1)}" y="${Math.min(yy, base).toFixed(1)}" width="${bar.width.toFixed(1)}" height="${Math.abs(base - yy).toFixed(1)}" fill="${s.color}" opacity=".55"/>`;
      }
      continue;
    }
    let dPath = '';
    let bridgePath = '';
    let prev: Series['points'][number] | undefined;
    const xy = (p: Series['points'][number]) => x(p.d).toFixed(1) + ',' + y(p.v).toFixed(1);
    for (const p of pts) {
      const gap = prev && dayDiff(prev.d, p.d) > (s.gapDays ?? 7);
      if (s.bridgeGaps && gap && prev) bridgePath += 'M' + xy(prev) + ' L' + xy(p) + ' ';
      dPath += (gap || !prev ? 'M' : 'L') + xy(p) + ' ';
      prev = p;
    }
    if (bridgePath)
      g += `<path d="${bridgePath}" fill="none" stroke="${s.color}" stroke-width="${s.width || 2}" stroke-dasharray="4 3" opacity=".7"/>`;
    g += `<path d="${dPath}" fill="none" stroke="${s.color}" stroke-width="${s.width || 2}" ${s.dash ? 'stroke-dasharray="4 3"' : ''} stroke-linejoin="round"/>`;
    if (s.dots)
      for (const p of pts) g += `<circle cx="${x(p.d).toFixed(1)}" cy="${y(p.v).toFixed(1)}" r="2.2" fill="${s.color}"/>`;
  }
  if (spec.cursor) {
    const cx = x(spec.cursor).toFixed(1);
    g += `<line x1="${cx}" y1="${pT - 6}" x2="${cx}" y2="${H - pB}" stroke="${t.text}" stroke-width="1.5"/>`;
    for (const [idx, s] of spec.series.entries()) {
      const v = seriesAt(s, spec.cursor);
      const lower = idx > 0;
      const cy = v == null ? null : (s.axis === 'right' ? yR : yL)(v);
      if (cy != null) g += `<circle cx="${cx}" cy="${cy.toFixed(1)}" r="4.5" fill="${t.card}" stroke="${s.color}" stroke-width="2.2"/>`;
      if (spec.inlineCursor) {
        const unit = lower ? '%' : spec.yUnit ?? '';
        const text = v == null ? '—' : fmtValue(v,spec.fmt,spec.valueDigits) + ' ' + unit;
        const size = fz(10);
        const lx = Math.max(pL + size * 1.8, Math.min(W - pR - size * 1.8, Number(cx)));
        const ly = cy == null ? (lower ? H - pB - 2 : pT + 6)
          : Math.min(H - pB + fz(5), Math.max(size, cy + (lower ? fz(15) : -fz(10))));
        g += `<text x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="middle" font-size="${size}" font-weight="700" stroke="${t.card}" stroke-width="2.7" stroke-linejoin="round" paint-order="stroke" fill="${s.color}" ${FONT}>${esc(text)}</text>`;
      }
    }
  }
  g += `<text x="${pL}" y="${H - pB + fz(13)}" fill="${t.muted}" font-size="${fz(9)}" ${FONT}>${esc(spec.fmt.dm(spec.from))}</text>`;
  g += `<text x="${W - pR}" y="${H - pB + fz(13)}" fill="${t.muted}" font-size="${fz(9)}" text-anchor="end" ${FONT}>${esc(spec.fmt.dm(spec.to))}</text>`;
  if (legendH) {
    rows.forEach((row, ri) => {
      // последняя строка — у нижнего края, предыдущие — выше
      const ly = H - (rows.length - 1 - ri) * rowH;
      for (const it of row) {
        const c = it.c || t.red;
        const lx = +it.x.toFixed(1);
        g += `<line x1="${lx}" y1="${ly - fz(6)}" x2="${lx + fz(14)}" y2="${ly - fz(6)}" stroke="${c}" stroke-width="2.5" ${it.dash ? 'stroke-dasharray="3 2"' : ''}/>`;
        g += `<text x="${lx + fz(18)}" y="${ly - fz(3)}" fill="${t.muted}" font-size="${fz(9.5)}" font-family="sans-serif">${esc(it.l)}</text>`;
      }
    });
  }
  const title = spec.title ? `<title>${esc(spec.title)}</title>` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${title}${g}</svg>`;
}
