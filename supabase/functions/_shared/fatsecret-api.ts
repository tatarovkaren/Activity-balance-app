const authBase = 'https://authentication.fatsecret.com/oauth';
const apiUrl = 'https://platform.fatsecret.com/rest/server.api';
const encode = (value: string) => encodeURIComponent(value).replace(/[!'()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase());
type Pair = { token: string; secret: string };
type Consumer = { key: string; secret: string };

async function signedRequest(method: 'GET' | 'POST', url: string, fields: Record<string, string>, consumer: Consumer, pair?: Pair, fetcher = fetch) {
  const params: Record<string, string> = {
    ...fields,
    oauth_consumer_key: consumer.key,
    ...(pair ? { oauth_token: pair.token } : {}),
    oauth_nonce: crypto.randomUUID().replace(/-/g, ''),
    oauth_timestamp: String(Math.floor(Date.now() / 1000)),
    oauth_signature_method: 'HMAC-SHA1',
    oauth_version: '1.0',
  };
  const normalized = Object.entries(params).map(([key, value]) => [encode(key), encode(value)])
    .sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([key, value]) => key + '=' + value).join('&');
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', encoder.encode(encode(consumer.secret) + '&' + encode(pair?.secret ?? '')), { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
  const base = method + '&' + encode(url) + '&' + encode(normalized);
  params.oauth_signature = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(base)))));
  const query = new URLSearchParams(params);
  const response = await fetcher(method === 'GET' ? url + '?' + query : url, {
    method,
    ...(method === 'POST' ? { body: query } : {}),
    redirect: 'error',
    cache: 'no-store',
    signal: AbortSignal.timeout(9000),
  });
  if (!response.ok) throw new Error('provider_error');
  const raw = await response.text();
  if (raw.length > 100000) throw new Error('provider_error');
  return raw;
}

function parsePair(raw: string): Pair {
  const fields = new URLSearchParams(raw);
  const token = fields.get('oauth_token');
  const secret = fields.get('oauth_token_secret');
  if (!token || !secret || token.length > 512 || secret.length > 512) throw new Error('provider_error');
  return { token, secret };
}

export async function requestFatSecretAuthorization(callback: string, consumer: Consumer) {
  const pair = parsePair(await signedRequest('POST', authBase + '/request_token', { oauth_callback: callback }, consumer));
  return { pair, authorize: authBase + '/authorize?oauth_token=' + encode(pair.token) };
}

export async function exchangeFatSecretAuthorization(verifier: string, pair: Pair, consumer: Consumer) {
  return parsePair(await signedRequest('GET', authBase + '/access_token', { oauth_verifier: verifier }, consumer, pair));
}

export async function readFatSecretMonth(pair: Pair, month: string, consumer: Consumer, fetcher = fetch) {
  const fields = { method: 'food_entries.get_month.v2', format: 'json', date: String(Date.parse(month + '-01T00:00:00Z') / 86400000) };
  const data = JSON.parse(await signedRequest('GET', apiUrl, fields, consumer, pair, fetcher));
  const code = String(data?.error?.code ?? '');
  if (code === '9') throw new Error('authorization_expired');
  if (code === '11' || code === '12') throw new Error('rate_limited');
  if (!data || data.error || data.errors || !data.month) throw new Error('provider_error');
  return data;
}
