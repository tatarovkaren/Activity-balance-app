// Isolated PhotoLab regression: synthetic inputs, local fake model, no diary or external requests.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { execFileSync, spawn } from 'node:child_process';
import { mkdtemp, readFile, writeFile, cp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { once } from 'node:events';
import { rolldown } from 'rolldown';

const temp = await mkdtemp(join(tmpdir(), 'ab-photolab-diag-'));
const key = '0'.repeat(64);
const pass = '0123456789abcdef01234567';
const digest = Buffer.from('photolab:' + pass).toString('base64');
const headers = { Authorization: 'Basic ' + digest, Origin: 'https://preview.test',
  'Sec-Fetch-Site': 'same-origin', 'Content-Type': 'image/jpeg' };
const jpeg = Buffer.from([255, 216, 255, 217]); // Server envelope test, fake model does not decode.
let behavior = 'ok', modelAborts = 0;
const fake = createServer(async (req, res) => {
  try {
    for await (const chunk of req) { void chunk; } // Drain without persisting the synthetic input.
    assert.equal(req.headers.authorization, 'Bearer ' + key);
    if (behavior === 'slow') {
      res.on('close', () => { if (!res.writableFinished) modelAborts++; });
      return;
    }
    const items = behavior === 'empty' ? [] : ['rice', 'meat'];
    const finish_reason = behavior === 'unfinished' ? 'length' : 'stop';
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ choices: [{ finish_reason, message: { content: JSON.stringify({ items }) } }] }));
  } catch {
    res.writeHead(500); res.end();
  }
});
let app, log = '';
try {
  const source = await readFile(new URL('./server.mjs', import.meta.url), 'utf8');
  const ui = await readFile(new URL('./client.ts', import.meta.url), 'utf8');
  const modelMs = Number(source.match(/AbortSignal\.timeout\((\d+)\)/)?.[1]);
  const browserMs = Number(ui.match(/AbortSignal\.timeout\((\d+)\)/)?.[1]);
  assert.equal(modelMs,50000);
  assert.equal(browserMs,65000);
  assert.ok(browserMs > modelMs + Number(source.match(/requestTimeout: (\d+)/)?.[1]));
  const bundle = await rolldown({ input: new URL('./client.ts', import.meta.url).pathname, platform:'browser' });
  try { await bundle.write({ file: join(temp,'client.js'), format:'es', minify:true }); }
  finally { await bundle.close(); }
  for (const name of ['index.html','style.css']) await cp(new URL('./'+name, import.meta.url),join(temp,name));
  // The real timeout values were asserted above. Accelerate only this temporary copy.
  await writeFile(join(temp,'server.mjs'), source.replace('AbortSignal.timeout(50000)','AbortSignal.timeout(175)'));
  execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=preview.test',
    '-addext','subjectAltName=DNS:preview.test','-keyout',join(temp,'key.pem'),'-out',join(temp,'cert.pem')],{stdio:'ignore'});
  fake.listen(0,'127.0.0.1'); await once(fake,'listening');
  const probe = createServer(); probe.listen(0,'127.0.0.1'); await once(probe,'listening');
  const port = probe.address().port; await new Promise(resolve=>probe.close(resolve));
  app = spawn(process.execPath,[join(temp,'server.mjs')],{env:{...process.env,
    PHOTOLAB_PORT:String(port), PHOTOLAB_MODEL_PORT:String(fake.address().port), PHOTOLAB_MODEL_KEY:key,
    PHOTOLAB_PUBLIC_NAME:'preview.test', PHOTOLAB_PREVIEW_PASS:pass,
    PHOTOLAB_TLS_KEY:join(temp,'key.pem'), PHOTOLAB_TLS_CERT:join(temp,'cert.pem') }});
  app.stderr.on('data',c=>{log+=c;});
  await Promise.race([
    new Promise((resolve,reject) => {app.once('exit',c=>reject(new Error('Preview exited: '+c+' '+log))); app.stdout.on('data',d=>{if(String(d).includes('pilot ready'))resolve();});}),
    new Promise((_,reject)=>setTimeout(()=>reject(new Error('Preview startup timeout: '+log)),4000).unref()),
  ]);
  const call = (route, extra = [], body) => {
    const args=['--silent','--show-error','--noproxy','*','--max-time','4','--cacert',join(temp,'cert.pem'),
      '--connect-to','preview.test:443:127.0.0.1:'+port,'-w','\n%{http_code}','https://preview.test'+route,...extra];
    if (body) args.push('--data-binary','@-');
    return new Promise((resolve,reject)=>{
      const p=spawn('curl',args); let out='', err='';
      p.stdout.on('data',c=>{out+=c;});p.stderr.on('data',c=>{err+=c;});
      p.once('error',reject);p.once('close',code=>{if(code) return reject(new Error(err));
        const i=out.lastIndexOf('\n');resolve([Number(out.slice(i+1)),out.slice(0,i)]);});
      p.stdin.end(body);
    });
  };
  const post = async (extra = {}) => {
    const p=await call('/api/recognize',Object.entries({...headers,...extra}).flatMap(([k,v])=>['-H',k+': '+v]),jpeg);
    return [p[0],JSON.parse(p[1])];
  };
  assert.equal((await call('/'))[0],401);
  assert.equal((await call('/', ['-H','Authorization: Basic '+digest]))[0],200);
  assert.equal((await call('/client.js',['-H','Authorization: Basic '+digest]))[0],200);
  assert.equal((await post({ Origin:'https://other.test' }))[0],403);
  assert.equal((await post({ 'Content-Type':'image/png' }))[0],415);
  assert.deepEqual(await post(),[200,{items:['rice','meat']}]);
  behavior='empty'; assert.deepEqual(await post(),[200,{items:[]}]);
  behavior='unfinished'; assert.deepEqual(await post(),[503,{error:'unfinished'}]);
  behavior='slow'; assert.deepEqual(await post(),[504,{error:'model-timeout'}]);
  assert.match(log,/"code":"model-timeout"/);
  await new Promise(resolve=>setTimeout(resolve,25));
  assert.ok(modelAborts > 0,'The timed-out request must release the model slot');
  behavior='ok'; assert.deepEqual(await post(),[200,{items:['rice','meat']}]);
  assert.doesNotMatch(log,/image_url|data:image|Bearer|photolab:|\"items\"/);
  console.log('PhotoLab diagnostics: valid TLS and auth, upload/origin checks, success/empty/unfinished/timeout, recovery and log privacy passed.');
} finally {
  if (app && app.exitCode === null) {app.kill();await once(app,'exit').catch(()=>{});}
  fake.closeAllConnections();
  if (fake.listening) await new Promise(resolve=>fake.close(resolve));
  await rm(temp,{recursive:true,force:true});
}
