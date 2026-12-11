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
  it('preserves color-accessible unusual day markers independently of the app theme', () => {
    const light = colorblind(LIGHT), dark = colorblind(DARK);
    const svg = brandedChartSvg({ ...spec, marks: ['2026-12-01'], markLabel: 'Необычный день', markColor: light.red }, light, heading);
    expect(svg).toContain('fill="' + dark.red + '" opacity=".75"');
    expect(svg).toContain('Необычный день');
  });
});
