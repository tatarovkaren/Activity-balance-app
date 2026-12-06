export type DayVital = 'weight' | 'steps';
type VitalResult = { ok: true; value: number | undefined } | { ok: false };

const LIMITS = { weight: [20, 400, 2], steps: [0, 200000, 0] } as const;

/** Validate the complete input before rounding or changing the saved day. */
export function parseDayVital(field: DayVital, text: string, decimal: string): VitalResult {
  let raw = text.replace(/\s/g, '');
  if (raw === '') return { ok: true, value: undefined };
  // Match the number field's locale conventions, but do not accept a numeric prefix of malformed input.
  if ((decimal === '.' || raw.includes('.')) && /^-?\d{1,3}(,\d{3})+(\.\d*)?$/.test(raw)) raw = raw.replace(/,/g, '');
  raw = raw.replace(',', '.');
  if (!/^-?(\d+(\.\d*)?|\.\d+)$/.test(raw)) return { ok: false };
  const value = Number(raw);
  const [min, max, digits] = LIMITS[field];
  if (!Number.isFinite(value) || value < min || value > max) return { ok: false };
  const factor = 10 ** digits;
  return { ok: true, value: Math.round(value * factor) / factor || 0 };
}
