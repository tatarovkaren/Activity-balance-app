import {describe,it,expect,vi} from 'vitest';
import {normalizeFatSecretMonth} from '../../supabase/functions/_shared/fatsecret-normalize';
import { readFatSecretMonth } from '../../supabase/functions/_shared/fatsecret-api';
import { fatSecretPeriod } from '../../supabase/functions/_shared/fatsecret-period';
const date_int=String(Date.parse('2025-01-01')/86400000);
const row={date_int,calories:'1200',protein:'100',fat:'40',carbohydrate:'110'};
describe('FatSecret normalization',()=>{
 it('normalizes numeric strings',()=>expect(normalizeFatSecretMonth({month:{day:row}},'2025-01').days).toEqual([{date:'2025-01-01',kcal:1200,protein:100,fat:40,carbs:110}]));
 it('keeps missing distinct from zero',()=>{
  expect(normalizeFatSecretMonth({month:{day:{...row,fat:null}}},'2025-01')).toEqual({days:[],incompleteDates:['2025-01-01']});
  expect(normalizeFatSecretMonth({month:{day:{...row,fat:'0'}}},'2025-01').days[0].fat).toBe(0);
 });
 it('rejects duplicates and out-of-month records',()=>{
  expect(()=>normalizeFatSecretMonth({month:{day:[row,row]}},'2025-01')).toThrow();
  expect(()=>normalizeFatSecretMonth({month:{day:row}},'2025-02')).toThrow();
 });
 it('rejects malformed nutrition and API errors',()=>{
  expect(()=>normalizeFatSecretMonth({month:{day:{...row,fat:'bad'}}},'2025-01')).toThrow();
  expect(()=>normalizeFatSecretMonth({error:{code:1}},'2025-01')).toThrow();
 });
});

describe('FatSecret monthly API', () => {
  it('signs a read for the first day of the requested month', async () => {
    const fetcher = vi.fn(async (_input: URL | RequestInfo, _init?: RequestInit) =>
      Response.json({ month: { day: [] } }));
    await readFatSecretMonth({ token: 'test-token', secret: 'test-secret' }, '2025-01',
      { key: 'test-key', secret: 'consumer-secret' }, fetcher);
    const [input, init] = fetcher.mock.calls[0];
    const url = new URL(String(input));
    expect(url.searchParams.get('method')).toBe('food_entries.get_month.v2');
    expect(url.searchParams.get('date')).toBe(String(Date.UTC(2025, 0, 1) / 86400000));
    expect(url.searchParams.has('oauth_signature')).toBe(true);
    expect(init?.cache).toBe('no-store');
  });

  it.each([[9, 'authorization_expired'], ['11', 'rate_limited'], [12, 'rate_limited']])(
    'maps provider code %s without exposing the provider message', async (code, expected) => {
      const fetcher = vi.fn(async () => Response.json({ error: { code, message: 'private details' } }));
      await expect(readFatSecretMonth({ token: 'test-token', secret: 'test-secret' }, '2025-01',
        { key: 'test-key', secret: 'consumer-secret' }, fetcher)).rejects.toThrow(expected);
    },
  );
});

describe('FatSecret import period', () => {
  it('includes every month touched by the requested dates', () => {
    expect(fatSecretPeriod('2026-01-31', '2026-05-03', '2026-05-03').months)
      .toEqual(['2026-01', '2026-02', '2026-03', '2026-04', '2026-05']);
  });

  it.each([
    ['2026-02-30', '2026-03-03'],
    ['2026-03-04', '2026-03-03'],
    ['2026-03-04', '2026-05-04'],
    ['2026-01-30', '2026-05-03'],
  ])('rejects invalid or out-of-range dates %s to %s', (from, to) => {
    expect(() => fatSecretPeriod(from, to, '2026-05-03')).toThrow('invalid_period');
  });
});
