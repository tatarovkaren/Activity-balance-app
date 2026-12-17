// Local-only smoke: disposable browser profiles and demo entries; no cloud request is allowed.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { chromium } = require('playwright');
const dist = path.resolve(__dirname, '../dist');
const mime = { '.html':'text/html','.js':'application/javascript','.json':'application/json','.png':'image/png','.svg':'image/svg+xml','.woff2':'font/woff2' };

async function run() {
  const server = http.createServer((req,res) => {
    const name = decodeURIComponent(new URL(req.url,'http://localhost').pathname);
    let file = path.resolve(dist,'.'+name);
    if (!file.startsWith(dist+path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) file=path.join(dist,'index.html');
    res.setHeader('Content-Type',mime[path.extname(file)] || 'application/octet-stream');
    fs.createReadStream(file).pipe(res);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:'+server.address().port;
  const browser = await chromium.launch({headless:true});
  try {
    for (const lang of ['ru','en']) {
      const width = lang === 'ru' ? 277 : 390;
      const context = await browser.newContext({ viewport: { width,height:900 }, locale:lang==='ru'?'ru-RU':'en-GB', timezoneId:'Europe/Moscow' });
      try {
        await context.route('**/*', route => route.request().url().startsWith(origin+'/') ? route.continue() : route.abort());
        const p = await context.newPage(), id = key => p.getByTestId(key);
        p.setDefaultTimeout(10000);
        await p.clock.install({time:new Date('2027-01-09T10:00:00Z')});
        await p.goto(origin);
        await id('startDemo').waitFor();
        for (const key of ['terms','privacy','consent']) await id('consent-'+key).click();
        await id('startDemo').click();
        await id('onbSex').getByRole('button').first().click();
        await id('onbNext').click();
        await id('onboardingGoalChoice').getByRole('button').first().click();
        await id('onbDone').click();
        await id('tab-profile').click();
        if (!await id('uiMode').isVisible()) await id('profileSection-appearance').click();
        await id('uiMode').getByRole('button').nth(1).click();
        await id('tab-day').click();
        await id('steps').fill('1234');
        await id('steps').press('Tab');
        for (const advanced of [false,true]) {
          const weight = id(advanced ? 'weight' : 'chill-weight');
          const nutrition = id(advanced ? 'advancedNutritionMenu' : 'chill-food');
          const workout = id(advanced ? 'dayVitalCards' : 'chill-activity');
          const ensureProfileSection = async (key, section) => {
            if (!await id(key).isVisible()) await id('profileSection-'+section).click();
            await id(key).waitFor();
          };
          await id('tab-profile').click();
          await ensureProfileSection('uiMode', 'appearance');
          await id('uiMode').getByRole('button').nth(advanced ? 1 : 0).click();
          await id('tab-day').click();
          await nutrition.waitFor();
          const prev = advanced ? await weight.inputValue() : await weight.textContent();
          await id('tab-profile').click();
          await ensureProfileSection('trackingMode', 'goals');
          await id('goal').fill(lang === 'ru' ? '75,5' : '75.5');
          await id('goal').press('Tab');
          await id('trackingMode').getByRole('button').nth(1).click();
          await id('tab-day').click();
          await id('weightOnlyProgress').waitFor();
          assert.equal(await nutrition.count(),0);
          assert.equal(await id('tab-fact').count(),0);
          assert.equal(await id('diaryQualityInfo').count(),0);
          assert.equal(advanced ? await weight.inputValue() : await weight.textContent(), prev);
          await workout.waitFor();
          await id('dayWeightOnlyStats').waitFor();
          assert.equal(await id('dayTrendGoal').count(), 0);
          if (process.env.QA_WORKING_NO_FORECAST === '1') {
            assert.equal(await id('dayWeightOnlyForecast').count(),0);
            await id('bodyTrendInfo').click();
            const help=p.getByText(lang==='ru' ? /Тренд показывает, как менялся вес/ : /The trend shows how your weight changed/);
            await help.waitFor();
            assert.doesNotMatch(await help.innerText(),/Ориентировочный срок появится|A rough date range/);
            await id('bodyTrendInfoClose').click();
            await help.waitFor({state:'hidden'});
            await id('tab-profile').click();
            if(!await id('openHelp').isVisible()) await id('profileSection-account').click();
            await id('openHelp').click();
            await id('faq-weight-only').click();
            await p.getByText(lang==='ru' ? /Срок достижения цели не рассчитывается/ : /This mode does not estimate a goal date/).waitFor();
            await id('helpBack').click();
          } else {
            await id('dayWeightOnlyForecast').waitFor();
            assert.match(await id('dayWeightOnlyForecast').innerText(), lang === 'ru' ? /При таком темпе:.*–/s : /At this pace:.*–/s);
          }
          await id('tab-charts').click();
          await id('chartsMetricSelect').waitFor();
          assert.equal(await id('chartsMetricSelect').getByRole('button').count(), 4);
          const [period, metric] = await Promise.all([id('chartsPeriodSelect').boundingBox(), id('chartsMetricSelect').boundingBox()]);
          assert(period && metric && metric.y - (period.y + period.height) >= 5);
          await id('chartsMetricSelect').getByRole('button', {name:lang === 'ru' ? 'Шаги' : 'Steps',exact:true}).click();
          const stepChart = id('dailyStepsChart');
          const plot = stepChart.getByTestId('interactiveChart');
          await plot.getByText(lang === 'ru' ? /Медиана:\s*\d/ : /Median:\s*\d/).waitFor();
          const plotBox = await plot.boundingBox();
          await plot.click({position:{x:Math.floor(plotBox.width - 10),y:60}});
          const date = stepChart.getByTestId('chartClearPoint-steps');
          await date.waitFor();
          await stepChart.getByTestId('chartCursorValues').getByText(/^1[ ,\s]?234$/).waitFor();
          await date.click();
          await date.waitFor({state:'hidden'});
          await id('tab-profile').click();
          await ensureProfileSection('trackingMode', 'goals');
          await id('trackingMode').getByRole('button').first().click();
          await id('tab-day').click();
          await nutrition.waitFor();
          await id('tab-fact').waitFor();
          assert.equal(advanced ? await weight.inputValue() : await weight.textContent(), prev);
          assert.equal(await id('weightOnlyProgress').count(),0);
        }
        const persisted = await p.evaluate(() => JSON.parse(localStorage.getItem('balans_session') || '{}').mode);
        assert.notEqual(persisted,'demo');
        console.info('QA_WITHOUT_FOOD '+lang+' '+width+': Light / Advanced, switch there and back, same displayed weight, activity and date retained, no food entry or energy tab while off');
      } finally { await context.close(); }
    }
  } finally { await browser.close(); server.close(); }
}
run().catch(error => { console.error(error); process.exitCode=1; });
