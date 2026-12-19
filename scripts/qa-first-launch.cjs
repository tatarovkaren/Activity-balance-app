// Run after build:web with Playwright and Chromium installed. Synthetic sessions only.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
(async () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const http = require('node:http');

  const dist = path.resolve(__dirname, '../dist');
  const mime = {
    '.html': 'text/html',
    '.js': 'application/javascript',
    '.json': 'application/json',
    '.css': 'text/css',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.svg': 'image/svg+xml',
    '.ttf': 'font/ttf',
    '.woff2': 'font/woff2',
  };
  const server = http.createServer((req, res) => {
    const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    let file = path.resolve(dist, '.' + pathname);
    if (!file.startsWith(dist + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory())
      file = path.join(dist, 'index.html');
    res.setHeader('Content-Type', mime[path.extname(file)] || 'application/octet-stream');
    fs.createReadStream(file).pipe(res);
  });
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, headless: true });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + server.address().port;
  try {
    for (const [i, width] of [360, 320, 390, 430, 768, 1024, 1440].entries()) {
      const ru = i % 2 === 0,
        c = await b.newContext({
          locale: ru ? 'ru-RU' : 'en-US',
          viewport: { width, height: 800 },
          hasTouch: true,
          timezoneId: 'Europe/Moscow',
          colorScheme: ru ? 'light' : 'dark',
        });
      const p = await c.newPage();
      p.setDefaultTimeout(12000);
      const exceptions = [];
      p.on('pageerror', (e) => exceptions.push(e.message));
      await c.route('**/*', (r) =>
        r
          .request()
          .url()
          .startsWith(origin + '/')
          ? r.continue()
          : r.abort(),
      );
      const id = (k) => p.getByTestId(k),
        click = (k) => id(k).click(),
        fill = (k, v) => id(k).fill(v);
      async function snap(name) {
        await p.evaluate(
          () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
        );
        assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        if (process.env.AB_EXPORT_VERIFY_DIR)
          await p.screenshot({ path: path.join(process.env.AB_EXPORT_VERIFY_DIR, width + name + '.png') });
        assert.deepEqual(exceptions, []);
      }
      try {
        await p.goto(origin);
        await id('emptyDemo').waitFor();
        await snap('start');
        for (const d of ['terms', 'privacy', 'consent']) await click('consent-' + d);
        if (width === 390) {
          await click('startDemo');
          if (process.env.AB_TEST_GUIDANCE === '1') {
            await click('exampleGuided');
            if (await id('lesson-change').isVisible()) await click('lessonContinue');
            await id('lesson-trend').waitFor();
            await snap('trend');
            await click('lessonAction');
            await click('tab-day');
            await id('lesson-coverage').waitFor();
            await click('lessonContinue');
            await id('lesson-energy').waitFor();
            await snap('energy');
          } else await click('exampleDirect');
          await id('tab-day').waitFor();
          assert.equal(await id('firstChecklist').count(), 0);
          await p.reload();
          await id('emptyDemo').waitFor();
          for (const doc of ['terms', 'privacy', 'consent']) {
            const box = id('consent-' + doc);
            if ((await box.getAttribute('aria-checked')) !== 'true') await box.click();
          }
        }
        await click('emptyDemo');
        assert.equal(await id('onbHeight').inputValue(), '');
        await fill('onbBirth', ru ? '14031980' : '19800314');
        await id('onbSex').getByRole('button').last().click();
        await fill('onbWeight', '82');
        await click('onbNext');
        await id('onbErrors').waitFor();
        await fill('onbHeight', '999');
        await click('onbNext');
        await id('onbErrors').waitFor();
        await fill('onbHeight', '168');
        await fill('onbGoal', '74');
        await click('onbNext');
        await click('onbBack');
        assert.equal(await id('onbWeight').inputValue(), '82');
        await click('onbNext');
        if (process.env.AB_TEST_GUIDANCE === '1') {
          const choose = index => id('guidanceMode').getByRole('button').nth(index).click();
          await choose(i === 3 ? 2 : 0);
          await id('onboardingGoalChoice').getByRole('button').nth(i % 3).click();
          await id('guidanceMode').scrollIntoViewIfNeeded();
          await snap('mode');
          await click('onbDone');
          await id('tab-day').waitFor();
          const lesson = p.locator('[data-testid^="lesson-"]');
          if (i === 3) {
            assert.equal(await lesson.count(), 0);
            assert.equal(await id('firstChecklist').count(), 0);
          } else {
            await id('lesson-food').waitFor();
            await snap('guided');
            await click('chillPrevDay');
            assert.equal(await lesson.count(), 0);
            await click('chillNextDay');
            await id('lesson-food').waitFor();
            if (i === 0) {
              await click('lessonAction');
              await click('openOwnFoodTracker');
              await click('foodAdd-breakfast');
              await id('foodHit').nth(4).click();
              await click('addFoods');
              await click('foodToDiary');
              await click('tab-day');
              await id('lesson-steps').waitFor();
              await click('lessonAction');
              await fill('chillStepsInput', '6200');
              await click('chillSave');
              await id('lesson-tomorrow').waitFor();
              await snap('tomorrow');
              await click('lessonContinue');
              assert.equal(await lesson.count(), 0);
            } else {
              await click('lessonSkip');
              await id('lesson-steps').waitFor();
              await click('lessonPause');
              assert.equal(await lesson.count(), 0);
            }
          }
          await click('tab-profile');
          if (!(await id('uiMode').isVisible())) await click('profileSection-appearance');
          await id('uiMode').getByRole('button').last().click();
          await id('textSize').getByRole('button').last().click();
          if (!(await id('guidanceMode').isVisible())) await click('profileSection-account');
          await choose(0);
          await click('replayGuide');
          await click('tab-day');
          if (i === 0) await id('lesson-tomorrow').waitFor();
          else {
            await id('lesson-food').waitFor();
            await snap('advanced');
            await click('lessonSkip');
            await click('lessonAction');
            assert(await id('steps').evaluate(el => el === document.activeElement));
          }
          await click('lessonOff');
          assert.equal(await lesson.count(), 0);
          assert.deepEqual(exceptions, []);
          console.log('GUIDANCE PASS', width);
          continue;
        }
        if (i === 3) await click('onbNoPlan');
        else {
          await id('onboardingGoalChoice')
            .getByRole('button')
            .nth(i % 3)
            .click();
          await id('onboardingPlanCalories').waitFor();
          await snap('plan');
          await click('onbDone');
        }
        await id('firstChecklist').waitFor();
        await snap('day');
        assert.equal(await id('coachReplyBanner').count(), 0);
        assert.equal(await id('dayCuratorShortcut').count(), 0);
        if (i > 1) {
          await click('hideGuide');
          assert.equal(await id('firstChecklist').count(), 0);
          await click('tab-profile');
          if (!(await id('textSize').isVisible())) await click('profileSection-appearance');
          await id('textSize').getByRole('button').last().click();
          if (!(await id('replayGuide').isVisible())) await click('profileSection-account');
          await click('replayGuide');
          await click('tab-day');
          await id('firstChecklist').waitFor();
          await snap('replay');
          console.log('PASS', width);
          continue;
        }
        if (i === 0) await c.setOffline(true);
        await click('guideSteps');
        await fill('chillStepsInput', '6200');
        await click('chillSave');
        await id('chillSave').waitFor({ state: 'hidden' });
        await click('guideFood');
        await click('openOwnFoodTracker');
        await click('foodAdd-breakfast');
        await id('foodHit').nth(4).click();
        await snap('portion');
        await fill('foodGrams', '55');
        await click('addAnotherFood');
        await id('foodHit').nth(4).click();
        assert.equal(await id('foodGrams').count(), 1);
        await click('addFoods');
        await click('foodToDiary');
        const item = p.locator('[data-testid^="editFood-"]').first();
        await item.click();
        await fill('editFoodGrams', '0');
        await id('editFoodSave').evaluate((el) => el.click());
        await id('foodEditor').waitFor();
        await fill('editFoodGrams', '110');
        await id('editSlot').getByRole('button').nth(1).click();
        await click('editFoodSave');
        assert((await item.innerText()).includes('110'));
        await snap('corrected');
        await p
          .getByText(ru ? 'День' : 'Day', { exact: true })
          .first()
          .click();
        await id('guideDone').waitFor();
        await snap('done');
        await click('guideDone');
        await click('chill-food');
        await click('openOwnFoodTracker');
        await item.click();
        await click('editFoodRemove');
        await click('editFoodRemove');
        assert.equal(await item.count(), 0);
        console.log('PASS', width);
      } catch (e) {
        console.log((await p.locator('body').innerText()).slice(-700));
        throw e;
      } finally {
        await c.close();
      }
    }
  } finally {
    server.close();
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
