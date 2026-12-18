// Local-only browser acceptance smoke. No real accounts, credentials, or remote services.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { chromium } = require('playwright');
const dist = path.resolve(__dirname, '../dist');
const mime = {'.html':'text/html','.js':'application/javascript','.json':'application/json','.css':'text/css','.png':'image/png','.jpg':'image/jpeg','.svg':'image/svg+xml','.ttf':'font/ttf','.woff2':'font/woff2'};
// Do not click or scroll the newest bubble before checking the initial position.
async function checkConversationAtEnd(scroll) {
  await scroll.evaluate(el=>new Promise((resolve,reject)=>{
    const deadline=performance.now()+3000;
    const check=()=>{
      const end=el.scrollHeight-el.clientHeight;
      if(end>60 && Math.abs(end-el.scrollTop)<=2) resolve();
      else if(performance.now()>deadline) reject(new Error('Overflowing conversation did not open at the newest message: '+JSON.stringify({end,top:el.scrollTop})));
      else requestAnimationFrame(check);
    };
    check();
  }));
}
// Real Chromium touch input, not a synthetic React event.
async function dragMessage(context, page, bubble, dx, dy, belowText=false, inspectMotion=false) {
  await bubble.scrollIntoViewIfNeeded();
  const rect=await bubble.boundingBox();
  assert(rect && rect.width>70,'reply target is not wide enough for the gesture');
  const text=belowText ? await bubble.getByTestId('coachStreamText').boundingBox() : null;
  if (belowText) assert(text && text.y+text.height+4 < rect.y+rect.height,'no area below the message text');
  const x=Math.round(rect.x+Math.min(rect.width-12,100));
  const y=Math.round(text ? text.y+text.height+4 : rect.y+Math.min(rect.height/2,16));
  const cdp=await context.newCDPSession(page);
  const card=bubble.getByTestId('messageSwipeCard');
  const shift=()=>card.evaluate(el=>new DOMMatrix(getComputedStyle(el).transform).m41);
  const initialBuzz=inspectMotion ? await page.evaluate(()=>window.qaReplyBuzz.length) : 0;
  try {
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
    for(let i=1;i<=4;i++) {
      await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:Math.round(x+dx*i/4),y:Math.round(y+dy*i/4)}]});
      if(inspectMotion && i===1) {
        const offset=await shift();
        assert(offset < -12 && offset > -26,'card did not move with the finger: '+offset);
        assert.equal(await page.evaluate(()=>window.qaReplyBuzz.length),initialBuzz,'feedback happened too early');
      }
    }
    if(inspectMotion) {
      assert.equal(await shift(),-56,'card did not stop at the reply threshold');
      assert.deepEqual(await page.evaluate(start=>window.qaReplyBuzz.slice(start),initialBuzz),[30],'threshold must request one 30 ms vibration');
    }
    await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    if(inspectMotion) {
      await card.evaluate(el=>new Promise((resolve,reject)=>{
        const expire=performance.now()+1000;
        function cycle() {
          const offset=new DOMMatrix(getComputedStyle(el).transform).m41;
          if(Math.abs(offset)<0.1) resolve();
          else if(performance.now()>expire) reject(new Error('card did not return to origin'));
          else requestAnimationFrame(cycle);
        }
        cycle();
      }));
      assert.equal(await page.evaluate(()=>window.qaReplyBuzz.length),initialBuzz+1,'release vibrated a second time');
    }
  } finally { await cdp.detach(); }
}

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
    for (const lang of ['ru', 'en']) {
      const context = await browser.newContext({viewport:{width:277,height:740},locale:lang==='ru'?'ru-RU':'en-GB',timezoneId:'Europe/Moscow'});
      try {
        await context.route('**/*', r => r.request().url().startsWith(origin+'/') ? r.continue() : r.abort());
        const p=await context.newPage(), id=k=>p.getByTestId(k);
        await p.goto(origin);
        await id('startDemo').waitFor();
        for (const doc of ['terms','privacy','consent']) await id('consent-'+doc).click();
        await id('startDemo').click();
        await id('onbSex').getByRole('button').first().click();
        await id('onbNext').click();
        await id('onboardingGoalChoice').getByRole('button').nth(2).click();
        await id('onbDone').click();
        await id('tab-profile').click();
        if (!await id('curatorCode').isVisible()) await id('profileSection-curator').click();
        const demoHint=lang==='ru'?/В демо работает код куратора/:/In the demo, the coach code/;
        const code=(await p.getByText(demoHint).innerText()).match(/\b[A-Z0-9]{6,}\b/)?.[0];
        assert(code, 'demo curator code not found');
        await id('curatorCode').fill(code);
        await id('curatorCodeBtn').click();
        await id('curatorCodeConsent').click();
        await id('profileCuratorSharing').waitFor();
        for (const mode of [0,1]) {
          if (!await id('uiMode').isVisible()) await id('profileSection-appearance').click();
          await id('textSize').getByRole('button').nth(1).click();
          await id('uiMode').getByRole('button').nth(mode).click();
          if (!await id('profileCuratorSharing').isVisible()) await id('profileSection-curator').click();
          await id('profileCuratorSharing').waitFor();
          let previousBottom = -Infinity;
          for (const category of ['food','workouts','measurements','comments','photos']) {
            const box = await id('curatorShare-'+category).boundingBox();
            const label = await id('curatorShareLabel-'+category).boundingBox();
            const yes = await id('curatorShare-'+category).getByRole('button').first().boundingBox();
            const no = await id('curatorShare-'+category).getByRole('button').last().boundingBox();
            assert(box && label && yes && no && box.y >= previousBottom + 5 &&
              box.x >= label.x + label.width + 5 && box.x + box.width <= 277 &&
              no.x >= yes.x + yes.width + 5 && Math.abs(yes.y-no.y)<=1,
              'curator access rows and buttons must have visible space');
            previousBottom = Math.max(box.y+box.height,label.y+label.height);
          }
          assert.equal(await id('curatorShareLabel-photos').innerText(),lang==='ru'?'фото еды':'food photos');
          const access=id('curatorShare-photos').getByRole('button');
          const selection = () => id('curatorShare-photos').evaluate(el =>
            Array.from(el.querySelectorAll('[role="button"]')).map(button =>
              Number(getComputedStyle(button.firstElementChild).fontWeight) >= 700));
          assert.deepEqual(await selection(), [false,true], 'photos must remain denied by default');
          await access.first().click();
          assert.deepEqual(await selection(), [true,false], 'sharing photos did not turn on');
          await access.last().click();
          assert.deepEqual(await selection(), [false,true], 'sharing photos did not turn off');
        }
        console.info('QA_CURATOR_PROFILE '+lang+': two modes, 277 px, large text, gaps and explicit photo sharing');
      } finally { await context.close(); }
    }
    const firstRun = await browser.newContext({locale:'ru-RU',timezoneId:'Europe/Moscow'});
    try {
      await firstRun.route('**/*', route => route.request().url().startsWith(origin+'/') ? route.continue() : route.abort());
      const p = await firstRun.newPage();
      const id = key => p.getByTestId(key);
      await p.goto(origin);
      await id('startDemo').waitFor();
      const mockedDate = new Date();
      const youthYear = mockedDate.getFullYear()-16;
      for (const doc of ['terms','privacy','consent']) await id('consent-'+doc).click();
      await id('startDemo').click();
      await id('onbNext').waitFor();
      await id('onbBirth').fill('0101'+(youthYear+1));
      await id('onbSex').getByRole('button').first().click();
      await id('onbNext').click();
      assert((await id('onbErrors').innerText()).includes('16'));
      assert.equal(await id('onbDone').count(),0,'underage visitor reached target calculation');
      await id('onbBirth').fill('0101'+youthYear);
      await id('onbNext').click();
      assert((await id('onbErrors').innerText()).includes('взрослого'));
      assert.equal(await id('onbSupervisedDone').count(),0,'supervised route skipped adult confirmation');
      await id('onbGuardian').getByRole('button').first().click();
      await id('onbNext').click();
      await id('onbSupervisedDone').waitFor();
      assert.equal(await id('onboardingGoalChoice').count(),0,'teen preview offered a weight goal');
      await id('onbSupervisedDone').click();
      await id('firstDiaryStep').waitFor();
      await id('diaryQualityInfo').click();
      assert((await id('diaryTarget').innerText()).includes('—'),'teen demo computed an automatic target');
      assert.equal(await id('gainDynamics').count(),0,'teen demo received gain analysis');
      await id('diaryReliabilityClose').click();
      await id('diaryReliabilityDialog').waitFor({state:'hidden'});
      const persisted = await p.evaluate(() => ({
        mode:JSON.parse(localStorage.getItem('balans_session') || '{}').mode,
        diary:localStorage.getItem('balans_data'),
      }));
      assert.notEqual(persisted.mode,'demo','demo session was written to disk');
      assert.equal(persisted.diary,null,'demo diary was written to disk');
      await p.reload();
      await id('startDemo').waitFor();
      assert.equal(await id('downloadLegacyDiary-recent').count(),0,'fresh demo exposed a real archive');
      console.info('QA_ONBOARDING DEMO: under 16 blocked, 16–17 adult confirmation, no target or persistence');
    } finally { await firstRun.close(); }

    for (const lang of ['ru','en']) {
      const c=await browser.newContext({viewport:{width:277,height:700},locale:lang==='ru'?'ru-RU':'en-GB'});
      try {
        await c.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort());
        const p=await c.newPage(), id=k=>p.getByTestId(k);
        await p.goto(origin);
        await id('startDemo').waitFor();
        for (const consent of ['terms','privacy','consent']) await id('consent-'+consent).click();
        await id('startDemo').click();
        await id('onbSex').getByRole('button').first().click();
        await id('onbNext').click();
        await id('onboardingGoalChoice').getByRole('button').nth(2).click();
        await id('onbDone').click();
        for (const mode of [0,1]) {
          await id('tab-profile').click();
          if (!await id('uiMode').isVisible()) await id('profileSection-appearance').click();
          await id('uiMode').getByRole('button').nth(mode).click();
          await id('tab-day').click();
          await id('gainDynamics').waitFor();
          assert.match(await id('diaryGainComposition').innerText(),lang==='ru'?/пока мало дней/:/Not enough days/);
          assert.equal(await id('diaryGainDetails').count(),mode);
          await id('diaryGainInfo').click();
          await p.getByText(lang==='ru'?/это не показатель прироста мышц/:/not a measure of muscle gain/).waitFor();
          assert(await id('gainDynamics').evaluate(e=>e.getBoundingClientRect().right<=innerWidth+1));
          const shell=id('shellScroll');
          const originalViewport=p.viewportSize();
          await p.setViewportSize({width:277,height:460});
          for (const tab of ['day','fact','charts','profile']) {
            const action=id('tab-'+tab);
            await action.click();
            await action.waitFor();
            await p.waitForFunction(t=>document.querySelector('[data-testid="tab-'+t+'"]')?.getAttribute('aria-current')==='page',tab);
            await shell.evaluate(el=>{
              window.qaTabChild=el.firstElementChild?.firstElementChild;
              el.scrollTop=el.scrollHeight;
            });
            assert(await shell.evaluate(el=>el.scrollTop)>20,'tab must be scrolled first: '+tab);
            await action.click();
            await p.waitForFunction(()=>document.querySelector('[data-testid="shellScroll"]').scrollTop<=1);
            assert(await shell.evaluate(el=>el.firstElementChild?.firstElementChild===window.qaTabChild),'tab content remounted: '+tab);
          }
          await p.setViewportSize(originalViewport);
        }
        console.info('QA_GAIN diary '+lang+' / Light + Advanced: no fabricated composition, responsive inline help');
      } finally { await c.close(); }
    }

    for (const lang of ['ru','en']) {
      const c=await browser.newContext({viewport:{width:277,height:760},locale:lang==='ru'?'ru-RU':'en-GB',timezoneId:'Europe/Moscow'});
      try {
        await c.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort());
        const p=await c.newPage(), id=k=>p.getByTestId(k);
        await p.clock.setFixedTime(new Date('2026-12-11T12:00:00Z'));
        await p.goto(origin);
        for (const consent of ['terms','privacy','consent']) await id('consent-'+consent).click();
        await id('startDemo').click();
        await id('onbSex').getByRole('button').first().click();
        await id('onbNext').click();
        await id('onboardingGoalChoice').getByRole('button').first().click();
        await id('onbDone').click();
        const effects = () => id('factExclusionsToggle').click();
        await id('tab-fact').click();
        await effects();
        const restore = id('fact-restore-weight-2026-11-14');
        const undo = id('fact-undo-weight-2026-11-14');
        await restore.click();
        await undo.waitFor();
        await id('factPrevDay').click();
        await undo.waitFor();
        await id('factNextDay').click();
        await undo.click();
        await restore.waitFor();
        await id('tab-charts').click();
        await id('chartGoalDate').waitFor();
        assert.equal(await id('chartForecastBand').count(),0,'single date produced an invented range');
        await id('tab-fact').click();
        for(let i=0;i<14;i++) await id('factPrevDay').click();
        await id('tab-charts').click();
        await id('chartForecastBand').waitFor();
        assert.equal(await id('chartGoalDate').innerText(),lang==='ru'?'05.01.2027 – 26.02.2027':'Jan 5, 2027 – Feb 26, 2027');
        const before=await id('chartGoalDate').innerText();
        await id('chartsPeriodSelect').getByRole('button').first().click();
        assert.equal(await id('chartGoalDate').innerText(),before,'changing history period altered existing forecast range');
        assert(await id('chartForecastBand').evaluate(e=>e.getBoundingClientRect().right<=innerWidth+1));

        await id('tab-fact').click();
        for(let i=0;i<14;i++) await id('factNextDay').click();
        await id('tab-profile').click();
        await id('profileSection-goals').click();
        await id('goalMode').getByRole('button',{name:lang==='ru'?'Поддержание':'Maintenance',exact:true}).click();
        await id('maintenanceLower').fill('95');
        await id('maintenanceUpper').fill('70');
        await id('maintenanceSave').click();
        await id('maintenanceInvalid').waitFor();
        await id('maintenanceLower').fill(lang==='ru'?'70,5':'70.5');
        await id('maintenanceUpper').fill('90');
        await id('maintenanceSave').click();
        await id('maintenanceClear').waitFor();
        await id('tab-day').click();
        assert.match(await id('maintenanceStatus').innerText(),lang==='ru'?/в коридоре/:/within range/);
        await id('tab-profile').click();
        if(!await id('uiMode').isVisible()) await id('profileSection-appearance').click();
        await id('uiMode').getByRole('button').last().click();
        await id('tab-day').click();
        await id('maintenanceStatus').waitFor();
        await id('tab-fact').click();
        await effects();
        await restore.waitFor();
        await id('tab-profile').click();
        if (!await id('maintenanceLower').isVisible()) await id('profileSection-goals').click();
        assert.equal(await id('maintenanceLower').inputValue(),lang==='ru'?'70,5':'70.5');
        await id('maintenanceClear').click();
        await id('tab-day').click();
        assert.equal(await id('maintenanceStatus').count(),0);
        console.info('QA_DIARY_PLANNING '+lang+': restore and undo/selected date, exact forecast band, locale bounds validation, both modes');
      } finally { await c.close(); }
    }

    for (const lang of ['ru','en']) {
      const context = await browser.newContext({ locale: lang === 'ru' ? 'ru-RU' : 'en-GB', viewport: {width: lang === 'ru' ? 277 : 390, height: 900}, timezoneId: 'Europe/Moscow' });
      try {
        await context.route('**/*', r => r.request().url().startsWith(origin+'/') ? r.continue() : r.abort());
        const p = await context.newPage(), id = k => p.getByTestId(k);
        await p.clock.install({time:new Date('2026-12-12T20:54:00Z')});
        await p.goto(origin);
        for (const key of ['terms','privacy','consent']) await id('consent-'+key).click();
        await id('startDemo').click();
        await id('onbSex').getByRole('button').first().click();
        await id('onbNext').click();
        await id('onboardingGoalChoice').getByRole('button').first().click();
        await id('onbDone').click();
        // This demo starts with a weigh-in only. Save an explicit zero in the
        // real diary form; both chart modes must show it rather than an empty state.
        await id('tab-profile').click();
        if (!await id('uiMode').isVisible()) await id('profileSection-appearance').click();
        await id('uiMode').getByRole('button').nth(1).click();
        await id('tab-day').click();
        await id('steps').fill('0');
        await id('steps').press('Tab');
        // Add a second real demo weigh-in so the Day chart can show and clear a point.
        await id('prevDay').click();
        await id('weight').fill('72');
        await id('weight').press('Tab');
        await id('nextDay').click();
        for (const mode of [0,1]) {
          await id('tab-profile').click();
          if (!await id('uiMode').isVisible()) await id('profileSection-appearance').click();
          await id('uiMode').getByRole('button').nth(mode).click();
          await id('tab-day').click();
          await id(mode === 0 ? 'chillDownloadReport' : 'downloadReport').waitFor();
          const calendar = id('openCalendar').locator('svg');
          const calendarInk = await calendar.locator('rect').evaluate(r => r.getBoundingClientRect().bottom + .75);
          for (const arrow of [mode === 0 ? 'chillPrevDay' : 'prevDay', mode === 0 ? 'chillNextDay' : 'nextDay']) {
            const icon = id(arrow).locator('svg');
            const inkBottom = await icon.locator('path').evaluate(p => p.getBoundingClientRect().bottom);
            assert(Math.abs(inkBottom-calendarInk) <= 1, 'day arrow ink bottom differs from calendar');
            const buttonBox = await id(arrow).boundingBox();
            assert.equal(buttonBox.height,32);
          }
          assert.equal(await id('closeDay').count(),0);
          assert.equal(await id('reopenDay').count(),0);
          const dayBodyPlot = id('dayWeightTrendCharts').getByTestId('interactiveChart');
          await dayBodyPlot.scrollIntoViewIfNeeded();
          const dayBodyBox = await dayBodyPlot.boundingBox();
          const dayHeader = id('bodyTrendHeader');
          const originalHeaderHeight = await dayHeader.evaluate(el => el.getBoundingClientRect().height);
          const picker = id('dayTrendClearPoint');
          assert.equal(await picker.count(), 0);
          await dayBodyPlot.click({ position: { x: Math.floor(dayBodyBox.width * 0.6), y: 70 } });
          await picker.waitFor();
          const bg = node => node.evaluate(el => getComputedStyle(el).backgroundColor);
          assert.equal(await bg(picker), await bg(id('openCalendar')), 'Day chart date does not match the lilac buttons');
          assert.equal(await picker.getAttribute('role'), 'button');
          assert.equal(await dayHeader.evaluate(el => el.getBoundingClientRect().height), originalHeaderHeight, 'Day chart header jumps on date selection');
          const activePeriod = day => day.locator('[aria-pressed=true]').innerText();
          const dayRange = await activePeriod(id('dayTrendPeriods'));
          await picker.click();
          await picker.waitFor({state:'hidden'});
          assert.equal(await activePeriod(id('dayTrendPeriods')), dayRange);
          await id('tab-charts').click();
          const plot = id('interactiveChart').first();
          await plot.waitFor();
          const box = await plot.boundingBox();
          assert(box && box.height === 168, 'weight chart is not compact');
          const range = await id('chartsPeriodSelect').innerText();
          if (mode === 1) {
            const periods = await id('chartsPeriodSelect').boundingBox();
            const metrics = await id('chartsMetricSelect').boundingBox();
            assert(periods && metrics && metrics.y - (periods.y + periods.height) >= 5,
              'chart period and metric buttons need a visible vertical gap');
          }
          const dateButton = id('chartClearPoint-weight');
          assert.equal(await dateButton.count(),0,'cursor selected before chart interaction');
          await plot.click({ position: { x: Math.floor(box.width * 0.55), y: 70 } });
          await dateButton.waitFor();
          assert.equal(await bg(dateButton), await bg(id('chartsPeriodSelect').getByRole('button').first()), 'chart date does not match the lilac buttons');
          const dateBox = await dateButton.boundingBox();
          const chartTitle = await p.getByText(lang === 'ru' ? 'ВЕС И ТРЕНД, КГ' : 'WEIGHT AND TREND, KG', {exact:true}).boundingBox();
          assert(dateBox && chartTitle && dateBox.x >= chartTitle.x + chartTitle.width, 'selected date not to the right of the heading');
          assert(Math.abs(dateBox.y + dateBox.height/2 - chartTitle.y - chartTitle.height/2) <= 4, 'selected date not on the heading row');
          const helpCard = id('chartHelp').first();
          await helpCard.click();
          await p.getByText(lang === 'ru' ? /нажмите на дату справа вверху/ : /tap the date at the top right to clear/i).waitFor();
          await id('chartHelpClose').click();
          await id('chartHelpDialog').waitFor({state:'hidden'});
          await dateButton.click();
          await dateButton.waitFor({state:'hidden'});
          assert.equal(await id('chartsPeriodSelect').innerText(),range,'cursor reset changed the period');
          await id('chartsMetricSelect').getByRole('button', { name: lang === 'ru' ? 'Шаги' : 'Steps', exact: true }).click();
          const steps = id('dailyStepsChart');
          const stepPlot = steps.getByTestId('interactiveChart');
          await stepPlot.scrollIntoViewIfNeeded();
          const median = lang === 'ru' ? /Медиана: \d/ : /Median: \d/;
          await stepPlot.getByText(median).waitFor();
          const stepBox = await stepPlot.boundingBox();
          assert(stepBox && stepBox.height === 150);
          await stepPlot.click({ position: { x: Math.floor(stepBox.width - 10), y: 60 } });
          const stepDate = id('chartClearPoint-steps');
          await stepDate.waitFor();
          const value = steps.getByTestId('chartCursorValues').getByText('0', {exact:true});
          await value.waitFor({timeout:3000});
          await stepDate.click();
          await stepDate.waitFor({state:'hidden'});
          assert.equal(await id('chartsPeriodSelect').innerText(),range);
          await steps.getByTestId('chartHelp').click();
          await p.getByText(lang === 'ru' ? /дни без записи пропускаются/i : /days without an entry are skipped/i).waitFor();
          await id('chartHelpClose').click();
          await id('chartHelpDialog').waitFor({state:'hidden'});
          const [png] = await Promise.all([p.waitForEvent('download'), steps.getByTestId('chartExportPng').click()]);
          assert.match(png.suggestedFilename(), /^(shagi|steps)-.*\.png$/);
          const [print] = await Promise.all([p.waitForEvent('popup'), steps.getByTestId('chartExportPdf').click()]);
          try {
            const sheet = print.locator('body > svg');
            await sheet.waitFor();
            assert.match(await sheet.textContent(), lang === 'ru' ? /Шаги по дням/ : /Daily steps/);
            assert.match(await sheet.textContent(), median);
            assert.equal(await sheet.locator('svg[aria-hidden="true"]').count(), 1);
          } finally { await print.close(); }
          await id('tab-day').click();
        }
        console.info('QA_CHART_HEADER '+lang+': both modes show the date, reset the point, and export daily steps');
        await id('dayNutritionInfo').scrollIntoViewIfNeeded();
        const scroll=id('shellScroll');
        const beforeHelp=await scroll.evaluate(el=>({top:el.scrollTop,height:el.scrollHeight}));
        await id('dayNutritionInfo').click();
        const nutritionHelp=id('dayNutritionInfoDialog');
        await nutritionHelp.getByText(/23:59/).waitFor();
        assert.deepEqual(await scroll.evaluate(el=>({top:el.scrollTop,height:el.scrollHeight})),beforeHelp,'nutrition help reflowed the diary');
        await id('dayNutritionInfoClose').click();
        await nutritionHelp.waitFor({state:'hidden'});
        assert.deepEqual(await scroll.evaluate(el=>({top:el.scrollTop,height:el.scrollHeight})),beforeHelp,'closing nutrition help moved the diary');
        const closed = id('dailyReportCard').getByText(lang === 'ru' ? /Итог подведён/ : /Day scored/);
        assert.equal(await closed.count(),0,'day scored before cutoff');
        const untilCutoff = await p.evaluate(() => new Date('2026-12-12T20:59:00Z').getTime() - Date.now());
        assert(untilCutoff > 1000,'browser setup overshot the cutoff');
        await p.clock.fastForward(untilCutoff + 50);
        await closed.waitFor();
        await id('downloadReport').waitFor();
        console.info('QA_DAY_SCORE '+lang+': both modes have no close button; Advanced scores at 23:59 without reload');
      } finally { await context.close(); }
    }

    const legacyBrowser = await browser.newContext({locale:'ru-RU',timezoneId:'Europe/Moscow'});
    try {
      await legacyBrowser.route('**/*', route => route.request().url().startsWith(origin+'/') ? route.continue() : route.abort());
      const p=await legacyBrowser.newPage(), id=k=>p.getByTestId(k);
      const active = {profile:{name:'Synthetic earlier diary',onboarded:true},days:{'2025-12-31':{weight:76}},keep:{}};
      const older = {profile:{name:'Synthetic backup'},days:{'2025-12-30':{weight:77}},keep:{}};
      await p.addInitScript(({active,older})=>{
        if(localStorage.getItem('qa_legacy_seeded')) return;
        localStorage.setItem('qa_legacy_seeded','1');
        localStorage.setItem('balans_session',JSON.stringify({mode:'local',userId:'local',role:'client'}));
        localStorage.setItem('balans_data',JSON.stringify({...active,diaryCheckpoint:{scope:'local:local',pending:{days:[],profile:false}}}));
        localStorage.setItem('balans_local_data',JSON.stringify(older));
      },{active,older});
      await p.goto(origin);
      await id('downloadLegacyDiary-recent').waitFor();
      assert.equal(await id('startLocal').count(),0,'legacy archive restores anonymous editing');
      assert.equal(await id('tab-day').count(),0,'legacy session reopened anonymous editing');
      const dl=await Promise.all([p.waitForEvent('download'),id('downloadLegacyDiary-recent').click()]);
      const exported=JSON.parse(fs.readFileSync(await dl[0].path(),'utf8'));
      assert.equal(exported.data.days['2025-12-31'].weight,76,'legacy backup dropped prior entries');
      await p.reload();
      await id('downloadLegacyDiary-recent').waitFor();
      assert.deepEqual(await p.evaluate(()=>JSON.parse(localStorage.getItem('balans_local_recovery'))),active);
      assert.deepEqual(await p.evaluate(()=>JSON.parse(localStorage.getItem('balans_local_data'))),older);
      console.info('QA_ONBOARDING LEGACY: active local diary and past backup preserved separately with explicit export');
    } finally { await legacyBrowser.close(); }

    // Shared chat preview, independent of the legacy report-conversation regression checks.
    for (const lang of ['ru','en']) {
      const context = await browser.newContext({ viewport:{width:390,height:730}, hasTouch:true, locale:lang==='ru'?'ru-RU':'en-GB',timezoneId:'Europe/Moscow' });
      try {
        await context.addInitScript(()=>{
          window.qaReplyBuzz=[];
          Object.defineProperty(navigator,'vibrate',{value:ms=>{window.qaReplyBuzz.push(ms);return true;}});
        });
        await context.route('**/*', r => r.request().url().startsWith(origin+'/') ? r.continue() : r.abort());
        const p=await context.newPage(), id=k=>p.getByTestId(k);
        const consent = async () => { for (const doc of ['terms','privacy','consent']) await id('consent-'+doc).click(); };
        await p.goto(origin+'/?messages=stream');
        await id('startDemo').waitFor();
        await consent();
        await id('startDemo').click();
        await id('onbSex').getByRole('button').first().click();
        await id('onbNext').click();
        await id('onboardingGoalChoice').getByRole('button').nth(2).click();
        await id('onbDone').click();
        for (const mode of [0,1]) {
          await id('tab-profile').click();
          if(!await id('uiMode').isVisible()) await id('profileSection-appearance').click();
          await id('uiMode').getByRole('button').nth(mode).click();
          await id('tab-day').click();
          // Reproduce the single chat action on a narrow screen with enlarged text.
          await id('diaryReliabilityCompact').waitFor();
          const originalSize = p.viewportSize();
          await p.setViewportSize({width: 277, height: 580});
          const enlarged = await p.addStyleTag({content: `
            [data-testid="diaryCoachActions"] > :has([data-testid="dayCuratorShortcut"]) { display: none !important; }
            [data-testid="coachStreamOpen-client"] * { font-size: 22px !important; line-height: 32px !important; }
          `});
          const chatBox = await id('coachStreamOpen-client').boundingBox();
          const reliabilityBox = await id('diaryReliabilityCompact').boundingBox();
          assert(chatBox && reliabilityBox && chatBox.y + chatBox.height <= reliabilityBox.y,
            'chat action overlaps reliability at increased font size');
          await enlarged.evaluate(el => el.remove());
          await p.setViewportSize(originalSize);
          await id('coachStreamOpen-client').click();
          await id('coachStreamDialog-client').waitFor();
          const linked=id('coachStreamReportLink'), input=id('coachStreamInput');
          await id('coachStreamDialog-client').getByTestId('coachStreamArchive-client').waitFor();
          const before = await linked.count();
          assert(before > 0,'old report comments are missing');
          await input.fill('Demo plain client '+mode);
          await id('coachStreamSend').click();
          await id('coachStreamText').filter({hasText:'Demo plain client '+mode}).waitFor();
          assert.equal(await linked.count(),before,'plain chat fabricated a report link');
          const target=id('messageSwipeReply').last();
          const beforeSwipe=await id('coachStreamText').count();
          const buzzBefore=await p.evaluate(()=>window.qaReplyBuzz.length);
          await dragMessage(context,p,target,-4,-70);
          assert.equal(await id('messageQuote').count(),0,'vertical scroll started a reply');
          assert.equal(await p.evaluate(()=>window.qaReplyBuzz.length),buzzBefore,'vertical scroll vibrated');
          if (mode===1) {
            await id('coachStreamReply').last().click();
            await id('messageQuote').waitFor();
            await p.keyboard.press('Escape');
            await id('messageQuote').waitFor({state:'hidden'});
            await id('coachStreamDialog-client').waitFor();
          }
          await dragMessage(context,p,target,-78,2,true,true);
          await id('messageQuote').waitFor();
          assert.equal(await id('coachStreamText').count(),beforeSwipe,'reply gesture sent a message');
          assert.equal(await input.inputValue(),'','reply gesture filled the draft unexpectedly');
          await input.fill('Demo report response '+mode);
          await id('coachStreamSend').click();
          await id('coachStreamText').filter({hasText:'Demo report response '+mode}).waitFor();
          assert.equal(await linked.count(),before+1,'report reply lost context');
          await linked.last().click();
          await id('coachStreamDialog-client').waitFor({state:'hidden'});
          assert.equal(await id('coachStreamArchive-client').count(),0,'archive is still on Day');
          await id('coachStreamOpen-client').click();
          const chat=id('coachStreamDialog-client');
          const archive=chat.getByTestId('coachStreamArchive-client');
          await archive.click();
          await id('coachStreamArchivedPeer-client').click();
          const history=id('coachArchivedDialog-client');
          await history.waitFor();
          assert.equal(await history.getByTestId('coachStreamText').count(),3,'archived dialogue is incomplete');
          for(const action of ['coachStreamInput','coachStreamReply','messageSwipeReply']) {
            assert.equal(await history.getByTestId(action).count(),0,'archive exposes '+action);
          }
          assert(await history.getByTestId('coachStreamReportLink').count() > 0,'client lost a link to their own report date');
          await p.keyboard.press('Escape');
          await history.waitFor({state:'hidden'});
          await chat.waitFor();
          await archive.click();
          await chat.getByTestId('coachStreamClose').click();
          await chat.waitFor({state:'hidden'});
          assert.equal(await id('coachStreamArchive-client').count(),0,'archive returned to Day');
        }
        await id('tab-profile').click();
        if(!await id('openHelp').isVisible()) await id('profileSection-account').click();
        await id('openHelp').click();
        await id('help-comment').click();
        assert(await p.getByText(lang==='ru'?'В демо отправки на сервер нет.':'Demo messages are not sent to the server.',{exact:false}).count());
        await id('help-curator').click();
        await p.getByText(lang==='ru'?/в закреплённой карточке клиента/:/in the pinned client card/).first().waitFor();
        await p.getByText(lang==='ru'?/в свёрнутом архиве/:/in a collapsed archive/).first().waitFor();
        await id('helpBack').click();
        if(!await id('openWiki').isVisible()) await id('profileSection-account').click();
        await id('openWiki').click();
        await id('wiki').waitFor();
        await id('wikiBack').click();
      } finally { await context.close(); }
      const coach = await browser.newContext({viewport:{width:lang==='ru'?390:1024,height:600},hasTouch:true,timezoneId:'Europe/Moscow',locale:lang==='ru'?'ru-RU':'en-GB'});
      try {
        await coach.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort());
        await coach.addInitScript(()=>{
          // Seed one received client reply to yesterday's demo comment.
          const day=new Date();
          day.setDate(day.getDate()-1);
          const date=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Moscow'}).format(day);
          localStorage.setItem('balans_demo_client_comment_replies',JSON.stringify([
            {id:'qa-swipe-client',commentId:'demo-'+date,text:'QA client reply for gesture',createdAt:date+'T18:00:00Z'},
          ]));
        });
        const p=await coach.newPage(), id=k=>p.getByTestId(k);
        await p.goto(origin+'/?messages=stream');
        await id('startCurator').waitFor();
        for(const doc of ['terms','privacy','consent']) await id('consent-'+doc).click();
        await id('startCurator').click();
        await id('curatorWorkspace').waitFor();
        await p.locator('[data-testid^="curatorReceived-"]').first().click();
        const dialog=id('coachStreamDialog-coach');
        if (lang === 'en') {
          const pinned = id('curatorPinnedClient');
          await pinned.getByTestId('coachStreamOpen-coach').waitFor();
          await pinned.getByTestId('coachStreamFromReport').waitFor();
          const header = await pinned.boundingBox();
          const name = await pinned.getByTestId('curatorSelectedClientName').boundingBox();
          const messages = await pinned.getByTestId('coachStreamOpen-coach').boundingBox();
          const comment = await pinned.getByTestId('coachStreamFromReport').boundingBox();
          const dashboardDate = await id('curatorDashboardDate').boundingBox();
          const title = await id('curatorDashboardTitle').boundingBox();
          const invite = await id('curatorInviteToggle').boundingBox();
          assert(title && dashboardDate && Math.abs(title.y+title.height/2-dashboardDate.y-dashboardDate.height/2)<=2,
            'dashboard date must be in the title row');
          assert(header && invite && header.y-invite.y-invite.height<16, 'client card must start just under the invite row');
          assert.equal(await id('curatorDashboardTop').getByTestId('curatorDashboardSummary').count(),0);
          await id('curatorDashboard').getByTestId('curatorDashboardSummary').waitFor();
          await id('curatorDashboard').getByTestId('curatorToolsToggle').click();
          assert(Math.abs((await pinned.boundingBox()).y-header.y)<=1, 'dashboard actions moved the client card');
          await id('curatorDashboard').getByTestId('curatorToolsToggle').click();
          assert(name && messages && comment && messages.x>name.x && Math.abs(messages.y-comment.y)<=2 &&
            Math.abs((messages.x+comment.x+comment.width)/2-(header.x+header.width/2))<=4,
            'client actions must be in one centered row beside the name');
          const detail = id('curatorDetailScroll');
          await detail.evaluate(el => { el.scrollTop = el.scrollHeight; });
          assert((await detail.evaluate(el => el.scrollTop)) > 0, 'details must be scrollable');
          const scrolled = await pinned.boundingBox();
          assert(header && scrolled && Math.abs(scrolled.y - header.y) <= 1, 'client header moved with details');
          // The active client can open general messages while scrolled away from the top.
          await pinned.getByTestId('coachStreamOpen-coach').click();
          await dialog.waitFor();
          assert.equal(await id('messageQuote').count(), 0, 'general messages unexpectedly selected a report');
          await dialog.getByTestId('coachStreamClose').click();
          await dialog.waitFor({state:'hidden'});
        }
        await id('coachStreamFromReport').click();
        await dialog.waitFor();
        await id('messageQuote').waitFor();
        const prior = await id('coachStreamReportLink').count();
        await id('coachStreamInput').fill('Demo linked coach');
        await id('coachStreamSend').click();
        await id('coachStreamText').filter({hasText:'Demo linked coach'}).waitFor();
        assert.equal(await id('coachStreamReportLink').count(),prior+1);
        await id('coachStreamInput').fill('Demo plain coach ' + 'A longer synthetic message to give the conversation real overflow. '.repeat(26));
        await id('coachStreamSend').click();
        await id('coachStreamText').filter({hasText:'Demo plain coach'}).waitFor();
        assert.equal(await id('coachStreamReportLink').count(),prior+1);
        await id('coachStreamReportLink').last().click();
        await dialog.waitFor({state:'hidden'});
        await id('coachStreamOpen-coach').click();
        await id('coachStreamText').filter({hasText:'Demo linked coach'}).waitFor();
        await id('coachStreamText').filter({hasText:'Demo plain coach'}).waitFor();
        const streamScroll=id('coachStreamDialog-coachScroll');
        await checkConversationAtEnd(streamScroll);
        const received=id('messageSwipeReply').filter({hasText:'QA client reply for gesture'});
        await received.waitFor();
        const priorMessages=await id('coachStreamText').count();
        await dragMessage(coach,p,received,-78,2,true);
        await id('messageQuote').getByText(/QA client reply for gesture/).waitFor();
        assert.equal(await id('coachStreamText').count(),priorMessages);
        await id('messageQuote').getByRole('button').click();
        await streamScroll.evaluate(el=>{ el.scrollTop=0; });
        // Give the scroll handler a frame before appending a message at the far end.
        await p.waitForTimeout(100);
        await id('coachStreamInput').fill('Demo additional coach message');
        await id('coachStreamSend').click();
        await id('coachStreamText').filter({hasText:'Demo additional coach message'}).waitFor();
        await p.waitForTimeout(100);
        assert((await streamScroll.evaluate(el=>el.scrollTop))<=2,'a new message jumped away from earlier messages');
        await id('coachStreamClose').click();
        await dialog.waitFor({state:'hidden'});
        if (await id('curatorBackToClients').isVisible()) await id('curatorBackToClients').click();
        await id('curatorOpenClient-c2').click();
        await id('coachStreamOpen-coach').click();
        await dialog.waitFor();
        assert.equal(await id('coachStreamText').filter({hasText:'Demo plain coach'}).count(),0,'message leaked to another client');
        await id('coachStreamClose').click();
        await dialog.waitFor({state:'hidden'});
        assert.equal(await id('coachStreamArchive-coach').count(),0,'archive is exposed outside the conversation');
        await id('coachStreamOpen-coach').click();
        await dialog.waitFor();
        await dialog.getByTestId('coachStreamArchive-coach').click();
        await dialog.getByTestId('coachStreamArchivedPeer-coach').click();
        const archivedDialog=id('coachArchivedDialog-coach');
        await archivedDialog.waitFor();
        assert.equal(await archivedDialog.getByTestId('coachStreamText').count(),3,'coach lost archived comments or replies');
        assert.equal(await archivedDialog.getByTestId('coachStreamInput').count(),0,'archived coach can compose');
        assert.equal(await archivedDialog.getByTestId('coachStreamReply').count(),0,'archived coach can reply');
        assert.equal(await archivedDialog.getByTestId('coachStreamReportLink').count(),0,'archive grants coach a report link');
        await archivedDialog.getByTestId('coachStreamClose').click();
        await archivedDialog.waitFor({state:'hidden'});
        await dialog.waitFor();
      } finally { await coach.close(); }
      console.info('QA_COACH_STREAM '+lang+': plain and linked messages, date link, separate clients, read-only archive on both sides');
    }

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
        assert.equal(await id('startLocal').count(),0,'anonymous diary entry still exists');
        for(const consent of ['terms','privacy','consent']) await id('consent-'+consent).click();
        await id('startDemo').click();
        await page.locator('[data-testid=onbNext], [data-testid=tab-day]').first().waitFor();
        if(await id('onbNext').count()) {
          await id('onbNext').click();
          await id('onbErrors').waitFor();
          assert(!await id('onbDone').count(), 'anonymous/demo onboarding accepted an unconfirmed sex');
          await id('onbSex').getByRole('button').first().click();
          await id('onbNext').click();
          await id('onboardingGoalChoice').waitFor();
          assert.equal(await id('onboardingPlanCalories').count(),0,'onboarding selected an implicit goal');
          await id('onbDone').evaluate(el=>el.click());
          assert.equal(await id('tab-day').count(),0,'onboarding finished without a confirmed goal');
          const choices = id('onboardingGoalChoice').getByRole('button');
          const deficitPace = id('onboardingDeficitPace');
          assert.equal(await deficitPace.count(), 0, 'deficit note shown before goal choice');
          if (viewport.id === 'phone') {
            for (const option of [1, 2]) {
              await choices.nth(option).click();
              assert.equal(await deficitPace.count(), 0, 'deficit note leaked to another goal');
            }
          }
          await choices.first().click();
          await deficitPace.waitFor();
          const paceText = await deficitPace.innerText();
          assert.match(paceText, lang === 'ru' ? /0,5\s*% массы тела в неделю.*Профиле/ : /0\.5\s*% of body weight per week.*Profile/);
          const shownTarget = await id('onboardingPlanCalories').innerText();
          await id('onbDone').click();
          await id('diaryQualityInfo').click();
          const diaryTarget = await id('diaryTarget').innerText();
          assert(diaryTarget.includes(shownTarget), 'starting plan was not carried into the diary');
          await id('diaryReliabilityClose').click();
          await id('diaryReliabilityDialog').waitFor({state:'hidden'});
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
          const weeklyGoal = mode === 0 ? '10' : '12';
          if (viewport.id === 'phone') {
            if (!await id('workoutGoal').isVisible()) await id('profileSection-goals').click();
            const input = id('workoutGoal');
            await input.fill('');
            await input.pressSequentially(weeklyGoal);
            assert.equal(await input.inputValue(), weeklyGoal, 'weekly goal capped or first digit changed during input');
            await input.blur();
            assert.equal(await input.inputValue(), weeklyGoal, 'weekly goal did not save above seven');
          }
          await id('tab-day').click();
          await id('diaryProgress').waitFor();
          if (viewport.id === 'phone' && mode === 1) {
            await id('weekCount').waitFor();
            assert.match(await id('weekCount').innerText(), /(?:из|of) 12(?:\s|$)/);
            await id('weekHint').waitFor();
            assert.match(await id('weekHint').innerText(), /(?:План тренировок на неделю|Weekly workout goal): 12/);
          }
          await id('diaryReliabilityCompact').waitFor();
          assert.equal(await id('diaryTarget').count(),0,'collapsed reliability leaked the target row');
          assert.equal(await id('diaryCoverage').count(),0,'collapsed reliability leaked the coverage row');
          const header=await id('diaryReliabilityHeader').boundingBox();
          const bar=await id('diaryReliabilityStrip').boundingBox();
          const compact=await id('diaryReliabilityCompact').boundingBox();
          const info=await id('diaryQualityInfo').boundingBox();
          assert(header && bar && compact && info,'compact reliability parts missing');
          assert(Math.abs(header.y+header.height-bar.y)<=1,'blank row between heading and coverage bar');
          assert(compact.height<=48 && compact.height>=44,'reliability is not two compact rows');
          assert(Math.abs(compact.x+compact.width-(info.x+info.width))<=1,'reliability i is not right-aligned');
          assert.equal(await id('diaryReliabilityStrip').evaluate(el=>el.children.length),28,'lost 28-day history segments');
          // Exactly one food entry in the two current diary modes; all input methods share its dialog.
          assert.equal(await id('addFood').count(),0,'duplicate top food entry');
          assert.equal(await id('dayManualEntry').count(),0,'duplicate inline manual nutrition editor');
          assert.equal(await id('advancedNutritionMenu').count(),mode===1?1:0,'Advanced food entry count');
          assert.equal(await id('chill-food').count(),mode===0?1:0,'Light food entry count');
          if(mode===1) {
            assert.equal(await id('dayNutritionSummary').getByRole('button').count(),0,'nutrition summary must be informational');
            assert.equal(await id('kcal').count(),0,'inline calorie input remains');
          }
          if(viewport.id==='phone' || viewport.id==='narrow-fold') {
            await id(mode===0?'chill-food':'advancedNutritionMenu').click();
            await id('dayFoodDialog').waitFor();
            for(const entry of ['openOwnFoodTracker','openPhotoLab','fatsecretToday','importCsv','foodManualKcal','foodManual-protein','foodManual-fat','foodManual-carbs','foodManualSave']) await id(entry).waitFor();
            await id('foodDialogCancel').click();
            await id('dayFoodDialog').waitFor({state:'hidden'});
          }
          await id('diaryQualityInfo').scrollIntoViewIfNeeded();
          const originalScroll=await page.evaluate(()=>scrollY);
          const originalCard=await id('diaryReliabilityCompact').boundingBox();
          await id('diaryQualityInfo').click();
          await id('diaryReliabilityDialog').waitFor();
          await id('diaryReliabilityDetails').waitFor();
          assert.equal((await id('diaryReliabilityCompact').boundingBox()).height,originalCard.height,'modal resized reliability card');
          assert.equal(await page.evaluate(()=>scrollY),originalScroll,'reliability overlay scrolled the page');
          await id('diaryCoverage').waitFor();
          const target=await id('diaryTarget').innerText();
          if(mode===0) firstTarget=target;
          else assert.equal(target,firstTarget,'mode switch changed calorie target');
          const bounds=await id('diaryProgress').boundingBox();
          assert(bounds && bounds.x>=-2 && bounds.x+bounds.width<=width+2,'summary horizontally clipped');
          if(viewport.id==='phone') {
            if(mode===0) await page.mouse.click(3,3); // outside the centered sheet
            else await page.keyboard.press('Escape');
          } else await id('diaryReliabilityClose').click();
          await id('diaryReliabilityDialog').waitFor({state:'hidden'});
          assert.equal(await page.evaluate(()=>scrollY),originalScroll,'closing the overlay jumped the page');
          await id('openCalendar').click();
          await id('calCoverageLegend').waitFor();
          await id('calClose').click();
          if (viewport.id === 'phone') {
            await id('diaryCalendarDialog').waitFor({state:'hidden'});
            const headerHeight = () => id('sharedDiaryHeader').evaluate(el => el.getBoundingClientRect().height);
            const beforeDraft = await headerHeight();
            await id(mode === 0 ? 'chillNextDay' : 'nextDay').click();
            await id('futureDayBanner').waitFor();
            assert.equal(await headerHeight(), beforeDraft, 'draft shifted the diary');
            const badge = await id('futureDayBanner').boundingBox();
            const calendar = await id('openCalendar').boundingBox();
            assert(badge && calendar && badge.x + badge.width < calendar.x &&
              Math.abs(badge.y + badge.height / 2 - calendar.y - calendar.height / 2) < 1);
            assert(await id(mode === 0 ? 'chillSendReport' : 'sendReport').isDisabled());
            await id('diaryDateButton').click();
            await id('futureDayBanner').waitFor({state:'hidden'});
          }
          // The viewport changes on the same page, as when a passport foldable opens/closes.
          // Preserve the selected date and target, without relaunching or resetting the diary.
          if(viewport.id.startsWith('passport-')) {
            const dateId=mode===0?'chillSelectedDate':'advancedSelectedDate';
            const selectedDate=await id(dateId).innerText();
            const other=viewport.id==='passport-folded'?{width:760,height:620}:{width:440,height:620};
            await page.setViewportSize(other);
            await id('diaryProgress').waitFor();
            await id('diaryQualityInfo').click();
            assert.equal(await id('diaryTarget').innerText(),target,'fold resize changed calorie target');
            await id('diaryReliabilityClose').click();
            await id('diaryReliabilityDialog').waitFor({state:'hidden'});
            assert.equal(await id(dateId).innerText(),selectedDate,'fold resize changed selected day');
            const resized=await id('diaryProgress').boundingBox();
            assert(resized && resized.x>=-2 && resized.x+resized.width<=other.width+2,'fold resize clipped diary summary');
            await id('openCalendar').click();
            await id('calCoverageLegend').waitFor();
            await id('calClose').click();
            await page.setViewportSize({width,height});
            await id('diaryQualityInfo').click();
            assert.equal(await id('diaryTarget').innerText(),target,'return resize changed calorie target');
            await id('diaryReliabilityClose').click();
            await id('diaryReliabilityDialog').waitFor({state:'hidden'});
          }
          if(viewport.id==='phone') {
            assert.equal(await id('coachReplyPanel').count(),0,'duplicate bottom reply panel');
            await id('coachReplyBanner').click();
            await id('coachReplyDialog').waitFor();
            const sent = await id('coachReplyDialogTime').innerText();
            assert(/\b\d{2}:\d{2}\b/.test(sent),'coach message has no local send time');
            assert(sent.includes(lang==='ru'?'Отправлено:':'Sent:'),'coach time is not localized');
            const oldReplies=await id('clientReplySentTime').count();
            assert.equal(await id('clientReplyInput').count(),1,'the report has more than one composer');
            await id('clientReplyOpen').click();
            await id('messageQuote').waitFor();
            await id('messageEmojiToggle').click();
            await id('messageEmoji-0').click();
            assert.equal(await id('clientReplyInput').inputValue(),'👍','emoji was not inserted in the draft');
            assert.equal(await id('clientReplySentTime').count(),oldReplies,'emoji sent a message without confirmation');
            for (const [index, emoji, ru, en] of [
              [6, '😭', 'Громко плачу', 'Crying'], [7, '😁', 'Улыбаюсь', 'Grinning'], [8, '🫪', 'Подглядываю', 'Peeking'],
            ]) {
              await id('clientReplyInput').fill('');
              await id('messageEmojiToggle').click();
              const option = id('messageEmoji-' + index);
              assert.equal(await option.getAttribute('aria-label'), lang === 'ru' ? ru : en);
              await option.click();
              assert.equal(await id('clientReplyInput').inputValue(), emoji, 'new emoji was not inserted');
              assert.equal(await id('clientReplySentTime').count(), oldReplies, 'new emoji sent a message');
            }
            await id('clientReplyInput').fill('👍 QA synthetic client reply');
            const originalDate = await id('coachReplyDialogDate').innerText();
            await page.locator('[data-testid^="coachReplyPick-"]').first().click();
            assert.equal(await id('clientReplyInput').inputValue(),'','draft leaked to another report');
            await page.locator('[data-testid^="coachReplyPick-"]').first().click();
            assert.equal(await id('coachReplyDialogDate').innerText(),originalDate);
            assert.equal(await id('clientReplyInput').inputValue(),'👍 QA synthetic client reply','draft lost when switching report date');
            await id('clientReplySend').click();
            const stamp=id('clientReplySentTime').nth(oldReplies);
            await stamp.waitFor();
            assert(/\b\d{2}:\d{2}\b/.test(await stamp.innerText()),'client reply has no send time');
            const reportLabel=await id('coachReplyDialogDate').innerText();
            const other=page.locator('[data-testid^="coachReplyPick-"]').first();
            await other.click();
            assert.notEqual(await id('coachReplyDialogDate').innerText(),reportLabel,'date picker stayed on same thread');
            await other.click();
            await stamp.waitFor();
            assert.equal(await id('coachReplyDialogDate').innerText(),reportLabel,'cannot return to previous thread');
            await id('coachReplyClose').click();
            await id('coachReplyDialog').waitFor({state:'hidden'});
          }
          await id('tab-fact').click();
          await id('factDate').waitFor();
          if (viewport.id==='phone' || viewport.id==='narrow-fold') {
            await id('factForecastInfo').click();
            const forecast = await id('factForecastExplanation').innerText();
            assert(forecast.includes(lang==='ru'?'темп действующей планки':'pace from your active target'));
            assert(!forecast.includes('50'), 'forecast confuses date with expenditure smoothing');
            await id('factForecastInfoClose').click();
            await id('factForecastInfoDialog').waitFor({state:'hidden'});
            await id('factEstimateInfo').click();
            await page.getByText(lang==='ru'?/ограничено 50 ккал/:/at most 50 kcal/).waitFor();
            await id('factEstimateInfoClose').click();
            await id('factEstimateInfoDialog').waitFor({state:'hidden'});
          }
          await id('tab-charts').click();
          await id('chartsPeriodSelect').waitFor();
          if(viewport.id==='phone') {
            const [download]=await Promise.all([page.waitForEvent('download'),id('chartExportPng').first().click()]);
            const png=fs.readFileSync(await download.path());
            assert.match(download.suggestedFilename(),/\.png$/);
            assert.equal(png.readUInt32BE(16),1536);
            assert.equal(png.readUInt32BE(20),820);
            const rgb=await page.evaluate(async source=>{
              const img=new Image(); img.src=source; await img.decode();
              const ctx=document.createElement('canvas').getContext('2d');
              ctx.drawImage(img,0,0);return Array.from(ctx.getImageData(1,1,1,1).data);
            },'data:image/png;base64,'+png.toString('base64'));
            assert.deepEqual(rgb,[8,11,16,255],'PNG lacks the opaque Activity Balance background');
            const [print]=await Promise.all([page.waitForEvent('popup'),id('chartExportPdf').first().click()]);
            try {
              const sheet=print.locator('body > svg');
              await sheet.waitFor();
              assert.match(await sheet.textContent(),/Activity Balance/);
              assert.match(await sheet.textContent(),lang==='ru'?/Вес и тренд/:/Weight and trend/i);
              assert.equal(await sheet.locator('svg[aria-hidden="true"]').count(),1,'print export lost its logo');
              const pdf=await print.pdf({printBackground:true,preferCSSPageSize:true});
              assert.equal(pdf.subarray(0,5).toString(),'%PDF-');
              assert(pdf.length>3000,'print export produced a blank PDF');
              if(process.env.AB_EXPORT_VERIFY_DIR) {
                fs.writeFileSync(path.join(process.env.AB_EXPORT_VERIFY_DIR,`chart-${lang}-${mode}.png`),png);
                fs.writeFileSync(path.join(process.env.AB_EXPORT_VERIFY_DIR,`chart-${lang}-${mode}.pdf`),pdf);
              }
            } finally { await print.close(); }
          }
          await id('tab-profile').click();
          if (viewport.id==='phone') {
            if(!await id('openHelp').isVisible()) await id('profileSection-account').click();
            await id('openHelp').click();
            await page.getByText(lang==='ru'?'Когда появляются недельные подсказки?':'When do weekly tips appear?', {exact:true}).click();
            await page.getByText(lang==='ru'?/откладывает ту же подсказку на 28 дней/:/hides the same tip for the same goal for 28 days/).waitFor();
            await id('faq-11').click();
            await page.getByText(lang==='ru'?/прочитанные остаются доступны/:/read threads remain available/).waitFor();
            await page.getByText(lang==='ru'?'Можно ли по динамике набора узнать, сколько мышц прибавилось?':'Can weight gain trends show how much muscle I gained?',{exact:true}).click();
            await page.getByText(lang==='ru'?/Безжировая масса включает воду и другие ткани/:/Fat-free mass includes water and other tissues/).waitFor();
            await id('helpBack').click();
          }
          console.info('QA153_BROWSER '+JSON.stringify({device:viewport.id,width,height,lang,mode:mode===0?'Light':'Advanced',target}));
        }
        // Reproduce manual acceptance: typing is a draft, completed input adopts
        // once, repeated recalc does not append an identical same-day revision.
        // Exercise both languages at a phone viewport, on local demo data only.
        if(viewport.id==='phone') {
          if(!await id('goalMode').isVisible()) await id('profileSection-goals').click();
          await id('goalMode').waitFor();
          const toggle=id('planHistoryToggle');
          await toggle.waitFor();
          const count=async()=>Number((await toggle.innerText()).match(/\((\d+)\)/)?.[1]);
          const start=await count();
          assert(Number.isFinite(start)&&start>0,'missing initial adopted plan');
          const kcal=id('goalKcal');
          await kcal.waitFor();
          await kcal.fill('');
          await kcal.pressSequentially('2500');
          assert.equal(await count(),start,'typing created intermediate plan revisions');
          await kcal.press('Tab');
          await page.waitForFunction(n=>Number(document.querySelector('[data-testid="planHistoryToggle"]')?.textContent?.match(/\((\d+)\)/)?.[1])===n,start+1);
          await id('goalRecalc').click();
          await id('goalRecalc').click();
          assert.equal(await count(),start+1,'unchanged recalc duplicated saved plan');
          assert.equal(await id('goalRecalcResult').innerText(),lang==='ru'?'Пересчёт выполнен, планка не изменилась':'Recalculated; the target is unchanged');
          await kcal.fill('2600');
          await kcal.press('Tab');
          await page.waitForFunction(n=>Number(document.querySelector('[data-testid="planHistoryToggle"]')?.textContent?.match(/\((\d+)\)/)?.[1])===n,start+2);
          await id('goalRecalc').click();
          assert.equal(await count(),start+2,'second unchanged recalc duplicated saved plan');
          await toggle.click();
          // Saved revision list is within the section body, not necessarily the header.
          assert((await page.locator('body').innerText()).includes(lang==='ru'?'История сохранённых планок':'Saved target history'));
          if(!await id('notify-comment').isVisible()) await id('profileSection-notifications').click();
          for(const kind of ['weigh','diary','comment','report','backup','weekly']) {
            await id('notify-'+kind).waitFor();
          }
          const weekday = id('notifyTime-weigh');
          const weekend = id('notifyTime-weighWeekend');
          await weekday.waitFor();
          await weekend.waitFor();
          assert.equal(await weekday.inputValue(), await weekend.inputValue(), 'default weekend time must match the weekday time');
          await weekday.fill('0615');
          assert.equal(await weekday.inputValue(), '06:15');
          assert.equal(await weekend.inputValue(), '08:00', 'weekday edit must not change the weekend');
          await weekend.fill('0930');
          assert.equal(await weekday.inputValue(), '06:15', 'weekend edit must not change the weekday');
          await id('notify-weigh').getByRole('button', { name: lang === 'ru' ? 'Выкл' : 'Off', exact: true }).click();
          await weekend.waitFor({ state: 'hidden' });
          await id('notify-weigh').getByRole('button', { name: lang === 'ru' ? 'Вкл' : 'On', exact: true }).click();
          assert.equal(await weekday.inputValue(), '06:15');
          assert.equal(await weekend.inputValue(), '09:30');
          const commentToggle = id('notify-comment');
          const enableComment = commentToggle.getByRole('button', { name: lang === 'ru' ? 'Вкл' : 'On', exact: true });
          const disableComment = commentToggle.getByRole('button', { name: lang === 'ru' ? 'Выкл' : 'Off', exact: true });
          // Seg renders the active option with bold text. React Native Web does
          // not consistently expose aria-selected on its button role.
          const waitSelected = label => page.waitForFunction(text => {
            const buttons = document.querySelectorAll('[data-testid="notify-comment"] [role="button"]');
            const button = Array.from(buttons).find(item => item.textContent.trim() === text);
            return button?.firstElementChild && getComputedStyle(button.firstElementChild).fontWeight === '700';
          }, label, { timeout: 5000 }).catch(error => {
            throw new Error(`[${lang}] expected selected notification option: ${label}`, { cause: error });
          });
          const onLabel = lang === 'ru' ? 'Вкл' : 'On';
          const offLabel = lang === 'ru' ? 'Выкл' : 'Off';
          await enableComment.click();
          await waitSelected(onLabel);
          await disableComment.click();
          await waitSelected(offLabel);
          await id('tab-day').click();
          await id('tab-profile').click();
          if(!await commentToggle.isVisible()) await id('profileSection-notifications').click();
          await disableComment.waitFor();
          await waitSelected(offLabel);
          console.info('QA153_ADOPTED_PLAN '+JSON.stringify({lang,initial:start,final:start+2,typingNoRevision:true,recalcNoDuplicate:true,notificationKinds:6,optOutPreserved:true}));
        }
        assert.deepEqual(errors,[],'uncaught browser errors');
      } finally { await context.close(); }
    }
    // Separate curator demo acceptance on desktop/laptop, with genuine reports and no cloud writes.
    const desktops=[{width:1280,height:720},{width:1366,height:768},{width:1440,height:900},{width:1920,height:1080},{width:2560,height:1440}];
    for(const viewport of desktops) for(const lang of ['ru','en']) {
      const context=await browser.newContext({viewport,locale:lang==='ru'?'ru-RU':'en-GB',timezoneId:lang==='ru'?'Europe/Moscow':'Europe/London',colorScheme:lang==='ru'?'light':'dark'});
      try {
        await context.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
        const page=await context.newPage();
        const errors=[];
        page.on('pageerror',error=>errors.push(error.message));
        const id=s=>page.getByTestId(s);
        const checkPopup=async (key, text, dismiss='button')=>{
          const button=id(key);
          const dialog=id(key+'Dialog');
          await button.scrollIntoViewIfNeeded();
          const scroll=()=>button.evaluate(el=>{
            const offsets=[];
            for(let node=el.parentElement;node;node=node.parentElement) {
              if(node.scrollHeight>node.clientHeight+1) offsets.push(node.scrollTop);
            }
            return offsets;
          });
          const before=await scroll();
          await button.click();
          await dialog.waitFor();
          await dialog.getByText(text).first().waitFor();
          assert.deepEqual(await scroll(),before,key+' moved or reflowed the underlying page');
          if(dismiss==='escape') await page.keyboard.press('Escape');
          else if(dismiss==='backdrop') await id('anchoredDialogBackdrop').click({position:{x:2,y:2}});
          else await id(key+'Close').click();
          await dialog.waitFor({state:'hidden'});
          assert.deepEqual(await scroll(),before,key+' changed scroll on close');
          assert.equal(await button.getAttribute('aria-expanded'),'false');
        };

        await page.goto(origin+'/?qaCuratorClients=50');
        await id('startCurator').waitFor();
        for(const consent of ['terms','privacy','consent']) await id('consent-'+consent).click();
        await id('startCurator').click();
        await id('curatorWorkspace').waitFor();
        const checkCuratorFilterGap=async () => {
          const chart=id('curatorClientCharts');
          if (!await chart.isVisible()) await id('curatorChartsToggle').click();
          await chart.waitFor();
          const periods=await chart.getByTestId('chartsPeriodSelect').boundingBox();
          const metrics=await chart.getByTestId('chartsMetricSelect').boundingBox();
          assert(periods && metrics && metrics.y - (periods.y + periods.height)>=5,
            'curator charts need a visible gap between periods and metrics');
        };
        await id('curatorListDetail').waitFor();
        const dashboardSummary=id('curatorDashboardSummary');
        const diaryBox=await id('curatorMyDiary').boundingBox();
        const summaryBox=await dashboardSummary.boundingBox();
        const summaryHeight=await dashboardSummary.evaluate(el=>({line:parseFloat(getComputedStyle(el).lineHeight), scroll:el.scrollHeight}));
        assert.equal((await dashboardSummary.innerText()).trim().split('\n').length,2,'wide client summary needs two fixed lines');
        assert(diaryBox && summaryBox && summaryBox.x>=diaryBox.x+diaryBox.width &&
          Math.abs(diaryBox.y+diaryBox.height/2-summaryBox.y-summaryBox.height/2)<=2 &&
          Math.abs(summaryBox.height-summaryHeight.line*2)<=2 && summaryHeight.scroll<=summaryBox.height+1,
          'client summary must fit beside the diary button without wrapping or shifting');
        const titleBox = await id('curatorDashboardTitle').boundingBox();
        const inviteBox = await id('curatorInviteToggle').boundingBox();
        assert(titleBox && inviteBox && titleBox.x + titleBox.width < inviteBox.x &&
          Math.abs(titleBox.y + titleBox.height / 2 - inviteBox.y - inviteBox.height / 2) <= 2,
          'wide invite action is not on the right of the heading row');
        const leftFilters = await Promise.all(['curatorNewClientsFilter','curatorAttentionFilter'].map(key => id(key).boundingBox()));
        const reports = await id('curatorNewReports').boundingBox();
        assert(reports && leftFilters.every(box => box && box.y + box.height <= reports.y), 'filters must precede reports');
        assert.equal(await id('curatorClientCard').count(),50,'long list fixture missing');
        const received=page.locator('[data-testid^="curatorReceived-"]').first();
        await received.waitFor();
        const reportId=await received.getAttribute('data-testid');
        const date=reportId.replace('curatorReceived-','');
        await received.click();
        await id('curatorDetailTwoColumns').waitFor();
        await checkCuratorFilterGap();
        await id('curatorReportSummary').waitFor();
        const balance = await id('curatorEnergyBalance').boundingBox();
        const info = await id('curatorBalanceInfo').boundingBox();
        assert(balance && info && info.y - balance.y < 12 && balance.height < 100, 'balance help should sit in the compact heading');
        await id('curatorNutritionTable').waitFor();
        if(viewport.width===1280) {
          await id('curatorReliabilityCompact').waitFor();
          assert.equal(await id('curatorReliabilityDetails').count(),0,'curator reliability starts expanded');
          const compact=await id('curatorReliabilityCompact').boundingBox();
          assert(compact && compact.height>=44 && compact.height<=48,'curator reliability is not compact');
          await id('curatorReliabilityInfo').click();
          await id('curatorReliabilityDialog').waitFor();
          await id('curatorReliabilityDetails').waitFor();
          await id('curatorReliabilityClose').click();
          await id('curatorReliabilityDialog').waitFor({state:'hidden'});
          const plan=await id('curatorProgressPlan').innerText();
          assert(!/заполните профиль|fill (in|out) your profile/i.test(plan),'coach progress blamed the owner profile');
        }
        await id('curatorCommentInput').waitFor();
        const reportDate=await id('curatorActiveReportDate').innerText();
        const sidebar=await id('curatorDashboard').boundingBox();
        const detail=await id('curatorClientDetail').boundingBox();
        const report=await id('curatorReportPane').boundingBox();
        const analytics=await id('curatorAnalyticsPane').boundingBox();
        assert(sidebar&&detail&&sidebar.x+sidebar.width<=detail.x+2,'client list overlaps details');
        assert(report&&analytics&&report.x+report.width<=analytics.x+2,'report overlaps analytics');
        assert(detail.x+detail.width<=viewport.width+2,'details clipped');
        await id('curatorDiaryDate').click();
        await id('cal-'+date).click();
        assert.equal(await id('curatorActiveReportDate').innerText(),reportDate);
        const priorComments=await id('curatorCommentTime').count();
        await id('messageEmojiToggle').click();
        await id('messageTemplate-0').click();
        assert.equal(await id('curatorCommentInput').inputValue(),lang==='ru'?'Отчёт посмотрел':'I’ve reviewed the report','quick phrase was not inserted in the draft');
        assert.equal(await id('curatorCommentTime').count(),priorComments,'quick phrase was sent without confirmation');
        await id('curatorCommentInput').fill('QA synthetic coach message');
        await id('curatorCommentSend').click();
        const stamp=id('curatorCommentTime').nth(priorComments);
        await stamp.waitFor();
        assert(/\b\d{2}:\d{2}\b/.test(await stamp.innerText()),'curator workspace message lost its send time');
        await id('curatorCommentInput').fill('QA local draft');
        await page.setViewportSize({width:760,height:620});
        await id('curatorSequential').waitFor();
        assert.equal(await id('curatorActiveReportDate').innerText(),reportDate,'resize lost selected report');
        if(viewport.width===1280) {
          await page.setViewportSize({width:390,height:680});
          await id('curatorDetailPhone').waitFor();
          await checkCuratorFilterGap();
          await checkPopup('curatorBalanceInfo',lang==='ru'?/съедено минус расчётный расход/:/intake minus estimated expenditure/);
          await id('curatorOpenConversation').click();
          const dialog=id('curatorConversationDialog');
          await dialog.waitFor();
          assert.equal(await dialog.getByTestId('curatorCommentInput').inputValue(),'QA local draft','phone dialog lost draft');
          await dialog.getByTestId('messageEmojiToggle').click();
          await dialog.getByTestId('messageEmoji-8').click();
          assert((await dialog.getByTestId('curatorCommentInput').inputValue()).includes('🫪'),'phone composer did not insert emoji');
          await dialog.getByTestId('curatorCommentInput').fill('QA local draft');
          await id('curatorConversationClose').click();
          await dialog.waitFor({state:'hidden'});
        }
        await page.setViewportSize(viewport);
        await id('curatorDetailTwoColumns').waitFor();
        assert.equal(await id('curatorCommentInput').inputValue(),'QA local draft','resize lost unsent comment');
        if(viewport.width===1280) {
          await checkPopup('curatorBalanceInfo',lang==='ru'?/съедено минус расчётный расход/:/intake minus estimated expenditure/);
          const progressHeading=id('curatorProgressHeading');
          await progressHeading.getByTestId('curatorAnalysisInfo').waitFor();
          await id('curatorChartsToggle').click();
          await id('curatorClientCharts').waitFor({state:'hidden'});
          await checkPopup('curatorAnalysisInfo',lang==='ru'?/Расход, надёжность и исключённые дни/:/Expenditure, reliability and excluded days/,'escape');
          await id('curatorClientCharts').waitFor({state:'hidden'});
          await id('curatorChartsToggle').click();
          await id('chartsAllToggle').click();
          for(const metric of ['weight','energy','trajectory','fat','volumes']) {
            const key='curatorChartHelp-'+metric;
            if (await id(key).count()) await checkPopup(key,lang==='ru'?/Закрыть/:/Close/,metric==='weight'?'backdrop':'button');
          }
          await id('chartsAllToggle').click();
        }
        // Verify actual scroll containers, not a synthetic DOM-only list.
        const left=id('curatorDashboard'), right=id('curatorDetailScroll');
        const metrics=el=>({top:el.scrollTop,height:el.clientHeight,full:el.scrollHeight});
        const a=await left.evaluate(metrics);
        assert(a.full>a.height+100,'50 clients should overflow left pane');
        const beforeRight=await right.evaluate(metrics);
        const shellBefore=await id('shellScroll').evaluate(metrics);
        await left.evaluate(el=>{el.scrollTop=el.scrollHeight;});
        await page.waitForTimeout(120);
        const leftEnd=await left.evaluate(metrics);
        assert(leftEnd.top>100,'left did not scroll');
        assert.equal((await right.evaluate(metrics)).top,beforeRight.top,'list scroll moved report');
        assert.equal((await id('shellScroll').evaluate(metrics)).top,shellBefore.top,'list scroll moved shell');
        assert.equal(await id('curatorActiveReportDate').innerText(),reportDate,'list scroll changed selection');
        if(viewport.width===1280) {
          await id('curatorOpenClient-c6').click();
          if (!await id('curatorClientCharts').isVisible()) await id('curatorChartsToggle').click();
          await id('curatorGainDetails').waitFor();
          assert.match(await id('curatorGainDetails').innerText(),lang==='ru'?/Жировая масса:\s*≈/:/Fat mass:\s*≈/);
          await id('curatorGainDetails').locator('svg').first().waitFor();
          await checkPopup('curatorGainInfo',lang==='ru'?/это не показатель прироста мышц/:/not a measure of muscle gain/);
          await id('curatorDashboard').evaluate(el=>{el.scrollTop=el.scrollHeight;});
        }
        const last=page.locator('[data-testid^="curatorOpenClient-"]').last();
        await last.scrollIntoViewIfNeeded();
        const beforeSelect=(await left.evaluate(metrics)).top;
        const lastId=await last.getAttribute('data-testid');
        const lastName=(await last.innerText()).split('\n')[0];
        await last.click();
        await page.waitForFunction(testId=>document.querySelector('[data-testid="'+testId+'"]')?.getAttribute('aria-pressed')==='true',lastId);
        assert((await id('curatorClientDetail').innerText()).includes(lastName),'selected report does not belong to clicked client');
        assert(Math.abs((await left.evaluate(metrics)).top-beforeSelect)<=2,'selection reset list scroll');
        assert.equal((await id('shellScroll').evaluate(metrics)).top,shellBefore.top,'selection moved shell');
        const leftAfter=(await left.evaluate(metrics)).top;
        const rightSize=await right.evaluate(metrics);
        if(rightSize.full>rightSize.height+5) {
          await right.evaluate(el=>{el.scrollTop=el.scrollHeight;});
          await page.waitForTimeout(120);
          assert((await right.evaluate(metrics)).top>0,'report pane did not scroll');
          assert.equal((await left.evaluate(metrics)).top,leftAfter,'report scroll moved list');
        }
        await id('curatorAttentionFilter').click();
        assert((await id('curatorClientCard').count())<=50,'attention filter invalid');
        await id('curatorAttentionFilter').click();
        assert.equal(await id('curatorClientCard').count(),50);
        assert.deepEqual(errors,[],'uncaught curator browser errors');
        console.info('QA153_CURATOR '+JSON.stringify({...viewport,lang,reportDate,layout:'list+report+analytics',resize:true,draftPreserved:true,clients:50,independentScroll:true}));
      } finally { await context.close(); }
    }
  } finally { await browser.close(); await new Promise(resolve=>server.close(resolve)); }
}
main().catch(error=>{console.error(error);process.exitCode=1;});
