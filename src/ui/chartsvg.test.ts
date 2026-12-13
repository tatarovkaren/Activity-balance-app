import { describe, expect, it } from 'vitest';
import { chartSvg, nearestDate, seriesAt, valuesAt } from './chartsvg';
import { LIGHT } from './palette';

const weights = { label: 'вес', color: '#00f', dots: true, points: [{ d: '2026-11-01', v: 72 }, { d: '2026-11-05', v: 71.6 }] };
const trend = { label: 'тренд', color: '#fa0', dash: true, gapDays: 1e6, points: [{ d: '2026-11-01', v: 72 }, { d: '2026-11-11', v: 71 }] };
const spec = { width: 350, height: 180, from: '2026-11-01', to: '2026-11-11', series: [weights, trend] };

describe('ползунок графика', () => {
  it('выбирает ближайший день с данными', () => {
    // область построения 40…340 px, 10 дней по 30 px
    expect(nearestDate(spec, 40)).toBe('2026-11-01');
    expect(nearestDate(spec, 150)).toBe('2026-11-05');
    expect(nearestDate(spec, 330)).toBe('2026-11-11');
    expect(nearestDate({ ...spec, series: [] }, 100)).toBeNull();
  });
  it('линию тренда интерполирует, замеры — только точно', () => {
    expect(seriesAt(trend, '2026-11-06')).toBeCloseTo(71.5);
    expect(seriesAt(weights, '2026-11-03')).toBeNull();
    expect(valuesAt(spec, '2026-11-05').map((v) => [v.label, +v.v.toFixed(2)])).toEqual([['вес', 71.6], ['тренд', 71.6]]);
  });
  it('не тянет линию через большой пропуск', () => {
    const s = { label: 'ф', color: '#000', points: [{ d: '2026-11-01', v: 1 }, { d: '2026-11-20', v: 2 }] };
    expect(seriesAt(s, '2026-11-10')).toBeNull();
  });
});

describe('динамика веса и жира', () => {
  const fat = { label: '% жира', color: '#087', axis: 'right' as const, dash: true, dots: true, gapDays: 31,
    points: [{ d: '2026-11-01', v: 19 }, { d: '2026-11-05', v: 18.6 }] };
  const chart = { ...spec, width: 215, fontScale: 1.2, series: [weights, fat], yUnit: 'кг', yRightUnit: '%',
    fmt: { num: (v: number, n = 1) => v.toFixed(n), dm: (d: string) => d.slice(5) } };

  it('показывает две шкалы и строит линии независимо', () => {
    const svg = chartSvg(chart, LIGHT);
    expect(svg).toContain('>кг</text>');
    expect(svg).toContain('>%</text>');
    expect(svg).toContain('>72.0</text>');
    expect(svg).toContain('>19.0</text>');
    const paths = [...svg.matchAll(/<path d="([^"]+)" fill="none" stroke="(?:#00f|#087)"/g)];
    expect(paths).toHaveLength(2);
    expect(paths[0][1]).toBe(paths[1][1]); // equal change in separate scales, not a shared y axis
  });

  it.each([[1, 30], [1.2, 26]])('держит компактный сдвиг кривых при масштабе %s', (fontScale, expectedGap) => {
    const svg = chartSvg({ ...chart, height: 156, fontScale, separateAxes: true, cursor: '2026-11-05' }, LIGHT);
    const coords = [...svg.matchAll(/<path d="([^"]+)" fill="none" stroke="(?:#00f|#087)"/g)]
      .map(([, d]) => [...d.matchAll(/[ML]([\d.]+),([\d.]+)/g)].map(([, x, y]) => [Number(x), Number(y)]));
    expect(coords).toHaveLength(2);
    expect(coords[0].map(([x]) => x)).toEqual(coords[1].map(([x]) => x));
    for (let i = 0; i < coords[0].length; i++) expect(coords[1][i][1] - coords[0][i][1]).toBeCloseTo(expectedGap, 1);
    expect(svg.match(/r="4.5"/g)).toHaveLength(2);
    expect(nearestDate(chart, coords[0][1][0])).toBe('2026-11-05');
  });

  it('подписывает значения внутри графика и отличает пропущенный замер от нуля', () => {
    const both = chartSvg({ ...chart, inlineCursor: true, cursor: '2026-11-05' }, LIGHT);
    expect(both).toMatch(/paint-order="stroke"[^>]*>71\.6 кг<\/text>/);
    expect(both).toMatch(/paint-order="stroke"[^>]*>18\.6 %<\/text>/);
    const missing = chartSvg({ ...chart, inlineCursor: true, cursor: '2026-11-05',
      series: [weights, { ...fat, points: fat.points.slice(0, 1) }] }, LIGHT);
    expect(missing).toMatch(/paint-order="stroke"[^>]*>—<\/text>/);
  });

  it('сохраняет исходные значения и не подставляет замеры', () => {
    expect(valuesAt(chart, '2026-11-05').map(v => v.v)).toEqual([71.6, 18.6]);
    expect(valuesAt(chart, '2026-11-03')).toEqual([]);
    const withoutFat = chartSvg({ ...chart, series: [weights] }, LIGHT);
    expect(withoutFat).not.toContain('>%</text>');
  });
});

describe('пунктир между замерами процента жира', () => {
  const measured = [
    { d: '2026-11-02', v: 21 },
    { d: '2026-11-09', v: 20.5 },
    { d: '2026-11-20', v: 20 },
    { d: '2026-11-28', v: 19.5 },
  ];
  const fat = { label: '% жира', color: '#087', dots: true, gapDays: 7, bridgeGaps: true, points: measured };
  const chart = { ...spec, from: '2026-11-01', to: '2026-12-01', series: [fat],
    fmt: { num: (v: number, n = 1) => v.toFixed(n), dm: (d: string) => d.slice(5) } };
  it('соединяет длинные разрывы ровно до точек и не выходит за крайние замеры', () => {
    const svg = chartSvg(chart, LIGHT);
    const paths = [...svg.matchAll(/<path d="([^"]+)"[^>]*>/g)];
    const positions = paths.map(([, d]) => [...d.matchAll(/[ML]([\d.]+),/g)].map(([, x]) => +x));
    expect(paths).toHaveLength(2);
    expect(paths[0][0]).toContain('stroke-dasharray="4 3"');
    expect(paths[1][0]).not.toContain('stroke-dasharray');
    expect(positions).toEqual([[120, 230, 230, 310], [50, 120, 230, 310]]);
    expect(svg.match(/r="2.2"/g)).toHaveLength(4);
    expect(valuesAt(chart, '2026-11-15')).toEqual([]);
    expect(valuesAt(chart, '2026-11-20')[0].v).toBe(20);
    expect(seriesAt({ ...fat, dots: false }, '2026-11-05')).toBeNull();
    expect(nearestDate(chart, 180)).toBe('2026-11-20');
  });
  it('оставляет одиночный замер точкой и не меняет серии без включённого пунктира', () => {
    const single = chartSvg({ ...chart, series: [{ ...fat, points: measured.slice(0, 1) }] }, LIGHT);
    expect(single).not.toContain('stroke-dasharray');
    expect(single.match(/r="2.2"/g)).toHaveLength(1);
    expect(chartSvg({ ...chart, series: [{ ...fat, bridgeGaps: false }] }, LIGHT)).not.toContain('stroke-dasharray');
  });
});
