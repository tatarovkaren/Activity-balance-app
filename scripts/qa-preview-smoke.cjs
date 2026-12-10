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
    const viewports = [
      { id: 'narrow-fold', width: 277, height: 900 },
      { id: 'phone', width: 390, height: 900 },
      { id: 'passport-folded', width: 440, height: 620 },
      { id: 'passport-open', width: 760, height: 620 },
      { id: 'tablet', width: 1024, height: 900 },
    ];
    for (const viewport of viewports) for (const lang of ['ru','en']) {
      const {width,height}=viewport;
      const context=await browser.newContext({viewport:{width,height},locale:lang==='ru'?'ru-RU':'en-GB',timezoneId:lang==='ru'?'Europe/Moscow':'Europe/London',colorScheme:lang==='ru'?'light':'dark'});
      try {
        await context.route('**/*', route => route.request().url().startsWith(origin+'/') ? route.continue() : route.abort());
        const page=await context.newPage();
        const errors=[];
        page.on('pageerror', error=>errors.push(error.message));
        const id=s=>page.getByTestId(s);
        await page.goto(origin);
        await id('startDemo').waitFor();
        for(const consent of ['terms','privacy','consent']) await id('consent-'+consent).click();
        await id('startDemo').click();
        await page.locator('[data-testid=onbNext], [data-testid=tab-day]').first().waitFor();
        if(await id('onbNext').count()) {
          await id('onbNext').click();
          await id('onbDone').click();
        }
        await id('tab-day').waitFor();
        await id('tab-profile').click();
        async function appearance() {
          if(!await id('uiMode').isVisible()) await id('profileSection-appearance').click();
          await id('uiMode').waitFor();
        }
        await appearance();
        await id('textSize').getByRole('button').nth(1).click();
        await id('theme').getByRole('button').nth(lang==='ru'?1:2).click();
        let firstTarget;
        for(const mode of [0,1]) {
          await appearance();
          await id('uiMode').getByRole('button').nth(mode).click();
          await id('tab-day').click();
          await id('diaryProgress').waitFor();
          await id('diaryCoverage').waitFor();
          const target=await id('diaryTarget').innerText();
          if(mode===0) firstTarget=target;
          else assert.equal(target,firstTarget,'mode switch changed calorie target');
          await id('diaryQualityInfo').click();
          await id('diaryReliability').waitFor();
          const bounds=await id('diaryProgress').boundingBox();
          assert(bounds && bounds.x>=-2 && bounds.x+bounds.width<=width+2,'summary horizontally clipped');
          await id('openCalendar').click();
          await id('calCoverageLegend').waitFor();
          await id('calClose').click();
          // The viewport changes on the same page, as when a passport foldable opens/closes.
          // Preserve the selected date and target, without relaunching or resetting the diary.
          if(viewport.id.startsWith('passport-')) {
            const dateId=mode===0?'chillSelectedDate':'advancedSelectedDate';
            const selectedDate=await id(dateId).innerText();
            const other=viewport.id==='passport-folded'?{width:760,height:620}:{width:440,height:620};
            await page.setViewportSize(other);
            await id('diaryProgress').waitFor();
            assert.equal(await id('diaryTarget').innerText(),target,'fold resize changed calorie target');
            assert.equal(await id(dateId).innerText(),selectedDate,'fold resize changed selected day');
            const resized=await id('diaryProgress').boundingBox();
            assert(resized && resized.x>=-2 && resized.x+resized.width<=other.width+2,'fold resize clipped diary summary');
            await id('openCalendar').click();
            await id('calCoverageLegend').waitFor();
            await id('calClose').click();
            await page.setViewportSize({width,height});
            assert.equal(await id('diaryTarget').innerText(),target,'return resize changed calorie target');
          }
          await id('tab-fact').click();
          await id('factDate').waitFor();
          await id('tab-charts').click();
          await id('tab-profile').click();
          console.info('QA153_BROWSER '+JSON.stringify({device:viewport.id,width,height,lang,mode:mode===0?'Light':'Advanced',target}));
        }
        assert.deepEqual(errors,[],'uncaught browser errors');
      } finally { await context.close(); }
    }
  } finally { await browser.close(); await new Promise(resolve=>server.close(resolve)); }
}
main().catch(error=>{console.error(error);process.exitCode=1;});
