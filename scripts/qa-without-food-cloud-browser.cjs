// Two isolated browser sessions, local HTTP fixtures only. Every external request is intercepted.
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
  const browser=await chromium.launch({headless:true,
    ...(process.env.QA_CHROMIUM ? {executablePath:process.env.QA_CHROMIUM} : {})});
  try {
    for(const lang of ['ru','en']) {
      const user={id:'10000000-0000-0000-0000-000000000001',role:'authenticated',aud:'authenticated'};
      const date=new Date().toISOString().slice(0,10);
      let profile={lang,uiMode:lang==='ru'?'chill':'advanced',onboarded:true,birthDate:'1985-01-01',heightCm:170,sex:'m',goalWeightKg:70,notify:{diary:{on:true}}};
      const days={[date]:{weight:76,steps:6000,kcal:2100,photoMeals:[]}};
      let calls=0;
      const failures=[];
      const contexts=[];
      try {
        for(let i=0;i<2;i++){
          const context=await browser.newContext({viewport:{width:390,height:790},serviceWorkers:'block'});
          contexts.push(context);
          await context.route('**/*',async route=>{
            const req=route.request(), url=new URL(req.url());
            if(url.origin===origin) return route.continue();
            if(url.hostname!=='pnqeznuzxrzybanuhwnr.supabase.co') return route.abort();
            const headers={'access-control-allow-origin':'*','access-control-allow-headers':'*',
              'access-control-expose-headers':'Content-Range','content-range':'0-0/1'};
            let json=[];
            if(req.method()==='OPTIONS') return route.fulfill({status:204,headers});
            if(url.pathname==='/auth/v1/user') json=user;
            if(url.pathname.endsWith('/profiles')) {
              assert.equal(url.searchParams.get('id') ?? 'eq.'+user.id,'eq.'+user.id);
              if(req.method()==='POST') {
                const row=req.postDataJSON();
                assert.equal(row.id,user.id);
                assert.ok(!('trackingMode' in row.data) && !('trackingModeRevision' in row.data));
                const {trackingMode,trackingModeRevision}=profile;
                profile={...row.data,trackingMode,trackingModeRevision};
              } else {
                const row={data:structuredClone(profile),anomaly_keep:{}};
                json=req.headers().accept?.includes('vnd.pgrst.object') ? row : [row];
              }
            }
            if(url.pathname.endsWith('/day_entries')) json=Object.entries(days).map(([date,data])=>({date,data}));
            if(url.pathname.endsWith('/rpc/sync_diary_days')){
              const {p_owner,p_rows}=req.postDataJSON();
              assert.equal(p_owner,user.id);
              for(const r of p_rows){assert.deepEqual(r.prior,days[r.date]);days[r.date]=r.next;}
              json=structuredClone(days);
            }
            if(url.pathname.endsWith('/rpc/set_diary_tracking')){
              const {p_mode,p_expected_revision}=req.postDataJSON();
              calls++;
              if(p_expected_revision===(profile.trackingModeRevision??0)){
                profile={...profile,trackingMode:p_mode,trackingModeRevision:p_expected_revision+1};
                json=[{mode:p_mode,revision:profile.trackingModeRevision}];
              }
            }
            await route.fulfill({json,headers});
          });
          await context.addInitScript(({user,profile,days})=>{
            if(localStorage.getItem('balans_session')) return;
            const save=(k,v)=>localStorage.setItem(k,JSON.stringify(v));
            save('sb-pnqeznuzxrzybanuhwnr-auth-token',{user,access_token:'fake.eyJzdWIiOiJhIn0.fake',
              refresh_token:'fixture',expires_at:Math.floor(Date.now()/1000)+3600,token_type:'bearer'});
            save('balans_session',{mode:'cloud',userId:user.id,role:'client'});
            save('balans_data',{profile,days,keep:{},consent:{},refs:[],photoUsage:[],
              diaryCheckpoint:{scope:'cloud:'+user.id,pending:{days:[],profile:false,bases:{}}}});
          },{user,profile,days});
        }
        const setup=async ctx=>{
          const page=await ctx.newPage();
          page.setDefaultTimeout(11000);
          page.on('pageerror',e=>failures.push(e.message));
          await page.goto(origin);
          await page.getByTestId('tab-profile').click();
          if(!await page.getByTestId('trackingMode').isVisible()) await page.getByTestId('profileSection-goals').click();
          await page.getByTestId('trackingMode').waitFor();
          return page;
        };
        const [a,b]=await Promise.all(contexts.map(setup));
        const choose=(p,i)=>p.getByTestId('trackingMode').getByRole('button').nth(i);
        await choose(a,1).click();
        await a.waitForFunction(()=>JSON.parse(localStorage.balans_data).profile.trackingModeRevision===1);
        // B still has revision zero. A stale change may not overwrite the choice.
        await choose(b,1).click();
        await b.getByTestId('trackingStatus').getByText(/изменён в другой|changed in another/).waitFor();
        assert.equal(profile.trackingModeRevision,1);
        const goal=b.getByTestId('goal');
        const saved=b.waitForResponse(r=>r.request().method()==='POST' && r.url().includes('/profiles'));
        await goal.fill('69');
        await goal.press('Tab');
        await saved;
        assert.equal(profile.goalWeightKg,69);
        assert.equal(profile.trackingMode,'withoutFood');
        await b.getByTestId('tab-day').click();
        await b.getByTestId('weightOnlyProgress').waitFor();
        assert.equal(await b.getByTestId('dayWeightOnlyForecast').count(),0);
        await b.getByTestId('bodyTrendInfo').click();
        const chartHelp=b.getByText(lang==='ru' ? /Тренд показывает, как менялся вес/ : /The trend shows how your weight changed/);
        await chartHelp.waitFor();
        assert.doesNotMatch(await chartHelp.innerText(),/Ориентировочный срок появится|A rough date range/);
        await b.getByTestId('bodyTrendInfoClose').click();
        await chartHelp.waitFor({state:'hidden'});
        await b.getByTestId('tab-profile').click();
        if(!await b.getByTestId('openHelp').isVisible()) await b.getByTestId('profileSection-account').click();
        await b.getByTestId('openHelp').click();
        await b.getByTestId('faq-weight-only').click();
        await b.getByText(lang==='ru' ? /Срок достижения цели не рассчитывается/ : /This mode does not estimate a goal date/).waitFor();
        await b.getByTestId('helpBack').click();
        await b.getByTestId('tab-day').click();
        // Weight from B and old food share a diary row, even while food tracking is off.
        let weight=b.getByTestId('weight');
        if(lang==='ru'){
          await b.getByTestId('chill-weight').click();
          weight=b.getByTestId('chillWeightInput');
        }
        const written=b.waitForResponse(r=>r.url().includes('/rpc/sync_diary_days'));
        await weight.fill('75');
        await weight.press('Tab');
        if(lang==='ru') await b.getByTestId('chillSave').click();
        await written;
        assert.equal(days[date].weight,75);
        await b.getByTestId('tab-profile').click();
        if(!await choose(b,0).isVisible()) await b.getByTestId('profileSection-goals').click();
        await choose(b,0).click();
        await b.waitForFunction(()=>JSON.parse(localStorage.balans_data).profile.trackingModeRevision===2);
        assert.equal(calls,3);
        assert.equal(days[date].kcal,2100);
        assert.equal(days[date].steps,6000);
        await a.reload();
        await a.waitForFunction(()=>JSON.parse(localStorage.balans_data).profile.trackingModeRevision===2);
        assert.equal(await a.evaluate(d=>JSON.parse(localStorage.balans_data).days[d].weight,date),75);
        assert.deepEqual(failures,[]);
        console.log('PASS two cloud browser sessions (intercepted transport)',lang);
      } finally {await Promise.all(contexts.map(c=>c.close()));}
    }
  } finally {await browser.close();server.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
