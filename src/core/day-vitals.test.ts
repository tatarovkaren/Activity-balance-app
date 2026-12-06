import { describe, expect, it } from 'vitest';
import { parseDayVital } from './day-vitals';

describe('shared Day weight and steps input', () => {
  it.each(['20', '400', '75,25', '75.25'])('accepts plausible weight %s', raw => {
    expect(parseDayVital('weight', raw, ',')).toEqual({ ok: true, value: Number(raw.replace(',', '.')) });
  });
  it.each(['19.999', '400.001', '999', '-75', '1e2', '75.2.3', 'abc', '-', ',', 'Infinity'])('rejects invalid weight %s instead of clearing or clamping', raw => {
    expect(parseDayVital('weight', raw, ',')).toEqual({ ok: false });
  });
  it.each([['0', ',', 0], ['200 000', ',', 200000], ['200,000', '.', 200000], ['7 532,5', ',', 7533], ['7,532.5', '.', 7533]] as const)('accepts steps %s (%s)', (raw, decimal, value) => {
    expect(parseDayVital('steps', raw, decimal)).toEqual({ ok: true, value });
  });
  it.each(['-1', '-0.1', '200000.1', '250000', '25-8', '1,23,4'])('rejects invalid steps %s', raw => {
    expect(parseDayVital('steps', raw, ',')).toEqual({ ok: false });
  });
  it('clears only a deliberately empty input, keeping zero steps as a recorded observation', () => {
    expect(parseDayVital('weight', '', ',')).toEqual({ ok: true, value: undefined });
    expect(parseDayVital('steps', ' ', ',')).toEqual({ ok: true, value: undefined });
    expect(parseDayVital('steps', '0', ',')).toEqual({ ok: true, value: 0 });
  });
});
