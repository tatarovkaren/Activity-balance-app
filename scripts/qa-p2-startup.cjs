// Local-only browser acceptance smoke. No real accounts, credentials, or remote services.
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
  const browser=await chromium.launch({headless:true,args:['--disable-gpu']});
  try {
const out=[];
for(let i=0;i<7;i++){
 const c=await browser.newContext({viewport:{width:390,height:850}});
 const p=await c.newPage(); const session=await c.newCDPSession(p);
 await session.send('Network.enable');
 await session.send('Network.setCacheDisabled',{cacheDisabled:true});
 await c.route('**/*',r=>r.request().url().startsWith(origin)?r.continue():r.abort());
 await p.goto(origin);
 await p.getByTestId('startDemo').waitFor({timeout:8000});
 const elapsed=await p.evaluate(()=>performance.now());
 const heap=(await session.send('Runtime.getHeapUsage')).usedSize;
 for(const k of ['terms','privacy','consent'])await p.getByTestId('consent-'+k).click();
 const t=Date.now();await p.getByTestId('startCurator').click();
 await p.getByTestId('curatorWorkspace').waitFor({timeout:8000});
 out.push([Math.round(elapsed),heap,Date.now()-t]);
 await c.close();
}
console.log(JSON.stringify(out))
}finally{await browser.close();server.close()}
}
main().catch(e=>{console.error(e);process.exit(1)})
