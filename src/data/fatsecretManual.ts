import { todayISO, type ISODate } from '../core/dates';
import { Platform } from 'react-native';
import type { FatSecretDay } from '../core/fatsecretSync';
import type { DayEntry } from '../core/types';
import { supabase } from './cloud';

const PREVIEW_URL = 'https://pnqeznuzxrzybanuhwnr.supabase.co';
const PRODUCTION_URL = 'https://zhrerdjqmjvdkqtkfend.supabase.co';
const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL?.replace(/\/$/, '');
export const fatSecretAvailable = () => Platform.OS === 'web' &&
  process.env.EXPO_PUBLIC_FATSECRET_MANUAL === '1' &&
  (SUPABASE_URL === PREVIEW_URL || SUPABASE_URL === PRODUCTION_URL);

export type FatSecretCallback = { token: string; verifier: string; date?: ISODate; source?: 'profile' };

export function readFatSecretCallback(): FatSecretCallback | null {
  if (!fatSecretAvailable() || typeof window === 'undefined') return null;
  const { pathname, search } = window.location;
  if (pathname !== '/fatsecret/callback') return null;
  const params = new URLSearchParams(search);
  const storedDate = window.sessionStorage.getItem('fatsecretDate');
  const date = storedDate && /^\d{4}-\d{2}-\d{2}$/.test(storedDate) ? storedDate
    : window.sessionStorage.getItem('fatsecretToday') === '1' ? todayISO() : undefined;
  const source = window.sessionStorage.getItem('fatsecretSource') === 'profile' ? 'profile' : undefined;
  return { token: params.get('oauth_token') || '', verifier: params.get('oauth_verifier') || '', date: source ? undefined : date, source };
}

export function clearFatSecretCallback() {
  if (!fatSecretAvailable()) return;
  window.sessionStorage.removeItem('fatsecretToday');
  window.sessionStorage.removeItem('fatsecretDate');
  window.sessionStorage.removeItem('fatsecretSource');
  const location = new URL(window.location.href);
  location.pathname = '/';
  location.search = '';
  window.history.replaceState(null, '', location);
}

async function ownerRequest<T>(owner: string, path: string, body: object): Promise<T> {
  const sb = supabase();
  if (!fatSecretAvailable() || !sb) throw new Error('not_configured');
  const { data, error } = await sb.auth.getSession();
  if (error || !data.session || data.session.user.id !== owner || data.session.user.is_anonymous) throw new Error('unauthorized');
  const response = await fetch(SUPABASE_URL + path, {
    method: 'POST',
    headers: {
      apikey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '',
      Authorization: 'Bearer ' + data.session.access_token,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(55000),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(typeof result?.error === 'string' ? result.error : 'request_failed');
  return result as T;
}

export function callFatSecret<T>(owner: string, action: string, body = {}) {
  return ownerRequest<T>(owner, '/functions/v1/fatsecret-manual', { ...body, action });
}

export function commitFatSecretDays(owner: string, rows: readonly FatSecretDay[]) {
  return ownerRequest<{ imported: { date: string; data: DayEntry }[]; skipped: string[] }>(owner, '/rest/v1/rpc/fatsecret_import_manual', { p_rows: rows });
}

export function refreshFatSecretDay(owner: string, incoming: FatSecretDay, expected: DayEntry) {
  return ownerRequest<DayEntry | null>(owner, '/rest/v1/rpc/fatsecret_refresh_day', {
    p_date: incoming.date, p_incoming: incoming, p_expected: expected,
  });
}

export function clearFatSecretDay(owner: string, date: string, entry: DayEntry) {
  return ownerRequest<boolean>(owner, '/rest/v1/rpc/fatsecret_clear_day', { p_date: date, p_expected: entry });
}
