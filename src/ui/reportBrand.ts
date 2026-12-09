// The speedometer glyph from assets/icon-source.svg, without its app-icon tile.
export function reportBrandMark(x: number, y: number, width: number): string {
  return `<svg x="${x}" y="${y}" width="${width}" height="${width * 0.64}" viewBox="125 270 774 484" aria-hidden="true"><g transform="translate(512 515.3) scale(1.1)"><g fill="none" stroke-width="84" stroke-linecap="round" transform="translate(0 128)"><path d="M-301 0 A301 301 0 0 1 -200 -225" stroke="#F0A93B"/><path d="M-100 -284 A301 301 0 0 1 100 -284" stroke="#3ECF7E"/><path d="M200 -225 A301 301 0 0 1 301 0" stroke="#4FA8E8"/></g><path d="M0 -132 L44 88 L-44 88 Z" fill="#ECF2F7" stroke="#ECF2F7" stroke-width="24" stroke-linejoin="round"/><circle cx="0" cy="138" r="49" fill="none" stroke="#ECF2F7" stroke-width="42"/></g></svg>`;
}

export const REPORT_FONT = 'Inter, -apple-system, &quot;Segoe UI&quot;, Roboto, Arial, sans-serif';

export const escapeReportText = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
