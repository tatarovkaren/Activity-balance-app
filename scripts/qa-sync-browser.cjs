// Local-only browser acceptance smoke. No real accounts, credentials, or remote services.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { chromium } = require('playwright');
const dist = path.resolve(__dirname, '../dist');
const mime = {'.html':'text/html','.js':'application/javascript','.json':'application/json','.css':'text/css','.png':'image/png','.jpg':'image/jpeg','.svg':'image/svg+xml','.ttf':'font/ttf','.woff2':'font/woff2'};
async function main() {
  const server = http.createServer((req,res) => {
    const pathname = decodeURIComponent(new URL(req.url,'http://localhost').pathname);
    let file = path.resolve(dist,'.'+pathname);
    if (!file.startsWith(dist+path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) file=path.join(dist,'index.html');
    res.setHeader('Content-Type',mime[path.extname(file)]||'application/octet-stream');
    fs.createReadStream(file).pipe(res);
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const origin='http://127.0.0.1:'+server.address().port;
  const browser=await chromium.launch({headless:true});
  try {
    // Build a separate web export with EXPO_PUBLIC_SUPABASE_URL=https://fixture.supabase.co
    // and EXPO_PUBLIC_SUPABASE_ANON_KEY=synthetic-test-only. Routes never reach a real service.
    const date='2026-12-01';
    const user={id:'10000000-0000-0000-0000-000000000001',role:'authenticated',aud:'authenticated'};
    for (const lang of ['ru','en']) for (const mode of ['chill','advanced']) {
      const context=await browser.newContext({locale:lang==='ru'?'ru-RU':'en-GB',viewport:{width:360,height:740}});
      const page=await context.newPage();
      page.setDefaultTimeout(10000);
      const errors=[];
      page.on('pageerror',e=>errors.push(e.message));
      let remote={weight:78,steps:6000}, writes=0;
      await context.route('**/*',async route=>{
        const url=new URL(route.request().url());
        if(url.origin===origin) return route.continue();
        if(url.hostname!=='fixture.supabase.co') return route.abort();
        const headers={'access-control-allow-origin':'*','access-control-allow-headers':'*',
          'access-control-expose-headers':'Content-Range','content-range':'0-0/1'};
        let json=[];
        if(url.pathname==='/auth/v1/user') json=user;
        if(url.pathname.endsWith('/day_entries')) json=[{date,data:remote}];
        if(url.pathname.endsWith('/rpc/sync_diary_days')){
          const {p_owner,p_rows}=route.request().postDataJSON();
          assert.equal(p_owner,user.id);
          assert.deepEqual(p_rows[0].prior,remote);
          remote=p_rows[0].next;
          writes++;
          json={[date]:remote};
        }
        await route.fulfill({json,headers});
      });
      await page.addInitScript(({date,user,lang,mode})=>{
        const save=(k,v)=>localStorage.setItem(k,JSON.stringify(v));
        save('sb-fixture-auth-token',{user,access_token:'fake.eyJzdWIiOiJhIn0.fake',refresh_token:'fixture',
          expires_at:Math.floor(Date.now()/1000)+3600,token_type:'bearer'});
        save('balans_session',{mode:'cloud',userId:user.id,role:'client'});
        save('balans_data',{profile:{lang,uiMode:mode,onboarded:true},keep:{},consent:{},refs:[],photoUsage:[],
          days:{[date]:{weight:79,steps:3000,comment:'local'}},
          diaryCheckpoint:{scope:'cloud:'+user.id,pending:{days:[date],profile:false,bases:{[date]:{weight:80,steps:3000}}}}});
      },{date,user,lang,mode});
      try {
        await page.goto(origin);
        await page.getByTestId('diaryConflict').waitFor();
        assert.equal(writes,0);
        const local=mode==='chill';
        await page.getByTestId(local?'useDeviceDay':'useServerDay').click();
        await page.waitForFunction(()=>JSON.parse(localStorage.balans_data).diaryCheckpoint.pending.days.length===0);
        const actual=await page.evaluate(d=>JSON.parse(localStorage.balans_data).days[d],date);
        assert.deepEqual(remote,{weight:local?79:78,steps:6000,comment:'local'});
        assert.deepEqual(actual,remote);
        assert.equal(writes,1);
        assert.deepEqual(errors,[]);
        console.log('PASS',lang,mode);
      } catch(e) { console.error(errors); throw e; }
      finally {await context.close();}
    }
  } finally {await browser.close();server.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
