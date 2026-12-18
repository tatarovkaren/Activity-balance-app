const assert = require('node:assert/strict');
const { chromium } = require('playwright');
(async () => {
  const runtime = process.env.PHOTO_QA_RUNTIME;
  const cloud = runtime ? require('@sparticuz/chromium').default : null;
  const browser = await chromium.launch(cloud ? { executablePath: await cloud.executablePath(), args: cloud.args, headless: true } : { headless: true });
  try {
    for (const width of [277,390]) {
      const origin = 'http://127.0.0.1:18744';
      const page = await browser.newPage({ viewport: {width, height: 720}, isMobile: true, hasTouch: true });
      try {
        const outbound = [];
        const errors = [];
        page.on('request', req => { if (!req.url().startsWith(origin + '/')) outbound.push(req.url()); });
        page.on('pageerror', e => errors.push(e.message));
        await page.goto(origin);
        await page.locator('#fixture').click();
        const field = kind => page.locator('[data-extra="'+kind+'"]');
        const pick = (kind, label) => field(kind).getByRole('button',{name:label,exact:true}).click();
        const selected = (label) => page.locator('.item').filter({ hasText:label }).first();
        const finish = page.locator('#finish');
        await selected('Подсказка: Яйцо').getByRole('button',{name:'Яйцо варёное',exact:true}).click();
        await selected('Подсказка: Яйцо').getByRole('spinbutton').fill('126');
        await selected('Подсказка: Креветки').getByRole('button',{name:/Креветки/}).click();
        await selected('Подсказка: Креветки').getByRole('spinbutton').fill('60');
        assert.equal(await finish.isEnabled(),false);
        await pick('cheese','Да');
        assert.equal(await page.locator('.item').count(),3);
        const cheese = selected('Подсказка: Сыр');
        await cheese.getByRole('textbox').fill('сыр твёрдый');
        await cheese.getByRole('button',{name:'Сыр твёрдый',exact:true}).click();
        await cheese.getByRole('spinbutton').fill('41');
        assert.equal(await finish.isEnabled(),false);
        await pick('oil','Да');
        assert.equal(await page.locator('.item').count(),4);
        const oil = selected('Подсказка: Масло');
        await oil.getByRole('button',{name:'Масло растительное',exact:true}).click();
        await oil.getByRole('spinbutton').fill('1');
        let complete = await page.locator('#total').innerText();
        assert.match(complete,/^\d+ ккал/);
        await pick('oil','Не знаю');
        assert.equal(await page.locator('.item').count(),4);
        assert.match(await page.locator('#total').innerText(),/^Неполный расчёт:/);
        assert.equal(await finish.isEnabled(),true);
        await pick('oil','Нет');
        assert.equal(await page.locator('.item').count(),3);
        const withoutOil = await page.locator('#total').innerText();
        assert.equal(parseInt(complete)-parseInt(withoutOil),9);
        await pick('oil','Не знаю');
        await finish.click();
        assert.match(await page.locator('#result').innerText(),/Часть состава не уточнена.*В дневник ничего не записано/);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),false);
        await page.locator('#oil-fixture').click();
        const suggestedOil = selected('Подсказка: Масло растительное');
        assert.equal(await suggestedOil.getByRole('spinbutton').inputValue(),'20');
        assert.equal(await suggestedOil.getByText('≈, уточните вес').isVisible(),true);
        assert.equal(await finish.isEnabled(),false);
        await pick('oil','Да');
        assert.equal(await page.locator('.item').count(),3);
        await suggestedOil.getByRole('button',{name:'Масло растительное',exact:true}).click();
        assert.equal(await suggestedOil.getByRole('spinbutton').inputValue(),'20');
        await suggestedOil.getByRole('button',{name:'≈ 5 г · 45 ккал',exact:true}).click();
        assert.equal(await suggestedOil.getByRole('spinbutton').inputValue(),'5');
        await suggestedOil.getByRole('spinbutton').fill('8');
        assert.equal(await suggestedOil.getByText('≈, уточните вес').isVisible(),false);
        await pick('oil','Нет');
        assert.equal(await page.locator('.item').count(),2);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),false);
        assert.deepEqual(outbound,[]);
        assert.deepEqual(errors,[]);
      } finally {await page.close();}
    }
    console.log('PASS PhotoLab review on 277 and 390 px');
  } finally {await browser.close();}
})().catch(err => { console.error(err); process.exitCode=1; });
