import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { rolldown } from 'rolldown';

const port = Number(process.env.PHOTOLAB_PORT ?? 18741);
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('Invalid port');
const host = '127.0.0.1:' + port;
const origin = 'http://' + host;
const modelPort = Number(process.env.PHOTOLAB_MODEL_PORT ?? 18058);
if (!Number.isInteger(modelPort) || modelPort < 1024 || modelPort > 65535 || modelPort === port) throw new Error('Invalid model port');
const modelKey = process.env.PHOTOLAB_MODEL_KEY;
if (!modelKey || !/^[0-9a-f]{64}$/.test(modelKey)) throw new Error('Run with the local pilot launcher');
const runner = 'http://127.0.0.1:' + modelPort;
const maxBytes = 1_000_000;
const schema = { type: 'object', additionalProperties: false, required: ['items'],
  properties: { items: { type: 'array', maxItems: 8, items: { type: 'string', minLength: 1, maxLength: 64 } } } };
const bundle = await rolldown({ input: new URL('./client.ts', import.meta.url).pathname, platform: 'browser' });
const { output } = await bundle.generate({ format: 'es' });
await bundle.close();
const index = await readFile(new URL('./index.html', import.meta.url));
const css = await readFile(new URL('./style.css', import.meta.url));
let busy = false;
const json = (res, status, data) => {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
};
const prompt = 'Look at this single photo. List only the main foods that are visibly identifiable. Use a broad name if exact species or kind is uncertain. Ignore dishes, cutlery and background. Do not infer hidden ingredients, oil, sauces or seasonings. Do not guess weights, calories or nutrition. Return a JSON object with an items list of short English names.';
const server = createServer({ requestTimeout: 10000 }, async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'self'; style-src 'self'; img-src blob:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");
  if (req.headers.host !== host) return json(res, 403, { error: 'host' });
  if (req.method === 'GET') {
    const asset = req.url === '/' ? [index, 'text/html'] : req.url === '/style.css' ? [css, 'text/css'] :
      req.url === '/client.js' ? [output[0].code, 'text/javascript'] : null;
    if (!asset) return json(res, 404, { error: 'route' });
    res.writeHead(200, { 'Content-Type': asset[1] + '; charset=utf-8' });
    return res.end(asset[0]);
  }
  if (req.method !== 'POST' || req.url !== '/api/recognize') return json(res, 404, { error: 'route' });
  if (req.headers.origin !== origin || req.headers['sec-fetch-site'] !== 'same-origin') return json(res, 403, { error: 'origin' });
  if (req.headers['content-type'] !== 'image/jpeg') return json(res, 415, { error: 'format' });
  const length = Number(req.headers['content-length']);
  if (!Number.isInteger(length) || length < 4 || length > maxBytes) return json(res, 413, { error: 'size' });
  if (busy) return json(res, 409, { error: 'busy' });
  busy = true;
  const abort = new AbortController();
  res.on('close', () => abort.abort());
  try {
    const chunks = [];
    let bytes = 0;
    for await (const chunk of req) {
      bytes += chunk.length;
      if (bytes > length || bytes > maxBytes) throw new Error('size');
      chunks.push(chunk);
    }
    const photo = Buffer.concat(chunks);
    if (photo.length !== length || photo[0] !== 255 || photo[1] !== 216 || photo.at(-2) !== 255 || photo.at(-1) !== 217) {
      return json(res, 400, { error: 'invalid-jpeg' });
    }
    const response = await fetch(runner + '/v1/chat/completions', {
      method: 'POST', redirect: 'error', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + modelKey },
      signal: AbortSignal.any([AbortSignal.timeout(35000), abort.signal]),
      body: JSON.stringify({
        model: 'local', temperature: 0, max_tokens: 96, chat_template_kwargs: { enable_thinking: false },
        response_format: { type: 'json_schema', json_schema: { name: 'visible_foods', strict: true, schema } },
        messages: [{ role: 'user', content: [
          { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,' + photo.toString('base64') } },
          { type: 'text', text: prompt },
        ] }],
      }),
    });
    if (!response.ok) throw new Error('runner-response');
    const value = (await response.json()).choices?.[0];
    if (value?.finish_reason !== 'stop') throw new Error('unfinished');
    const { items } = JSON.parse(value.message.content);
    if (!Array.isArray(items) || items.length > 8 || items.some(item => typeof item !== 'string' || item.length > 64)) throw new Error('shape');
    if (!res.destroyed) json(res, 200, { items: [...new Set(items.map(item => item.trim()).filter(Boolean))] });
  } catch (error) {
    console.warn('Photo recognition unavailable:', error instanceof Error ? error.name + (['runner-response', 'unfinished', 'shape'].includes(error.message) ? ':' + error.message : '') : 'unknown');
    if (!res.destroyed) json(res, 503, { error: 'unavailable' });
  } finally {
    busy = false;
  }
});
server.listen(port, '127.0.0.1', () => console.log('PhotoLab pilot ready: ' + origin));
