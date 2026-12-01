import { createClient } from 'npm:@supabase/supabase-js@2.119.0';
import { exchangeFatSecretAuthorization, readFatSecretMonth, requestFatSecretAuthorization } from '../_shared/fatsecret-api.ts';
import { requireFatSecretUser } from '../_shared/fatsecret-auth.ts';
import { decryptPair, encryptPair } from '../_shared/fatsecret-crypto.ts';
import { normalizeFatSecretMonth } from '../_shared/fatsecret-normalize.ts';
import { fatSecretPeriod } from '../_shared/fatsecret-period.ts';

declare const Deno: { env: { get(key: string): string | undefined }; serve(fn: (req: Request) => Promise<Response>): void };
const PREVIEW = 'https://pnqeznuzxrzybanuhwnr.supabase.co';
const PRODUCTION = 'https://zhrerdjqmjvdkqtkfend.supabase.co';
const PRODUCTION_ORIGIN = 'https://activity-balance-app.vercel.app';
const tokenHash = async (token: string) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token)))]
  .map(value => value.toString(16).padStart(2, '0')).join('');

Deno.serve(async req => {
  const origin = Deno.env.get('FATSECRET_APP_ORIGIN');
  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const allowed = supabaseUrl === PREVIEW
    ? origin !== PRODUCTION_ORIGIN
    : supabaseUrl === PRODUCTION && origin === PRODUCTION_ORIGIN;
  if (!origin || !supabaseUrl || !allowed || req.headers.get('Origin') !== origin) {
    return new Response(null, { status: 403 });
  }
  const cors = {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Headers': 'authorization, content-type, apikey, x-client-info',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Cache-Control': 'no-store',
    'Content-Type': 'application/json',
    'Vary': 'Origin',
  };
  const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: cors });
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'POST') return reply({ error: 'method' }, 405);
  const admin = createClient(supabaseUrl, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  let userId: string;
  try {
    userId = await requireFatSecretUser(req, token => admin.auth.getUser(token));
  } catch {
    return reply({ error: 'unauthorized' }, 401);
  }
  const consumer = { key: Deno.env.get('FATSECRET_CONSUMER_KEY') ?? '', secret: Deno.env.get('FATSECRET_CONSUMER_SECRET') ?? '' };
  const encryptionKey = Deno.env.get('FATSECRET_ENCRYPTION_KEY') ?? '';
  const configured = Boolean(consumer.key && consumer.secret && /^[0-9a-f]{64}$/i.test(encryptionKey));
  const run = async (action: string, value?: string, hash?: string, lock?: string) => {
    const { data, error } = await admin.rpc('fatsecret_manual_connection', {
      p_user: userId, p_action: action, p_value: value ?? null, p_hash: hash ?? null, p_lock: lock ?? null,
    });
    if (error) throw new Error('storage_error');
    return data as string | null;
  };

  try {
    const raw = await req.text();
    if (raw.length > 2500) return reply({ error: 'invalid_request' }, 400);
    const body = JSON.parse(raw);
    switch (body?.action) {
      case 'status':
        return reply({ configured, connected: await run('status') === 'connected' });
      case 'disconnect':
        await run('disconnect');
        return reply({ connected: false });
      case 'start': {
        if (!configured) return reply({ error: 'not_configured' }, 503);
        const lock = crypto.randomUUID();
        if (!await run('reserve_start', undefined, undefined, lock)) return reply({ error: 'rate_limited' }, 429);
        const { pair, authorize } = await requestFatSecretAuthorization(origin + '/fatsecret/callback', consumer);
        const hash = await tokenHash(pair.token);
        if (!await run('start', await encryptPair(pair, userId, 'pending', encryptionKey), hash, lock)) {
          return reply({ error: 'authorization_expired' }, 409);
        }
        return reply({ authorize });
      }
      case 'complete': {
        if (!configured) return reply({ error: 'not_configured' }, 503);
        if (typeof body.token !== 'string' || !body.token || body.token.length > 512 ||
            typeof body.verifier !== 'string' || !/^[A-Za-z0-9_-]{1,256}$/.test(body.verifier)) {
          return reply({ error: 'authorization_expired' }, 400);
        }
        const hash = await tokenHash(body.token);
        const pending = await run('consume', undefined, hash);
        if (!pending) return reply({ error: 'authorization_expired' }, 409);
        const requestPair = await decryptPair(pending, userId, 'pending', encryptionKey);
        const access = await exchangeFatSecretAuthorization(body.verifier, requestPair, consumer);
        if (!await run('connect', await encryptPair(access, userId, 'access', encryptionKey), hash)) {
          return reply({ error: 'authorization_expired' }, 409);
        }
        return reply({ connected: true });
      }
      case 'preview': {
        if (!configured) return reply({ error: 'not_configured' }, 503);
        const { from, to, months } = fatSecretPeriod(body.from, body.to, new Date().toISOString().slice(0, 10));
        const encrypted = await run('read');
        if (!encrypted) return reply({ error: 'not_connected' }, 409);
        if (encrypted === 'rate_limited') return reply({ error: 'rate_limited' }, 429);
        const access = await decryptPair(encrypted, userId, 'access', encryptionKey);
        const summaries = [];
        try {
          for (const month of months) {
            summaries.push(normalizeFatSecretMonth(await readFatSecretMonth(access, month, consumer), month));
          }
        } catch (error) {
          if (error instanceof Error && error.message === 'authorization_expired') {
            await run('expire_access', encrypted);
            return reply({ error: 'authorization_expired' }, 409);
          }
          throw error;
        }
        const inPeriod = (date: string) => date >= from && date <= to;
        return reply({
          days: summaries.flatMap(x => x.days).filter(x => inPeriod(x.date)),
          incompleteCount: summaries.flatMap(x => x.incompleteDates).filter(inPeriod).length,
        });
      }
      default:
        return reply({ error: 'invalid_request' }, 400);
    }
  } catch (e) {
    if (e instanceof SyntaxError) return reply({ error: 'invalid_request' }, 400);
    if (e instanceof Error && e.message === 'invalid_period') return reply({ error: 'invalid_period' }, 400);
    if (e instanceof Error && e.message === 'rate_limited') return reply({ error: 'rate_limited' }, 429);
    return reply({ error: 'provider_error' }, 502);
  }
});
