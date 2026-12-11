import { chartSvg, type ChartSpec } from './chartsvg';
import { colorblind, DARK, type Palette } from './palette';
import { escapeReportText, reportBrandMark, REPORT_FONT } from './reportBrand';

export const CHART_EXPORT_W = 768;
export const CHART_EXPORT_H = 410;
const seriesColors = ['blue', 'green', 'amber', 'red', 'teal', 'violet', 'muted', 'progress', 'warn'] as const;

/** PNG and PDF share the branded SVG; the live chart's theme and cursor stay untouched. */
export function brandedChartSvg(spec: Omit<ChartSpec, 'width' | 'height'>, source: Palette,
  heading: { brand: string; title: string; period: string }): string {
  const palette = source.cb ? colorblind(DARK) : DARK;
  const paletteColor = (color: string) => {
    const key = seriesColors.find(k => source[k].toLowerCase() === color.toLowerCase());
    return key ? palette[key] : color;
  };
  const chart = chartSvg({
    ...spec, width: CHART_EXPORT_W - 48, height: 276, cursor: undefined, fontScale: 1, trimEdgeBars: true,
    markColor: spec.markColor ? paletteColor(spec.markColor) : palette.red,
    series: spec.series.map(s => ({ ...s, color: paletteColor(s.color) })),
  }, palette);
  const esc = escapeReportText;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${CHART_EXPORT_W}" height="${CHART_EXPORT_H}" viewBox="0 0 ${CHART_EXPORT_W} ${CHART_EXPORT_H}"><title>${esc(heading.title)}</title>`
    + `<rect width="${CHART_EXPORT_W}" height="${CHART_EXPORT_H}" fill="${palette.bg}"/>`
    + reportBrandMark(24, 20, 28)
    + `<g font-family="${REPORT_FONT}"><text x="61" y="35" font-size="15" font-weight="700" fill="${palette.text}">${esc(heading.brand)}</text>`
    + `<text x="24" y="71" font-size="25" font-weight="700" fill="${palette.text}">${esc(heading.title)}</text>`
    + `<text x="24" y="95" font-size="13" fill="${palette.amber}">${esc(heading.period)}</text></g>`
    + `<rect x="16" y="110" width="736" height="284" rx="12" fill="${palette.card}" stroke="${palette.cardBorder}"/>`
    + `<g transform="translate(24 112)">${chart}</g></svg>`;
}
