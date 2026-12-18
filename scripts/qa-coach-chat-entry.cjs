// Run with a build configured for https://ab-qa.supabase.co and coach stream enabled.
// All network is intercepted except the local static server. No real accounts or tokens.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { chromium } = require('playwright');
const dist = path.resolve(__dirname, '../dist');
const client = '11111111-1111-4111-8111-111111111111';
const coach = '22222222-2222-4222-8222-222222222222';
const notice = '33333333-3333-4333-8333-333333333333';
const report = '2026-12-14';
const linked = '2026-12-01T10:00:00Z';
const provider = 'https://ab-qa.supabase.co';
const message = 'QA: synthetic coach comment';
const mime = {'.html':'text/html','.js':'application/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml'};
async function main() {
  const server = http.createServer((req, res) => {
    const file = path.resolve(dist,'.'+new URL(req.url,'http://localhost').pathname);
    const asset = file.startsWith(dist+path.sep) && fs.existsSync(file) && fs.statSync(file).isFile() ? file : path.join(dist,'index.html');
    res.setHeader('Content-Type', mime[path.extname(asset)] || 'application/octet-stream');
    fs.createReadStream(asset).pipe(res);
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const origin='http://127.0.0.1:'+server.address().port;
  let browser;
  try {
    browser=await chromium.launch();
    for(const [lang,uiMode,hasLink,viaNotice,hasArchive] of [
      ['ru','advanced',true,false], ['en','chill',true,true], ['ru','advanced',false,false], ['en','chill',false,false,true], ['ru','advanced',false,false,true],
    ]) {
      const context=await browser.newContext({viewport:{width:390,height:700},serviceWorkers:'block'});
      try {
        let diaryReads=0, pairReads=0, streamReads=0, writes=0, archiveFails=hasLink;
        const user={id:client,aud:'authenticated',email:'synthetic@example.test',app_metadata:{},user_metadata:{},created_at:linked};
        await context.addInitScript(({client,user,lang,uiMode})=>{
          localStorage.setItem('sb-ab-qa-auth-token',JSON.stringify({access_token:'synthetic',refresh_token:'synthetic',expires_at:Math.floor(Date.now()/1000)+3600,user}));
          localStorage.setItem('balans_session',JSON.stringify({mode:'cloud',userId:client,role:'client'}));
          localStorage.setItem('balans_data',JSON.stringify({profile:{onboarded:true,lang,uiMode},days:{},keep:{},
            diaryCheckpoint:{scope:'cloud:'+client,pending:{days:[],profile:false}}}));
        },{client,user,lang,uiMode});
        await context.route('**/*',async route=>{
          const req=route.request(), url=new URL(req.url()), key=url.pathname.split('/').at(-1);
          if(url.origin===origin) return route.continue();
          if(url.origin!==provider) return route.abort();
          const send=(json,status=200)=>route.fulfill({status,json,headers:{'access-control-allow-origin':'*'}});
          if(req.method()==='OPTIONS') return route.fulfill({status:204,headers:{
            'access-control-allow-origin':'*','access-control-allow-methods':'GET,POST,OPTIONS',
            'access-control-allow-headers':req.headers()['access-control-request-headers']||'*'}});
          if(key==='user') return send(user);
          if(key==='profiles') return send({data:{onboarded:true,lang,uiMode}});
          if(key==='day_entries') { diaryReads++; return send({code:'QA503',message:'Synthetic diary outage'},503); }
          if(key==='curator_links') {
            pairReads++;
            return send(hasLink?[{curator_id:coach,client_id:client,created_at:linked,diary_from:'2026-12-01'}]:[]);
          }
          if(key==='coach_stream_archived_peers') return archiveFails?send({code:'QA503',message:'Synthetic archive outage'},503):send(hasArchive?[{curator_id:coach,client_id:client,linked_at:linked,ended_at:report+'T18:00:00Z',peer_name:'QA Former Coach'}]:[]);
          if(key==='day_comments' && hasArchive) return send([{id:'1',date:report,text:message,created_at:report+'T18:00:00Z'}]);
          if(key==='resolve_coach_push_notice') return send([{kind:'comment',diary_date:report,client_id:null}]);
          if(key==='my_day_comments') return send([{id:1,date:report,text:message,curator_name:'QA Coach',created_at:report+'T18:00:00Z'}]);
          if(key==='coach_stream_window') {
            streamReads++;
            const body=req.postDataJSON();
            assert.deepEqual([body.coach,body.client,body.linked],[coach,client,linked]);
            return send({tag:'qa',more:false,messages:[{key:'c:1',from:'coach',at:report+'T18:00:00Z',text:message,report}]});
          }
          if(/coach_stream_messages|sync_diary_days|client_comment_replies/.test(key) && req.method()==='POST') writes++;
          return send([]);
        });
        const p=await context.newPage(),id=k=>p.getByTestId(k);
        await p.goto(origin+(viaNotice?'/?ab_notice='+notice:''));
        await id('sharedDiaryHeader').waitFor();
        await p.waitForFunction(()=>document.querySelector('[data-testid="syncStatus"]')?.textContent);
        if(hasLink) {
          if(!viaNotice) await id('coachStreamOpen-client').click();
          const dialog=id('coachStreamDialog-client');
          await dialog.getByText(message).waitFor();
          await dialog.getByTestId('coachStreamArchive-client').click();
          const retry=dialog.getByTestId('coachArchiveRetry');
          await retry.waitFor();
          await dialog.getByText(lang==='ru'?'Не удалось загрузить архив.':'Could not load the message archive.').waitFor();
          archiveFails=false;
          await retry.click();
          await dialog.getByText(lang==='ru'?'Архив пока пуст.':'No archived conversations yet.').waitFor();
          await dialog.getByText(message).waitFor();
          await id('coachStreamClose').click();
          await dialog.waitFor({state:'hidden'});
          await id('coachStreamOpen-client').waitFor();
          assert.equal(await id('coachStreamArchive-client').count(),0);
          assert(streamReads>0);
        } else if (hasArchive) {
          const entry=id('coachStreamOpen-client');
          await entry.waitFor();
          assert.equal(await id('coachStreamArchive-client').count(),0);
          await entry.click();
          await id('coachArchiveInbox-client').waitFor();
          await id('coachStreamArchivedPeer-client').click();
          const history=id('coachArchivedDialog-client');
          await history.getByText(message).waitFor();
          assert.equal(await history.getByTestId('coachStreamInput').count(),0);
          await p.keyboard.press('Escape');
          await history.waitFor({state:'hidden'});
          await id('coachArchiveInbox-client').waitFor();
          await p.keyboard.press('Escape');
          await id('coachArchiveInbox-client').waitFor({state:'hidden'});
          assert.equal(streamReads,0);
        } else {
          for(let i=0;i<30&&pairReads===0;i++) await p.waitForTimeout(50);
          assert.equal(await id('coachStreamOpen-client').count(),0);
          assert.equal(streamReads,0);
        }
        assert(diaryReads>0 && pairReads>0,'independent reads were not exercised');
        assert.equal(writes,0,'fixture should not send messages or alter the diary');
        console.info('QA_COACH_CHAT_ENTRY', {lang,uiMode,hasLink,viaNotice,diaryReads,pairReads,streamReads});
      } finally { await context.close(); }
    }
  } finally { await browser?.close(); await new Promise(resolve=>server.close(resolve)); }
}
main().catch(error=>{console.error(error);process.exitCode=1;});
