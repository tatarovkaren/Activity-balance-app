import { dayKcal } from '../core/energy';
import { completedWorkouts } from '../core/workout-sessions';
import type { I18n } from '../i18n';
import { colorblind, DARK } from './palette';
import { escapeReportText, reportBrandMark, REPORT_FONT } from './reportBrand';
import type { ReportInput } from './reportsvg';

const W = 540;

export function socialReportSvg(L: I18n, p: ReportInput) {
  const { tx, f } = L;
  const R = tx.report;
  const F = R.imageFormat;
  const t = p.colorblind ? colorblind(DARK) : DARK;
  const { e } = p;
  const goal = p.plan?.kind === 'ok' ? p.plan.targets : undefined;
  const workouts = completedWorkouts(e);
  const min = workouts.reduce((sum, item) => sum + (item.workoutMin ?? 0), 0);
  const kcal = p.energy?.intake ?? dayKcal(e);
  const showNumber = (v: number | undefined, unit = '', decimals = 0) =>
    v != null && Number.isFinite(v) ? (decimals ? f.num(v, decimals) : f.int(v)) + (unit ? ' ' + unit : '') : '—';
  const text = (x: number, y: number, s: string, size: number, { fill = t.text, bold = false } = {}) =>
    `<text x="${x}" y="${y}" font-size="${size}" font-weight="${bold ? 700 : 400}" fill="${fill}">${escapeReportText(s)}</text>`;
  const card = (x: number, y: number, w: number, h: number) =>
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="14" fill="${t.card}" stroke="${t.cardBorder}"/>`;
  const single = workouts[0];
  const items = [
    p.withoutFood
      ? { label: R.wellbeing, value: e.wellbeing != null ? `${e.wellbeing}/10` : '—', sub: '', accent: t.amber }
      : { label: R.food, value: showNumber(kcal, tx.common.kcal), sub: goal ? F.goal(showNumber(goal.kcal, tx.common.kcal)) : '', accent: t.amber },
    { label: R.steps, value: showNumber(e.steps), sub: p.profile.stepGoal > 0 ? F.goal(showNumber(p.profile.stepGoal)) : '', accent: t.teal },
    { label: R.weight, value: showNumber(e.weight, tx.common.kg, 2),
      sub: e.weight != null && p.prevWeight != null ? R.vsYesterday(f.signed(e.weight - p.prevWeight, 2) + ' ' + tx.common.kg) : '', accent: t.blue },
    { label: workouts.length === 1 && single?.workoutKind === 'cardio' ? F.cardio : R.workout, value: workouts.length ? showNumber(min, tx.common.min) : '—',
      sub: workouts.length > 1 ? F.workouts(workouts.length) : single?.workoutType?.trim() || '', accent: t.violet },
  ];
  let g = reportBrandMark(26, 22, 29);
  g += text(64, 38, tx.app.name, 16, { bold: true });
  g += text(26, 79, F.socialTitle, 38, { bold: true });
  g += text(26, 106, f.dmy(p.date), 17, { fill: t.amber });
  for (const [i, item] of items.entries()) {
    const x = i % 2 ? 276 : 26;
    const y = i < 2 ? 126 : 232;
    g += card(x, y, 238, 94);
    g += `<rect x="${x + 14}" y="${y + 16}" width="3" height="39" rx="1.5" fill="${item.accent}"/>`;
    g += text(x + 25, y + 27, item.label, 16, { bold: true });
    g += text(x + 25, y + 64, item.value, item.value.length > 12 ? 24 : 31, { bold: true });
    if (item.sub) {
      const sub = item.sub.length > 28 ? item.sub.slice(0, 27) + '…' : item.sub;
      g += text(x + 25, y + 83, sub, sub.length > 24 ? 11 : 13, { fill: t.muted });
    }
  }
  if (!p.withoutFood) {
  g += card(26, 341, 488, 91);
  const macros = [[F.proteins, e.protein], [R.fat, e.fat], [R.carbs, e.carbs]] as const;
  macros.forEach(([label, value], i) => {
    const x = 44 + 160 * i;
    if (i) g += `<path d="M${x - 12} 355v62" stroke="${t.line}"/>`;
    g += text(x, 369, label, 15, { fill: t.muted });
    g += text(x, 409, showNumber(value, tx.common.g), 26, { bold: true });
  });
  g += text(26, 482, R.wellbeing, 20, { bold: true });
  g += text(26 + (L.lang === 'ru' ? 169 : 124), 482, e.wellbeing != null ? `${e.wellbeing}/10` : '—', 22, { bold: true, fill: t.amber });
  }
  return { svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${W}" viewBox="0 0 ${W} ${W}"><rect width="${W}" height="${W}" fill="${t.bg}"/><g font-family="${REPORT_FONT}">${g}</g></svg>`, w: W, h: W };
}
