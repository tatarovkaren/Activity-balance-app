import { describe, expect, it } from 'vitest';
import { brandedChartSvg } from './chartExport';
import { colorblind, DARK, LIGHT } from './palette';

const heading = { brand: 'Activity Balance', title: 'Вес <тренд>', period: '01.12.2026 – 05.12.2026' };
const ready = { from: '2026-12-01', to: '2026-12-05', cursor: '2026-12-05',
  fmt: { dm: (date: string) => date.slice(5), num: (n: number, fraction = 0) => n.toFixed(fraction) } };
const spec = { ...ready, series: [
  { label: 'вес', color: LIGHT.blue, dots: true, points: [{d:'2026-12-01',v:72},{d:'2026-12-05',v:71.6}] },
  { label: 'тренд', color: LIGHT.amber, dash: true, points: [{d:'2026-12-01',v:72},{d:'2026-12-05',v:71}] },
] };

describe('chart export branding', () => {
  it('uses the official mark and a portable dark chart with period and dashed trend', () => {
    const svg = brandedChartSvg(spec, LIGHT, heading);
    expect(svg).toContain('viewBox="125 270 774 484"');
    expect(svg).toContain('Activity Balance');
    expect(svg).toContain('Вес &lt;тренд&gt;');
    expect(svg).toContain(heading.period);
    expect(svg).toContain('fill="' + DARK.bg + '"');
    expect(svg).toContain('stroke="' + DARK.blue + '"');
    expect(svg).toContain('stroke="' + DARK.amber + '"');
    expect(svg).toContain('stroke-dasharray="4 3"');
    expect(svg).not.toContain('r="4.5"');
    expect(spec.series[0].color).toBe(LIGHT.blue);
  });
  it('keeps exported bars and unusual-day marks inside both plot edges', () => {
    const svg = brandedChartSvg({ ...spec, marks: [spec.from, spec.to],
      series: [{ ...spec.series[0], bars: true }] }, LIGHT, heading);
    for (const opacity of ['.75', '.55']) {
      const visible = [...svg.matchAll(/<rect x="([\d.]+)"[^>]+width="([\d.]+)"[^>]+opacity="([^"]+)"/g)]
        .filter(rect => rect[3] === opacity);
      expect(visible).toHaveLength(2);
      expect(Number(visible[0][1])).toBe(40);
      expect(Number(visible[1][1]) + Number(visible[1][2])).toBeCloseTo(710, 1);
    }
  });
  it('preserves color-accessible unusual day markers independently of the app theme', () => {
    const light = colorblind(LIGHT), dark = colorblind(DARK);
    const svg = brandedChartSvg({ ...spec, marks: ['2026-12-01'], markLabel: 'Необычный день', markColor: light.red }, light, heading);
    expect(svg).toContain('fill="' + dark.red + '" opacity=".75"');
    expect(svg).toContain('Необычный день');
  });
});

it('preserves body fat gap bridges and real dots in exports', () => {
  const svg = brandedChartSvg({ ...ready, to: '2026-12-20', series: [{
    label: 'body fat %', color: LIGHT.teal, dots: true, bridgeGaps: true, points: [{d:'2026-12-01',v:20},{d:'2026-12-20',v:19}],
  }] }, LIGHT, heading);
  expect(svg).toContain('stroke-dasharray="4 3" opacity=".7"');
  expect(svg.match(/r="2.2"/g)).toHaveLength(2);
  expect(svg).not.toContain('r="4.5"');
});
