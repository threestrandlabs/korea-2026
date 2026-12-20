// Render checks for the trip page. Run: node tests/render.test.js
// Serves files from disk through request interception (no local server).
const { chromium, devices } = require('playwright');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

function make256Png() {
  function crc32(buf) {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++) {
      c ^= buf[i];
      for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
    }
    return (c ^ 0xffffffff) >>> 0;
  }
  function chunk(type, data) {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const body = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body), 0);
    return Buffer.concat([len, body, crc]);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(256, 0);
  ihdr.writeUInt32BE(256, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  const row = Buffer.alloc(1 + 256 * 3, 240);
  row[0] = 0;
  const raw = Buffer.concat(Array.from({ length: 256 }, () => row));
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0))
  ]);
}
const TILE_PNG = make256Png();
let tileMode = 'ok';

const ROOT = path.resolve(__dirname, '..');
const ORIGIN = 'https://trip.test';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.webmanifest': 'application/manifest+json' };
const SHOTS = process.env.SHOTS;

let failures = 0;
function check(name, ok, extra) {
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok || !extra ? '' : '  -> ' + extra));
  if (!ok) failures++;
}

async function serve(ctx) {
  await ctx.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.hostname === 'tile.openstreetmap.org') {
      if (tileMode === 'abort') return route.abort('failed');
      return route.fulfill({ status: 200, body: TILE_PNG, contentType: 'image/png' });
    }
    if (url.origin !== ORIGIN) return route.abort();
    let p = decodeURIComponent(url.pathname);
    if (p.endsWith('/')) p += 'index.html';
    const file = path.join(ROOT, p);
    if (!file.startsWith(ROOT) || !fs.existsSync(file)) return route.fulfill({ status: 404, body: 'nf' });
    route.fulfill({ status: 200, body: fs.readFileSync(file), contentType: TYPES[path.extname(file)] || 'application/octet-stream' });
  });
}

async function launchBrowser() {
  try { return await chromium.launch(); }
  catch (e) { return await chromium.launch({ channel: 'chrome' }); }
}

(async () => {
  const browser = await launchBrowser();
  const ctx = await browser.newContext({ ...devices['iPhone 13'], serviceWorkers: 'block' });
  await serve(ctx);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));

  // Outside trip dates: overview, no jump.
  await page.goto(ORIGIN + '/?now=2026-12-30T10:00');
  await page.waitForSelector('.ov-tabs');
  check('overview opens outside trip dates', !(await page.evaluate(() => location.hash)));
  check('good-to-know is folded', (await page.locator('details.notice[open]').count()) === 0);
  if (SHOTS) await page.screenshot({ path: SHOTS + '/overview.png' });

  // Before you go subsection: first-timer checklist + packing checklist (ticks survive reload).
  await page.locator('#ov-tab-before').click();
  await page.waitForSelector('.firsttimer');
  check('first-timer checklist has 8 items', (await page.locator('.ft').count()) === 8);
  check('packing checklist is folded', (await page.locator('details.packing[open]').count()) === 0);
  await page.locator('details.packing summary').click();
  check('packing checklist has 26 items', (await page.locator('input[data-pack]').count()) === 26);
  await page.locator('input[data-pack="hotpack"]').check();
  check('tick count updates', /^1\/26/.test(await page.locator('.pkcount').textContent()));
  await page.reload(); await page.waitForSelector('.packing');
  check('tick survives reload', await page.locator('input[data-pack="hotpack"]').isChecked());
  if (SHOTS) { await page.locator('details.packing summary').click(); await page.locator('details.packing').screenshot({ path: SHOTS + '/packing.png' }); }
  await page.evaluate(() => localStorage.removeItem('kr2026-pack'));

  // During the trip: jumps to today, highlights next stop.
  await page.goto(ORIGIN + '/?now=2026-12-17T13:00');
  await page.waitForSelector('.dayhead');
  check('opens today (d5) on 17 Dec', (await page.evaluate(() => location.hash)) === '#d5');
  const next = await page.locator('.tli.is-next h4').textContent();
  check('next stop at 13:00 on d5 is Red Lighthouse', /Red Lighthouse/.test(next), next);
  check('today tab marked', (await page.locator('.tab-today').count()) === 1);
  if (SHOTS) await page.screenshot({ path: SHOTS + '/today.png' });

  // Day 4: MOBV brunch, checkout, taxi, booked KTX, nav buttons, backups.
  await page.goto(ORIGIN + '/?now=2026-12-30T10:00#d4');
  await page.waitForSelector('.dayhead');
  const stops = await page.locator('.tli h4').allTextContents();
  const times = await page.locator('.tli .ttime').allTextContents();
  check('d4 starts with MOBV brunch', /Brunch: MOBV/i.test(stops[0]), stops[0]);
  check('d4 morning times are 10:30–11:30 MOBV, 11:30–12:00 checkout, 12:00 taxi',
    times[0] === '10:30–11:30' && times[1] === '11:30–12:00' && /by 12:00/.test(stops[1]) && times[2] === '12:00',
    JSON.stringify({ times: times.slice(0, 3), stops: stops.slice(0, 3) }));
  check('d4 MOBV links to Naver place 1187495648',
    (await page.locator('.tli').first().locator('a[href="https://map.naver.com/p/entry/place/1187495648"]').count()) === 1);
  check('d4 shows booked KTX 13:18', (await page.locator('.ttime', { hasText: '13:18–15:59' }).count()) === 1);
  check('d4 has Naver buttons on stops', (await page.locator('.navrow-stop .nb-naver').count()) >= 6);
  check('d4 brunch has 2 backups (PHAL and As Like)',
    (await page.locator('.tli').first().locator('.bk:not(.bk-more)').count()) === 2 &&
    (await page.locator('.tli').first().locator('a[href="https://map.naver.com/p/entry/place/1524521706"]').count()) === 1 &&
    (await page.locator('.tli').first().locator('a[href="https://map.naver.com/p/entry/place/1580576074"]').count()) === 1);
  check('d4 has no Tosokchon', !/tosokchon|토속촌/i.test(await page.locator('#app').textContent()));
  check('no Kakao links anywhere on d4', (await page.locator('a[href*="kakao"], .nb-kakao').count()) === 0);
  const naverHrefs = await page.locator('.navrow-stop .nb-naver').evaluateAll((els) => els.map((a) => a.getAttribute('href')));
  check('d4 Naver stop links use place IDs where known', naverHrefs.filter((h) => /^https:\/\/map\.naver\.com\/p\/entry\/place\/\d+$/.test(h)).length >= 5, naverHrefs.join(' '));

  // Breakfast options block (Day 3 = Tue 15 Dec): 5 spots, Naver place-ID links only.
  await page.goto(ORIGIN + '/?now=2026-12-30T10:00#d3');
  await page.waitForSelector('.dayhead');
  check('d3 has 5 breakfast options', (await page.locator('details.breakfast .bk').count()) === 5);
  check('d3 breakfast links are Naver place IDs', (await page.locator('details.breakfast .nb-naver[href^="https://map.naver.com/p/entry/place/"]').count()) === 5);
  await page.goto(ORIGIN + '/?now=2026-12-30T10:00#d4');
  await page.waitForSelector('.dayhead');

  // Taxi card.
  await page.locator('.nb-taxi').nth(5).click();
  check('taxi card shows Korean', (await page.locator('.taxi-ko').textContent()) === '아르떼뮤지엄 부산');
  if (SHOTS) await page.screenshot({ path: SHOTS + '/taxi.png' });
  await page.locator('[data-action="close-taxi"]').click();
  check('taxi card closes', await page.locator('.taxicard').isHidden());

  // Optional stop and the Day 9 fix.
  await page.goto(ORIGIN + '/?now=2026-12-30T10:00#d2');
  await page.waitForSelector('.dayhead');
  check('d2 Naksan is optional', (await page.locator('.tli.optional h4', { hasText: 'Naksan' }).count()) === 1);
  if (SHOTS) {
    await page.locator('.tli').nth(0).locator('summary').first().click();
    await page.locator('.tli').nth(0).scrollIntoViewIfNeeded();
    await page.screenshot({ path: SHOTS + '/d2-lunch.png' });
  }
  const d2Titles = await page.locator('.tli h4').allTextContents();
  check('d2 starts with Breakfast in Seochon (Wonchang Sikdang) then Hanbok',
    /Breakfast in Seochon/.test(d2Titles[0]) &&
    /Wonchang Sikdang/.test(await page.locator('.tli .restaurant').first().textContent()) &&
    /Hanbok/.test(d2Titles[1]),
    JSON.stringify(d2Titles.slice(0, 2)));
  check('d2 has the Bellarsi haircut, not first', (await page.locator('.tli h4', { hasText: 'Bellarsi' }).count()) === 1 && !/Bellarsi/.test(await page.locator('.tli h4').first().textContent()));
  check('d2 has no Bukchon', (await page.locator('.tli h4', { hasText: 'Bukchon' }).count()) === 0);
  await page.goto(ORIGIN + '/?now=2026-12-30T10:00#d3');
  await page.waitForSelector('.dayhead');
  check('d3 has no Bukchon heading', (await page.locator('.tli h4', { hasText: 'Bukchon' }).count()) === 0);
  check('d3 has Dongdaemun mall heading and no pick-one / Option A / Option B',
    (await page.locator('.tli h4', { hasText: 'Dongdaemun mall: Hyundai Outlet & Doota' }).count()) === 1 &&
    (await page.locator('.tli h4', { hasText: /Option A|Option B|pick one/ }).count()) === 0);
  check('d3 has One More Bag heading', (await page.locator('.tli h4', { hasText: 'One More Bag' }).count()) === 1);
  check('d3 has no Bugak heading', (await page.locator('.tli h4', { hasText: 'Bugak' }).count()) === 0);
  check('d3 has no Taxi heading', (await page.locator('.tli h4', { hasText: 'Taxi' }).count()) === 0);
  check('d3 has a Line 3 heading', (await page.locator('.tli h4', { hasText: 'Line 3' }).count()) >= 1);
  check('no Kakao links anywhere on d3', (await page.locator('a[href*="kakao"], .nb-kakao').count()) === 0);
  const d3Lunch = page.locator('.tli', { hasText: 'Jaedong soft tofu' });
  check('d3 lunch card has no No booking needed badge and no Mark visited button',
    (await d3Lunch.locator('.badge').count()) === 0 && (await d3Lunch.locator('.visit-btn').count()) === 0);
  const d3Dinner = page.locator('.tli', { hasText: 'Yukjeup Gwanriso' });
  check('d3 Yukjeup dinner backups have no Naver buttons',
    (await d3Dinner.locator('.bk:not(.bk-more)').count()) === 2 &&
    (await d3Dinner.locator('.bk:not(.bk-more) .nb-naver').count()) === 0);
  const d3GlanceTxt = await page.locator('.glance-card').textContent();
  const d3AppTxt = await page.locator('#app').textContent();
  check('d3 at-a-glance shows 12:15–13:05 Jaedong soft tofu, 13:45–14:30 Insadong, 14:50–15:20 One More Bag, 15:50–18:00 Dongdaemun mall, 18:00–19:15 Yukjeup, 19:15–19:45 DDP',
    /12:15–13:05.*Jaedong soft tofu/.test(d3GlanceTxt) &&
    /13:45–14:30.*Insadong/.test(d3GlanceTxt) &&
    /14:50–15:20.*One More Bag/.test(d3GlanceTxt) &&
    /15:50–18:00.*Dongdaemun mall/.test(d3GlanceTxt) &&
    /18:00–19:15.*Yukjeup/.test(d3GlanceTxt) &&
    /19:15–19:45.*DDP/.test(d3GlanceTxt), d3GlanceTxt);
  check('d3 has no Ikseon-dong, pick one, Yongsan, 13:15–13:45, 14:15–18:25, Lunch in Seochon, 13:25–14:55, or 15:25–18:25',
    !/Ikseon-dong|Yongsan/i.test(d3AppTxt) &&
    !/pick one|13:15–13:45|14:15–18:25|Lunch in Seochon|13:25–14:55|15:25–18:25/.test(d3AppTxt));
  await page.goto(ORIGIN + '/?now=2026-12-30T10:00#d3/wet');
  await page.waitForSelector('#day-panel-wet .wetcard');
  const d3WetTxt = await page.locator('#day-panel-wet').textContent();
  const d3WetGlanceTxt = await page.locator('#day-panel-wet .glance-card').textContent();
  check('d3/wet at-a-glance shows 12:15–13:05 Jaedong soft tofu, 13:45–14:30 Insadong, 14:50–15:20 One More Bag, 15:50–18:00 Dongdaemun mall, 18:00–19:15 Yukjeup, 19:15–19:45 DDP',
    /12:15–13:05.*Jaedong soft tofu/.test(d3WetGlanceTxt) &&
    /13:45–14:30.*Insadong/.test(d3WetGlanceTxt) &&
    /14:50–15:20.*One More Bag/.test(d3WetGlanceTxt) &&
    /15:50–18:00.*Dongdaemun mall/.test(d3WetGlanceTxt) &&
    /18:00–19:15.*Yukjeup/.test(d3WetGlanceTxt) &&
    /19:15–19:45.*DDP/.test(d3WetGlanceTxt), d3WetGlanceTxt);
  check('d3/wet has no Ikseon-dong, pick one, Yongsan, 13:15–13:45, 14:15–18:25, Lunch in Seochon, 13:25–14:55, or 15:25–18:25',
    !/Ikseon-dong|Yongsan/i.test(d3WetTxt) &&
    !/pick one|13:15–13:45|14:15–18:25|Lunch in Seochon|13:25–14:55|15:25–18:25/.test(d3WetTxt));
  check('d3/wet has no Tongin text in wet panel', !/Tongin/i.test(d3WetTxt));
  check('d3/wet has One More Bag heading', (await page.locator('#day-panel-wet .tli h4', { hasText: 'One More Bag' }).count()) === 1);
  check('d3/wet has Dongdaemun mall heading and no pick one',
    (await page.locator('#day-panel-wet .tli h4', { hasText: 'Dongdaemun mall: Hyundai Outlet & Doota' }).count()) === 1 &&
    (await page.locator('#day-panel-wet .tli h4', { hasText: /pick one|Option A|Option B/ }).count()) === 0);
  const d3WetLunch = page.locator('#day-panel-wet .tli', { hasText: 'Jaedong soft tofu' });
  check('d3/wet lunch card has no badge and no Mark visited button',
    (await d3WetLunch.locator('.badge').count()) === 0 && (await d3WetLunch.locator('.visit-btn').count()) === 0);
  check('d3/wet has breakfast options block (5 options)', (await page.locator('#day-panel-wet details.breakfast').count()) === 1 && (await page.locator('#day-panel-wet details.breakfast .bk').count()) === 5);
  check('d3/wet has no Bugak text in wet panel', !/Bugak/i.test(d3WetTxt));
  check('d3/wet DDP stop time is 19:15–19:45',
    (await page.locator('#day-panel-wet .tli', { hasText: 'DDP night lights' }).locator('.ttime').textContent()) === '19:15–19:45');
  const d3WetSummary = await page.locator('#day-panel-wet .wetcard > p').textContent();
  check('d3/wet summary mentions Open-Meteo and not Dry-ish',
    d3WetSummary.includes('Open-Meteo') && !d3WetSummary.includes('Dry-ish'), d3WetSummary);
  await page.goto(ORIGIN + '/?now=2026-12-30T10:00#d7');
  await page.waitForSelector('.dayhead');
  check('d7 Namsan is optional', (await page.locator('.tli.optional h4', { hasText: 'Namsan' }).count()) === 1);
  await page.goto(ORIGIN + '/?now=2026-12-30T10:00#d8');
  await page.waitForSelector('.dayhead');
  check('d8 main has Starfield Library, Samsung Gangnam (13:15–14:30), MAPLE AGIT, The Hyundai Seoul, Chiikawa Shop',
    (await page.locator('.tlcard:not(.planbtl) .tli h4', { hasText: 'Starfield Library' }).count()) === 1 &&
    (await page.locator('.tlcard:not(.planbtl) .tli', { hasText: 'Samsung Gangnam flagship store' }).locator('.ttime').textContent()) === '13:15–14:30' &&
    (await page.locator('.tlcard:not(.planbtl) .tli h4', { hasText: 'MAPLE AGIT' }).count()) === 1 &&
    (await page.locator('.tlcard:not(.planbtl) .tli h4', { hasText: 'The Hyundai Seoul' }).count()) === 1 &&
    (await page.locator('.tlcard:not(.planbtl) .tli h4', { hasText: 'Chiikawa Shop' }).count()) === 1 &&
    (await page.locator('a.nb-naver[href="https://map.naver.com/p/entry/place/1513678852"]').count()) >= 1);
  check('d8 keeps Korean BBQ', (await page.locator('.tlcard:not(.planbtl) .tli h4', { hasText: 'Korean BBQ' }).count()) === 1);
  check('d8 Plan B has Seongsu', (await page.locator('.planbtl .tli h4', { hasText: 'Seongsu' }).count()) === 1);
  const pbStops = await page.locator('.planbtl .tli h4').allTextContents();
  const iGoto = pbStops.findIndex((t) => t.includes('Goto Mall'));
  const iMaple = pbStops.findIndex((t) => t.includes('MAPLE AGIT'));
  const iNamsan = pbStops.findIndex((t) => t.includes('Namsan'));
  check('d8 Plan B has MAPLE AGIT between Goto Mall and Namsan', iGoto >= 0 && iMaple === iGoto + 1 && iNamsan === iMaple + 1, JSON.stringify(pbStops));
  await page.goto(ORIGIN + '/?now=2026-12-30T10:00#d6');
  await page.waitForSelector('.dayhead');
  check('d6 Gwangalli dinner shows 19:45–21:00',
    (await page.locator('.tli', { hasText: 'Dinner in Gwangalli' }).locator('.ttime').textContent()) === '19:45–21:00');
  await page.goto(ORIGIN + '/?now=2026-12-30T10:00#d10');
  await page.waitForSelector('.dayhead');
  check('d10 snack haul shows 11:15–12:15',
    (await page.locator('.tli', { hasText: 'Myeongdong snack haul' }).locator('.ttime').textContent()) === '11:15–12:15');
  if (SHOTS) await page.screenshot({ path: SHOTS + '/d8.png' });
  await page.goto(ORIGIN + '/?now=2026-12-30T10:00#d9');
  await page.waitForSelector('.dayhead');
  check('d9 has no Wangbijib stop', (await page.locator('.tli h4', { hasText: 'Wangbijib' }).count()) === 0);
  check('d9 main has no Chiikawa Shop, Starfield, Samsung Gangnam, or The Hyundai Seoul; Plan B has Chiikawa Winter Spa',
    (await page.locator('.tlcard:not(.planbtl) .tli h4', { hasText: 'Chiikawa Shop' }).count()) === 0 &&
    (await page.locator('.tlcard:not(.planbtl) .tli h4', { hasText: 'Starfield Library' }).count()) === 0 &&
    (await page.locator('.tlcard:not(.planbtl) .tli h4', { hasText: 'Samsung Gangnam' }).count()) === 0 &&
    (await page.locator('.tlcard:not(.planbtl) .tli h4', { hasText: 'The Hyundai Seoul' }).count()) === 0 &&
    (await page.locator('.planbtl .tli h4', { hasText: 'Chiikawa Winter Spa' }).count()) === 1);
  check('d9 has Mangwon 12:15–13:15, Sunset 16:45–17:45, Noryangjin 18:15–19:45',
    (await page.locator('.tlcard:not(.planbtl) .tli', { hasText: 'Mangwon Market lunch' }).locator('.ttime').textContent()) === '12:15–13:15' &&
    (await page.locator('.tlcard:not(.planbtl) .tli', { hasText: 'Sunset at Yeouido Hangang Park' }).locator('.ttime').textContent()) === '16:45–17:45' &&
    (await page.locator('.tlcard:not(.planbtl) .tli', { hasText: 'Noryangjin Fish Market sashimi' }).locator('.ttime').textContent()) === '18:15–19:45');
  await page.goto(ORIGIN + '/?now=2026-12-30T10:00#d9/wet');
  await page.waitForSelector('#day-panel-wet .wetcard');
  check('d9/wet has Mangwon 12:15–13:15 and no Starfield Library',
    (await page.locator('#day-panel-wet .tli', { hasText: 'Mangwon Market lunch' }).locator('.ttime').textContent()) === '12:15–13:15' &&
    (await page.locator('#day-panel-wet .tli h4', { hasText: 'Starfield Library' }).count()) === 0);
  await page.setViewportSize({ width: 412, height: 915 });
  for (const d8Hash of ['#d8', '#d8/wet']) {
    await page.goto(ORIGIN + '/?now=2026-12-30T10:00' + d8Hash);
    const panelSel = d8Hash === '#d8/wet' ? '#day-panel-wet' : '#day-panel-normal';
    await page.waitForSelector(panelSel + ' .tcard');
    const samsung = page.locator(panelSel + ' .tli', { hasText: 'Samsung Gangnam flagship store' }).locator('.tcard');
    const ov = await samsung.evaluate((c) => {
      const n = c.querySelector('.note');
      return {
        ok: document.documentElement.scrollWidth <= innerWidth &&
          c.scrollWidth <= c.clientWidth + 1 &&
          n.getBoundingClientRect().right <= c.getBoundingClientRect().right + 0.5 &&
          n.textContent.includes('Garmin note:') &&
          n.textContent.includes('https://www.garmin.com/ko-KR/buy/brand-store/'),
        docScrollW: document.documentElement.scrollWidth,
        innerW: innerWidth,
        cardScrollW: c.scrollWidth,
        cardClientW: c.clientWidth
      };
    });
    check(d8Hash + ' Samsung card shows Garmin note without overflow at 412px', ov.ok, JSON.stringify(ov));
  }
  await page.setViewportSize({ width: 390, height: 844 });

  // v24: Busan (d4, d5) & Day 7 (d7) food updates — dry + wet + naver links + no kakao.
  for (const modePath of ['#d4', '#d4/wet']) {
    await page.goto(ORIGIN + '/?now=2026-12-30T10:00' + modePath);
    await page.waitForSelector('.dayhead');
    const panel = modePath === '#d4/wet' ? '#day-panel-wet' : '#app';
    const d4Txt = await page.locator(panel).textContent();
    const d4Times = await page.locator(panel + ' .tli .ttime').allTextContents();
    const d4Stops = await page.locator(panel + ' .tli h4').allTextContents();
    check(modePath + ' morning has MOBV 10:30–11:30, checkout 11:30–12:00, taxi 12:00, KTX 13:18–15:59, and no Tosokchon',
      /Brunch: MOBV/i.test(d4Stops[0]) &&
      d4Times[0] === '10:30–11:30' && d4Times[1] === '11:30–12:00' &&
      d4Times[2] === '12:00' && d4Times[3] === '13:18–15:59' &&
      (await page.locator(panel + ' a[href="https://map.naver.com/p/entry/place/1187495648"]').count()) >= 1 &&
      !/tosokchon|토속촌/i.test(d4Txt),
      JSON.stringify({ d4Times: d4Times.slice(0, 4), d4Stops: d4Stops.slice(0, 4) }));
    const d4Grazie = page.locator('.tli', { hasText: 'Grazie' });
    const d4GrazieTxt = await d4Grazie.textContent();
    check(modePath + ' dinner shows Grazie and Red Lighthouse alt, no gukbap dinner',
      (await d4Grazie.count()) === 1 &&
      /Red Lighthouse/.test(d4GrazieTxt) &&
      !/gukbap dinner/i.test(d4Txt) &&
      (await page.locator('a[href="https://map.naver.com/p/entry/place/1029372849"]').count()) >= 1 &&
      (await page.locator('a[href="https://map.naver.com/p/entry/place/1388135664"]').count()) >= 1 &&
      (await page.locator('a[href*="kakao"], .nb-kakao').count()) === 0);
    check(modePath + ' Grazie card shows Walk-in OK and not No booking needed',
      d4GrazieTxt.includes('Walk-in OK') && !d4GrazieTxt.includes('No booking needed'), d4GrazieTxt);
    const badgeBox = await d4Grazie.locator('.tcard').evaluate((c) => {
      const b = c.querySelector('.badge');
      const cr = c.getBoundingClientRect(), br = b.getBoundingClientRect();
      return { ok: br.right <= cr.right + 0.5 && br.width <= cr.width, cardRight: cr.right, badgeRight: br.right };
    });
    check(modePath + ' Grazie badge wraps within card at 390px', badgeBox.ok, JSON.stringify(badgeBox));
    if (modePath === '#d4/wet') {
      const d4WetSummary = await page.locator('#day-panel-wet .wetcard > p').textContent();
      check('d4/wet summary mentions cosy indoor Italian dinner at Grazie and not indoor seafood dinner',
        d4WetSummary.includes('cosy indoor Italian dinner at Grazie') && !d4WetSummary.includes('indoor seafood dinner'),
        d4WetSummary);
    }
  }
  for (const modePath of ['#d5', '#d5/wet']) {
    await page.goto(ORIGIN + '/?now=2026-12-30T10:00' + modePath);
    await page.waitForSelector('.dayhead');
    const d5Lunch = page.locator('.tli', { hasText: 'Lunch at Red Lighthouse' });
    const d5Jagalchi = page.locator('.tli', { hasText: 'Jagalchi Market' });
    const d5Dinner = page.locator('.tli', { hasText: 'Halmae Gaya Milmyeon' });
    const d5Txt = await page.locator('#app').textContent();
    check(modePath + ' lunch shows Red Lighthouse + Bul Jjamppong backup, no Mokjangwon',
      (await d5Lunch.count()) === 1 &&
      /Red Lighthouse \(빨간등대/.test(await d5Lunch.textContent()) &&
      /Dongsam-dong Bul Jjamppong/.test(await d5Lunch.textContent()) &&
      (await page.locator('a[href="https://map.naver.com/p/entry/place/1388135664"]').count()) >= 1 &&
      (await page.locator('a[href="https://map.naver.com/p/entry/place/32015597"]').count()) >= 1 &&
      !/Mokjangwon|목장원/.test(d5Txt) &&
      (await page.locator('a[href="https://map.naver.com/p/entry/place/37468157"]').count()) === 0);
    check(modePath + ' has Jagalchi stop with Yeongdodari Hoe',
      (await d5Jagalchi.count()) === 1 &&
      /Yeongdodari Hoe/.test(await d5Jagalchi.textContent()) &&
      (await page.locator('a[href="https://map.naver.com/p/entry/place/11535750"]').count()) >= 1 &&
      (await page.locator('a[href="https://map.naver.com/p/entry/place/1902289726"]').count()) >= 1);
    check(modePath + ' dinner main is Halmae Gaya Milmyeon, no Kkosyone, no Kakao',
      (await d5Dinner.count()) === 1 &&
      (await page.locator('a[href="https://map.naver.com/p/entry/place/11842781"]').count()) >= 1 &&
      !/kkosyone/i.test(d5Txt) &&
      (await page.locator('a[href*="kakao"], .nb-kakao').count()) === 0);
  }
  for (const modePath of ['#d7', '#d7/wet']) {
    await page.goto(ORIGIN + '/?now=2026-12-30T10:00' + modePath);
    await page.waitForSelector('.dayhead');
    const d7Txt = await page.locator('#app').textContent();
    const d7Coch = page.locator('.tli', { hasText: 'Cochonnet' });
    check(modePath + ' has Cochonnet with ₩18,000–25,000, Naver link, no Kkosyone, no Kakao',
      (await d7Coch.count()) === 1 &&
      /₩18,000–25,000/.test(await d7Coch.textContent()) &&
      (await page.locator('a[href="https://map.naver.com/p/entry/place/1156723114"]').count()) >= 1 &&
      !/kkosyone/i.test(d7Txt) &&
      (await page.locator('a[href*="kakao"], .nb-kakao').count()) === 0);
  }
  await page.goto(ORIGIN + '/?now=2026-12-30T10:00#overview/food');
  await page.waitForSelector('#ov-panel-food');
  const foodNaverIds = ['1029372849', '1388135664', '37468157', '32015597', '11535750', '1902289726', '11842781', '1156723114'];
  const allPlacesHasNew = await page.evaluate((ids) => {
    return ids.every((id) => !!document.querySelector('a[href="https://map.naver.com/p/entry/place/' + id + '"]')) &&
      !/kkosyone/i.test(document.getElementById('app').textContent) &&
      document.querySelectorAll('a[href*="kakao"], .nb-kakao').length === 0;
  }, foodNaverIds);
  check('overview All places has all v24 Busan/Yeongdo Naver links, no Kkosyone, no Kakao', allPlacesHasNew);

  // Must-eat by area: structure, default-open group, chips, lazy photos, popovers (touch + desktop).
  const DATA = JSON.parse(fs.readFileSync(path.join(ROOT, 'data.json'), 'utf8'));
  const ME = DATA.must_eat, FIRST = ME.areas[0].slug;
  const meReqs = [];
  page.on('request', (r) => { if (r.url().includes('/assets/must-eat/')) meReqs.push(r.url()); });
  const openSlugs = () => page.evaluate(() => [...document.querySelectorAll('details.me-area[open]')].map((d) => d.dataset.slug));
  const openAll = () => page.evaluate(() => document.querySelectorAll('details.me-area').forEach((d) => { d.open = true; }));

  await page.goto(ORIGIN + '/?now=2026-12-30T10:00#overview/food');
  await page.waitForSelector('#must-eat');
  check('must-eat is inside the Food & places panel', await page.evaluate(() => document.getElementById('must-eat').closest('#ov-panel-food') !== null));
  check('must-eat has 12 areas and 12 chips', (await page.locator('#must-eat details.me-area').count()) === 12 && (await page.locator('#must-eat nav.me-chips button.me-chip').count()) === 12);
  check('outside the trip only the first area is open', JSON.stringify(await openSlugs()) === JSON.stringify([FIRST]));
  check('must-eat footer shows the exchange rate', /Prices ₩1,015 = S\$1/.test(await page.locator('#must-eat .me-fx').textContent()));
  check('meta rate is 1015 and footer shows 13 Dec 2026', DATA.meta.exchange_rate.krw_per_sgd === 1015 && /₩1,015 = S\$1 \(13 Dec 2026\)/.test(await page.locator('footer.foot').textContent()));
  const txt = await page.locator('#app').textContent();
  check('no internal notes on the page', !txt.includes('INTERNAL') && !txt.includes('Restaurants only. Do not publish the stays'));
  check('summary shows place count and itinerary days', await page.evaluate(() => { const s = document.querySelector('#must-eat details.me-area summary'); return /10 places/.test(s.textContent) && /Day 1 · Sun 13 Dec/.test(s.textContent); }));
  check('first group: 3 hero cards, 7 compact', (await page.locator('#me-area-' + FIRST + ' .me-hero').count()) === 3 && (await page.locator('#me-area-' + FIRST + ' .me-compact').count()) === 7);

  // Default group follows the trip day and time.
  for (const [now, slug, why] of [['2026-12-14T12:00', 'seochon', 'day 2 lunch'], ['2026-12-21T19:00', 'noryangjin', 'day 9 sashimi dinner'], ['2026-12-16T15:00', 'busan-station', 'day 4 arrival']]) {
    await page.goto(ORIGIN + '/?now=' + now + '#overview/food');
    await page.waitForSelector('#must-eat');
    check('during the trip (' + why + ') only ' + slug + ' is open', JSON.stringify(await openSlugs()) === JSON.stringify([slug]), JSON.stringify(await openSlugs()));
  }
  check('areas for day 9 are found in the data', ME.areas.filter((a) => a.days.includes(9)).length >= 3);

  // Chips, re-render, open state.
  await page.goto(ORIGIN + '/?now=2026-12-30T10:00#overview/food');
  await page.waitForSelector('#must-eat');
  await page.locator('.me-chip[data-slug="haeundae"]').click();
  await page.waitForFunction(() => { const r = document.getElementById('me-area-haeundae').getBoundingClientRect(); return r.top > -5 && r.top < innerHeight / 2; }, null, { timeout: 5000 })
    .then(() => check('chip opens its group and scrolls it into view', true), () => check('chip opens its group and scrolls it into view', false));
  check('chip click sets open state and aria-expanded', (await page.locator('#me-area-haeundae[open]').count()) === 1 && (await page.locator('.me-chip[data-slug="haeundae"]').getAttribute('aria-expanded')) === 'true');
  await page.waitForTimeout(100);
  await page.locator('[data-action="toggle-mode"]').click();
  check('open groups survive a re-render (dark mode)', JSON.stringify((await openSlugs()).sort()) === JSON.stringify([FIRST, 'haeundae'].sort()) && (await page.locator('.me-chip[data-slug="haeundae"]').getAttribute('aria-expanded')) === 'true');
  await page.evaluate((s) => document.querySelector('#me-area-' + s + ' summary').click(), FIRST);
  await page.waitForTimeout(100);
  await page.locator('[data-action="toggle-mode"]').click(); // back to light
  check('a closed group stays closed after a re-render', JSON.stringify(await openSlugs()) === JSON.stringify(['haeundae']) && (await page.locator('#app.m-light').count()) === 1);

  // Content rules, with every group open.
  await openAll();
  const nEntries = ME.areas.reduce((n, a) => n + a.entries.length, 0);
  check('every group: 3 hero cards, the rest compact', await page.evaluate(() => [...document.querySelectorAll('details.me-area')].every((d) => d.querySelectorAll('.me-hero').length === 3 && d.querySelectorAll('.me-compact').length === d.querySelectorAll('.me-card').length - 3)));
  check('all ' + nEntries + ' places render as cards', (await page.locator('#must-eat .me-card').count()) === nEntries);
  check('every name is a button wired to a popover', await page.evaluate((n) => {
    const b = [...document.querySelectorAll('#must-eat button.me-name')];
    return b.length === n && b.every((x) => x.getAttribute('aria-expanded') === 'false' && document.getElementById(x.getAttribute('aria-controls')));
  }, nEntries));
  check('popovers have alt text and a credit link', await page.evaluate(() => [...document.querySelectorAll('#must-eat .me-pop')].every((x) => x.querySelector('img').alt.trim() && x.querySelector('figcaption a[href^="http"]'))));
  check('a null score shows "not verified"', (await page.locator('#must-eat .me-rating', { hasText: 'not verified' }).count()) > 0);
  check('an entry with no dishes shows "price not listed"', await page.evaluate(() => {
    const c = [...document.querySelectorAll('#must-eat .me-card')].find((x) => x.querySelector('.me-en').textContent.startsWith('Haetaegia'));
    return !!c && !c.querySelector('.me-dname') && /price not listed/.test(c.textContent);
  }));
  const rated = ME.areas.flatMap((a) => a.entries).flatMap((e) => e.ratings);
  check('"Open" links exist only for ratings with a url', (await page.locator('#must-eat a.me-open').count()) === rated.filter((r) => r.url).length && (await page.locator('#must-eat .me-rating').count()) === rated.length && rated.some((r) => !r.url));
  check('review sources are labelled by hostname', await page.evaluate(() => /^Sources: [a-z0-9.-]+\.[a-z]+/.test(document.querySelector('#must-eat .me-sources').textContent)));
  await page.waitForTimeout(600);
  check('no photo is requested on load, even with every group open', meReqs.length === 0 && (await page.evaluate(() => [...document.querySelectorAll('#must-eat .me-pop img')].every((i) => !i.getAttribute('src')))), meReqs.length);
  for (const w of [360, 390]) {
    await page.setViewportSize({ width: w, height: 740 });
    check('must-eat no horizontal overflow at ' + w, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('#must-eat .me-card, #must-eat .me-chips')].every((c) => c.getBoundingClientRect().right <= innerWidth + 1)));
  }
  await page.setViewportSize({ width: 360, height: 740 });

  // Touch: tap toggle, Esc, tap outside, context menu, hold, move-cancel.
  const nm = (n) => 'me-name-' + FIRST + '-' + n, pp = (n) => 'me-pop-' + FIRST + '-' + n;
  const meState = (n) => page.evaluate((k) => document.getElementById(k).getAttribute('aria-expanded'), nm(n));
  const meCenter = async (n) => {
    await page.evaluate((k) => document.getElementById(k).scrollIntoView({ block: 'center' }), nm(n));
    const b = await page.locator('#' + nm(n)).boundingBox();
    return { x: b.x + Math.min(20, b.width / 2), y: b.y + b.height / 2 };
  };
  const meInView = (n) => page.evaluate((k) => {
    const r = document.getElementById(k).getBoundingClientRect();
    return r.width > 0 && r.left >= 8 && r.right <= innerWidth - 8 && r.top >= 0 && r.bottom <= innerHeight;
  }, pp(n));
  await page.locator('#' + nm(4)).tap();
  check('tap opens the popover and loads its photo', (await meState(4)) === 'true' && (await page.locator('#' + pp(4)).isVisible()) && meReqs.length >= 1);
  await page.locator('#' + nm(4)).tap();
  check('second tap closes it', (await meState(4)) === 'false' && (await page.locator('#' + pp(4)).isHidden()));
  await page.locator('#' + nm(4)).tap();
  await page.locator('#' + nm(5)).tap();
  check('opening another closes the first', (await meState(4)) === 'false' && (await meState(5)) === 'true');
  await page.keyboard.press('Escape');
  check('Esc closes the popover', (await meState(5)) === 'false');
  await page.locator('#' + nm(5)).tap();
  await page.touchscreen.tap(4, 300);
  check('tap outside closes the popover', (await meState(5)) === 'false');
  check('contextmenu on a name is default-prevented', await page.evaluate((k) => {
    const ev = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
    document.getElementById(k).dispatchEvent(ev);
    return ev.defaultPrevented;
  }, nm(4)));
  check('names block the touch callout and text selection', await page.evaluate((k) => { const s = getComputedStyle(document.getElementById(k)); return (s.webkitTouchCallout || s['-webkit-touch-callout'] || 'none') === 'none' && s.userSelect === 'none'; }, nm(4)));
  await page.locator('#' + nm(6)).tap();
  await page.evaluate((s) => document.querySelector('#me-area-' + s + ' summary').click(), FIRST);
  await page.waitForTimeout(100);
  check('closing a group closes its open popover', (await page.locator('#' + pp(6)).count()) === 1 && (await page.locator('#' + pp(6)).isHidden()) && (await page.locator('#' + nm(6)).evaluate((e) => e.getAttribute('aria-expanded'))) === 'false');
  await page.evaluate((s) => { document.querySelector('#me-area-' + s + ' summary').click(); }, FIRST);
  await page.waitForTimeout(100);

  const cdp = await ctx.newCDPSession(page);
  const touch = (type, pt) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pt ? [{ x: pt.x, y: pt.y }] : [] });
  let pt = await meCenter(1);
  await touch('touchStart', pt);
  await page.waitForTimeout(550);
  check('touch hold opens the popover', (await meState(1)) === 'true' && (await page.locator('#' + nm(1)).evaluate((e) => e.parentElement.classList.contains('is-open'))));
  check('held popover stays inside a 360px viewport', await meInView(1));
  await touch('touchEnd');
  await page.waitForTimeout(250);
  check('releasing the hold closes it, and the click does not reopen it', (await meState(1)) === 'false' && (await page.locator('#' + pp(1)).isHidden()));
  pt = await meCenter(2);
  await touch('touchStart', pt);
  await page.waitForTimeout(100);
  await touch('touchMove', { x: pt.x, y: pt.y + 30 });
  await page.waitForTimeout(500);
  check('moving more than 10px before 400ms does not open it', (await meState(2)) === 'false');
  await touch('touchEnd');

  const scrollButtonTo = (p, k, y) => p.evaluate(([id, top]) => window.scrollBy(0, document.getElementById(id).getBoundingClientRect().top - top), [k, y]);
  const popRectOk = (p, k, vw, vh) => p.evaluate(([id, w, h]) => {
    const r = document.getElementById(id).getBoundingClientRect();
    return { ok: r.width > 0 && r.left >= -1 && r.right <= w + 1 && r.top >= -1 && r.bottom <= h + 1, rect: [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)] };
  }, [k, vw, vh]);

  for (const [vw, vh] of [[390, 664], [360, 640]]) {
    await page.setViewportSize({ width: vw, height: vh });
    for (const n of [1, 4, 10]) {
      for (const [label, targetY] of [['top', 100], ['mid', Math.round(vh / 2)], ['bot', vh - 80]]) {
        await scrollButtonTo(page, nm(n), targetY);
        const b = await page.locator('#' + nm(n)).boundingBox();
        await touch('touchStart', { x: b.x + Math.min(20, b.width / 2), y: b.y + b.height / 2 });
        await page.waitForTimeout(500);
        const res = await popRectOk(page, pp(n), vw, vh);
        check('touch ' + vw + 'x' + vh + ' #' + n + ' @ ' + label + ' stays in viewport', (await meState(n)) === 'true' && res.ok, JSON.stringify(res.rect));
        await touch('touchEnd');
        await page.waitForTimeout(200);
        check('touch ' + vw + 'x' + vh + ' #' + n + ' @ ' + label + ' closes on release', (await meState(n)) === 'false' && (await page.locator('#' + pp(n)).isHidden()));
      }
    }
  }
  await cdp.detach();

  // Tapping the popover body (not a link) closes it even when overlapping; links still work.
  await page.setViewportSize({ width: 390, height: 664 });
  await page.waitForTimeout(350);
  await scrollButtonTo(page, nm(1), 332);
  await page.locator('#' + nm(1)).tap();
  await page.locator('#' + pp(1) + ' img').tap();
  check('tapping popover body closes it', (await meState(1)) === 'false' && (await page.locator('#' + pp(1)).isHidden()));
  await page.locator('#' + nm(1)).tap();
  const linkWorks = await page.evaluate((k) => {
    const a = document.querySelector('#' + k + ' figcaption a[href^="http"]');
    a.addEventListener('click', (ev) => ev.preventDefault(), { once: true });
    return a.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })) === false;
  }, pp(1));
  check('clicking a link inside popover still works and does not swallow it', linkWorks && (await meState(1)) === 'true');
  await page.keyboard.press('Escape');

  // Popover caption: author, licence link, source link.
  const c1 = ME.areas[0].entries[0].credit;
  check('popover caption has author, licence link and Source link', await page.evaluate(([k, c]) => {
    const f = document.getElementById(k).querySelector('figcaption');
    const lic = [...f.querySelectorAll('a')].find((a) => a.textContent === c.licence && a.href === c.licence_url);
    const src = [...f.querySelectorAll('a')].find((a) => /^Source/.test(a.textContent) && a.href === c.source_url);
    return f.textContent.includes(c.author) && lic && src && lic.rel.includes('noopener');
  }, [pp(1), c1]));

  // Desktop: lazy photos, hover and keyboard focus (no touch).
  const dctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
  await serve(dctx);
  const dp = await dctx.newPage();
  const dreqs = [];
  dp.on('request', (r) => { if (r.url().includes('/assets/must-eat/')) dreqs.push(r.url()); });
  await dp.goto(ORIGIN + '/?now=2026-12-30T10:00#overview/food');
  await dp.waitForSelector('#must-eat');
  await dp.waitForTimeout(500);
  check('desktop: no photo requested on load', dreqs.length === 0);
  check('desktop: hero cards sit in three columns', await dp.evaluate((s) => { const x = [...document.querySelectorAll('#me-area-' + s + ' .me-hero')].map((e) => Math.round(e.getBoundingClientRect().top)); return x.length === 3 && x[0] === x[1] && x[1] === x[2]; }, FIRST));
  await dp.keyboard.press('Shift'); // keyboard modality, so focus() counts as :focus-visible
  await dp.focus('#' + nm(2));
  check('desktop keyboard focus shows the popover', await dp.locator('#' + pp(2)).isVisible());
  await dp.keyboard.press('Escape');
  check('desktop Esc hides it and keeps focus on the name', (await dp.locator('#' + pp(2)).isHidden()) && (await dp.evaluate(() => document.activeElement.id)) === nm(2));
  await dp.evaluate(() => document.activeElement.blur());
  const before = dreqs.length;
  await dp.hover('#' + nm(1));
  check('desktop hover shows the popover', await dp.locator('#' + pp(1)).isVisible());
  await dp.waitForFunction((k) => { const i = document.querySelector('#' + k + ' img'); return i.complete && i.naturalWidth > 0; }, pp(1), { timeout: 5000 }).then(() => check('popover photo loads', true), () => check('popover photo loads', false));
  check('hovering a name requests its photo', dreqs.length > before && dreqs.some((u) => u.includes(ME.areas[0].entries[0].image)));
  const pb = await dp.locator('#' + pp(1)).boundingBox();
  await dp.mouse.move(pb.x + pb.width / 2, pb.y + pb.height / 2, { steps: 5 });
  check('hover stays open when the mouse moves onto the popover', await dp.locator('#' + pp(1)).isVisible());
  check('desktop popover stays inside 1440px', pb.x >= 8 && pb.x + pb.width <= 1440 - 8);
  await dp.mouse.move(2, 2);
  check('desktop popover hides when the mouse leaves', await dp.locator('#' + pp(1)).isHidden());
  for (const n of [1, 4, 10]) {
    for (const [label, targetY] of [['top', 100], ['mid', 450], ['bot', 900 - 80]]) {
      await dp.mouse.move(2, 2);
      await scrollButtonTo(dp, nm(n), targetY);
      const b = await dp.locator('#' + nm(n)).boundingBox();
      await dp.mouse.move(b.x + Math.min(20, b.width / 2), b.y + b.height / 2);
      const res = await popRectOk(dp, pp(n), 1440, 900);
      check('desktop 1440x900 #' + n + ' @ ' + label + ' hover stays in viewport', (await dp.locator('#' + pp(n)).isVisible()) && res.ok, JSON.stringify(res.rect));
    }
  }
  await dctx.close();

  // Every day renders, no broken hrefs, no JS errors; dark mode works.
  for (let i = 1; i <= 10; i++) {
    await page.goto(ORIGIN + '/?now=2026-12-30T10:00#d' + i);
    await page.waitForSelector('.dayhead');
    const bad = await page.locator('a[href*="undefined"], a[href*="null"], [data-ko=""]').count();
    check('d' + i + ' no broken links', bad === 0, bad);
  }
  // Overview subsection tabs: roles, labels, switching, deep links, keyboard, all 12 sections, no overflow.
  await page.goto(ORIGIN + '/?now=2026-12-30T10:00#overview');
  await page.waitForSelector('.ov-tabs');
  const expectedSubtabs = [
    ['trip', 'Trip'],
    ['before', 'Before you go'],
    ['flights', 'Flights & stays'],
    ['food', 'Food & places'],
    ['help', 'Help']
  ];
  check('5 subsection tabs render with right labels and ARIA roles', await page.evaluate((exp) => {
    const tl = document.querySelector('.ov-tabs[role="tablist"]');
    const tabs = [...document.querySelectorAll('.ov-tabs [role="tab"]')];
    const panels = [...document.querySelectorAll('.ov-panel[role="tabpanel"]')];
    return !!tl && !!tl.getAttribute('aria-label') &&
      tabs.length === 5 && panels.length === 5 &&
      exp.every(([id, label], i) => tabs[i].id === 'ov-tab-' + id &&
        tabs[i].textContent.trim() === label &&
        tabs[i].getAttribute('aria-controls') === 'ov-panel-' + id &&
        panels[i].id === 'ov-panel-' + id &&
        panels[i].getAttribute('aria-labelledby') === 'ov-tab-' + id);
  }, expectedSubtabs));
  check('only Trip is selected by default', await page.evaluate(() => {
    const sel = [...document.querySelectorAll('.ov-tabs [role="tab"]')].filter((t) => t.getAttribute('aria-selected') === 'true');
    const vis = [...document.querySelectorAll('.ov-panel')].filter((p) => !p.hidden);
    return sel.length === 1 && sel[0].id === 'ov-tab-trip' && vis.length === 1 && vis[0].id === 'ov-panel-trip';
  }));

  const sectionChecks = {
    trip: (p) => !!p.querySelector('h2') && p.textContent.includes('Trip summary') && !!p.querySelector('details.notice'),
    before: (p) => !!p.querySelector('.firsttimer') && !!p.querySelector('details.packing'),
    flights: (p) => p.textContent.includes('Flights') && p.textContent.includes('Stays'),
    food: (p) => !!p.querySelector('#must-eat') && p.textContent.includes('All places') && p.textContent.includes('food, shopping & sightseeing map'),
    help: (p) => p.textContent.includes('Phrases & emergency numbers') && p.textContent.includes('Photo credits')
  };
  for (const [id] of expectedSubtabs) {
    await page.locator('#ov-tab-' + id).click();
    const okPanel = await page.evaluate((sub) => {
      const sel = [...document.querySelectorAll('.ov-tabs [role="tab"]')].filter((t) => t.getAttribute('aria-selected') === 'true');
      const vis = [...document.querySelectorAll('.ov-panel')].filter((p) => !p.hidden);
      return sel.length === 1 && sel[0].id === 'ov-tab-' + sub && vis.length === 1 && vis[0].id === 'ov-panel-' + sub;
    }, id);
    const okSec = await page.evaluate(({ sub, fnStr }) => {
      const p = document.getElementById('ov-panel-' + sub);
      return eval('(' + fnStr + ')')(p);
    }, { sub: id, fnStr: sectionChecks[id].toString() });
    check('clicking ' + id + ' shows only its panel and sections', okPanel && okSec);
  }

  // Deep link #overview/<sub>, top Overview tab active, back/forward, palette/dark-mode survival.
  await page.goto(ORIGIN + '/?now=2026-12-30T10:00#overview/food');
  await page.waitForSelector('#must-eat');
  check('deep link #overview/food opens Food & places and keeps top Overview tab active',
    (await page.locator('.tabs a.tab[href="#overview"]').getAttribute('aria-pressed')) === 'true' &&
    (await page.locator('#ov-tab-food').getAttribute('aria-selected')) === 'true' &&
    await page.locator('#ov-panel-food').isVisible());
  await page.locator('[data-action="set-pal"][data-pal="winter"]').click();
  check('palette switch preserves active subsection',
    (await page.locator('#ov-tab-food').getAttribute('aria-selected')) === 'true' &&
    (await page.locator('#app.p-winter').count()) === 1);
  await page.locator('#ov-tab-help').click();
  await page.goBack();
  check('browser back returns to #overview/food',
    (await page.evaluate(() => location.hash)) === '#overview/food' &&
    (await page.locator('#ov-tab-food').getAttribute('aria-selected')) === 'true');

  // Keyboard navigation (ArrowRight / ArrowLeft).
  await page.locator('#ov-tab-trip').click();
  await page.locator('#ov-tab-trip').focus();
  await page.keyboard.press('ArrowRight');
  check('ArrowRight activates next subsection tab and moves focus',
    (await page.locator('#ov-tab-before').getAttribute('aria-selected')) === 'true' &&
    (await page.evaluate(() => document.activeElement.id)) === 'ov-tab-before');
  await page.keyboard.press('ArrowLeft');
  check('ArrowLeft returns to Trip tab and moves focus',
    (await page.locator('#ov-tab-trip').getAttribute('aria-selected')) === 'true' &&
    (await page.evaluate(() => document.activeElement.id)) === 'ov-tab-trip');

  // During trip: today card (12th section) appears in Trip subsection; Back to overview works from day page.
  await page.goto(ORIGIN + '/?now=2026-12-17T13:00#overview');
  await page.waitForSelector('.todaycard');
  check('during trip, todaycard renders in Trip panel', (await page.locator('#ov-panel-trip .todaycard').count()) === 1);
  await page.goto(ORIGIN + '/?now=2026-12-30T10:00#d4');
  await page.waitForSelector('.hdc-home');
  await page.locator('.hdc-home').click();
  await page.waitForSelector('.ov-tabs');
  check('Back to overview returns to Trip overview', (await page.locator('#ov-tab-trip').getAttribute('aria-selected')) === 'true');

  // All 12 overview sections reachable and zero horizontal overflow at 390px and 1280px on every subsection.
  for (const vw of [390, 1280]) {
    await page.setViewportSize({ width: vw, height: 800 });
    for (const [id] of expectedSubtabs) {
      await page.goto(ORIGIN + '/?now=2026-12-17T13:00#overview/' + id);
      await page.waitForSelector('#ov-panel-' + id);
      const noOverflow = await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
      check('no horizontal overflow at ' + vw + 'px on ' + id, noOverflow);
    }
  }
  await page.setViewportSize({ width: 390, height: 844 });

  // Wet-weather toggle, deep links, back/forward, keyboard nav, all 10 days, privacy.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(ORIGIN + '/?now=2026-12-30T10:00#d1');
  await page.waitForSelector('.day-tabs');
  check('d1 has Normal plan and Wet weather toggle tabs with ARIA roles', await page.evaluate(() => {
    const tl = document.querySelector('.day-tabs[role="tablist"]');
    const tabs = [...document.querySelectorAll('.day-tabs [role="tab"]')];
    return !!tl && tabs.length === 2 &&
      tabs[0].id === 'day-tab-normal' && tabs[0].textContent.trim() === 'Normal plan' &&
      tabs[0].getAttribute('aria-selected') === 'true' && tabs[0].getAttribute('tabindex') === '0' &&
      tabs[1].id === 'day-tab-wet' && /Wet weather/.test(tabs[1].textContent) &&
      tabs[1].getAttribute('aria-selected') === 'false' && tabs[1].getAttribute('tabindex') === '-1';
  }));
  await page.locator('#day-tab-wet').click();
  await page.waitForSelector('.wetcard');
  check('clicking Wet weather switches hash to #d1/wet and keeps Day 1 tab pressed',
    (await page.evaluate(() => location.hash)) === '#d1/wet' &&
    (await page.locator('.tabs a.tab[href="#d1"]').getAttribute('aria-pressed')) === 'true' &&
    (await page.locator('#day-tab-wet').getAttribute('aria-selected')) === 'true');
  await page.goBack();
  check('browser back returns from #d1/wet to #d1 normal plan',
    (await page.evaluate(() => location.hash)) === '#d1' &&
    (await page.locator('#day-tab-normal').getAttribute('aria-selected')) === 'true' &&
    (await page.locator('.wetcard').count()) === 0);
  await page.goForward();
  check('browser forward returns to #d1/wet',
    (await page.evaluate(() => location.hash)) === '#d1/wet' &&
    (await page.locator('#day-tab-wet').getAttribute('aria-selected')) === 'true' &&
    (await page.locator('.wetcard').count()) === 1);

  // Keyboard navigation on day toggle (ArrowLeft / ArrowRight / Home / End).
  await page.locator('#day-tab-wet').focus();
  await page.keyboard.press('ArrowLeft');
  check('ArrowLeft on day toggle activates Normal plan and moves focus',
    (await page.locator('#day-tab-normal').getAttribute('aria-selected')) === 'true' &&
    (await page.evaluate(() => document.activeElement.id)) === 'day-tab-normal');
  await page.keyboard.press('ArrowRight');
  check('ArrowRight on day toggle activates Wet weather and moves focus',
    (await page.locator('#day-tab-wet').getAttribute('aria-selected')) === 'true' &&
    (await page.evaluate(() => document.activeElement.id)) === 'day-tab-wet');
  await page.keyboard.press('Home');
  check('Home on day toggle returns to Normal plan', (await page.locator('#day-tab-normal').getAttribute('aria-selected')) === 'true');
  await page.keyboard.press('End');
  check('End on day toggle moves to Wet weather', (await page.locator('#day-tab-wet').getAttribute('aria-selected')) === 'true');

  // Deep links #d4/wet and #d1/normal.
  await page.goto(ORIGIN + '/?now=2026-12-30T10:00#d1/normal');
  await page.waitForSelector('.dayhead');
  check('#d1/normal shows normal plan', (await page.locator('#day-tab-normal').getAttribute('aria-selected')) === 'true' && (await page.locator('.wetcard').count()) === 0);
  await page.goto(ORIGIN + '/?now=2026-12-30T10:00#d4/wet');
  await page.waitForSelector('.wetcard');
  check('#d4/wet shows high rain risk, forecast context, and wet stops',
    (await page.locator('.wetcard .wet-risk-high').count()) === 1 &&
    (await page.locator('.wet-fc-row').count()) === 2 &&
    (await page.locator('.tli h4', { hasText: 'Arte Museum Busan' }).count()) === 1 &&
    (await page.locator('.tabs a.tab[href="#d4"]').getAttribute('aria-pressed')) === 'true');

  // All 10 days have wet-weather stops and pass privacy checks.
  for (let i = 1; i <= 10; i++) {
    await page.goto(ORIGIN + '/?now=2026-12-30T10:00#d' + i + '/wet');
    await page.waitForSelector('.wetcard');
    const okWet = await page.evaluate(() => {
      const t = document.getElementById('app').textContent;
      const badLinks = document.querySelectorAll('a[href*="undefined"], a[href*="null"]').length;
      const stops = document.querySelectorAll('#day-panel-wet .tli').length;
      const leak = /internal_notes|INTERNAL|airbnb\.com|ogin[-a-z0-9 ]*gil|옥인길|\bSoy(?!ang\b)[a-z]{2,}\b/i.test(t);
      return badLinks === 0 && stops > 0 && !leak;
    });
    check('d' + i + '/wet renders wet stops cleanly with no privacy leaks', okWet);
  }

  // Checklist tab, progress bars, Day->Checklist sync, reload persistence, filters, Checklist->Day sync.
  await page.goto(ORIGIN + '/?now=2026-12-30T10:00#d4');
  await page.waitForSelector('.dayhead');
  check('Checklist tab sits beside Overview in top tab bar', await page.evaluate(() => {
    const tabs = [...document.querySelectorAll('.tabs a.tab')];
    return tabs.length >= 2 && tabs[0].getAttribute('href') === '#overview' && tabs[1].getAttribute('href') === '#checklist';
  }));
  const d4FirstVisit = page.locator('.visit-btn[data-visit-id="d4-normal-0"]');
  await d4FirstVisit.click();
  check('Day stop Mark visited toggles to Visited and updates Checklist tab count',
    (await d4FirstVisit.getAttribute('aria-pressed')) === 'true' &&
    /Visited/.test(await d4FirstVisit.textContent()) &&
    /^1\//.test(await page.locator('.cl-tab-cnt').textContent()));
  await page.locator('#day-tab-wet').click();
  await page.waitForSelector('.visit-btn[data-visit-id="d4-normal-5"]');
  await page.locator('.visit-btn[data-visit-id="d4-normal-5"]').click();
  check('Wet stop Mark visited toggles to Visited and updates count to 2',
    (await page.locator('.visit-btn[data-visit-id="d4-normal-5"]').getAttribute('aria-pressed')) === 'true' &&
    /^2\//.test(await page.locator('.cl-tab-cnt').textContent()));

  await page.locator('.tabs a.tab[href="#checklist"]').click();
  await page.waitForSelector('.cl-summary');
  check('Checklist shows 2 visited, Seoul+Busan breakdown, and 10 day cards', await page.evaluate(() => {
    const overall = document.querySelector('.cl-stat-label').textContent;
    const cities = document.querySelectorAll('.cl-city').length;
    const days = document.querySelectorAll('.cl-day').length;
    const wetMarkers = document.querySelectorAll('.cl-kind-wet').length;
    const visitedTiles = document.querySelectorAll('.cl-tile.is-visited').length;
    return /^2 \/ \d+/.test(overall) && cities === 2 && days === 10 && wetMarkers === 13 && visitedTiles === 2 &&
      document.querySelector('.cl-tile[data-visit-id="d4-normal-0"]').classList.contains('is-visited') &&
      document.querySelector('.cl-tile[data-visit-id="d4-normal-5"]').classList.contains('is-visited');
  }));

  await page.reload();
  await page.waitForSelector('.cl-summary');
  check('Checklist visited state survives reload',
    (await page.locator('.cl-tile.is-visited').count()) === 2 &&
    /^2 \/ \d+/.test(await page.locator('.cl-stat-label').textContent()));

  // Filter chips: Visited, To revisit, All.
  await page.locator('.cl-filter[data-cl-filter="visited"]').click();
  check('Visited filter shows only the 2 visited tiles',
    (await page.locator('.cl-tile').count()) === 2 && (await page.locator('.cl-tile.is-visited').count()) === 2);
  await page.locator('.cl-filter[data-cl-filter="unvisited"]').click();
  check('To revisit filter hides visited tiles',
    (await page.locator('.cl-tile.is-visited').count()) === 0 && (await page.locator('.cl-tile').count()) === 101);
  await page.locator('.cl-filter[data-cl-filter="all"]').click();
  check('Checklist contains MAPLE AGIT tiles on d8 (main + Plan B)',
    (await page.locator('.cl-day[data-day-id="d8"] .cl-tile', { hasText: 'MAPLE AGIT' }).count()) === 2);

  // Toggle on Checklist syncs back to Day view (and Day 4 remembers Wet mode from kr2026-daymode).
  await page.locator('.cl-tile[data-visit-id="d4-normal-0"]').click();
  check('Toggling tile on Checklist updates count to 1', /^1 \/ \d+/.test(await page.locator('.cl-stat-label').textContent()));
  await page.locator('.cl-day[data-day-id="d4"] .cl-day-link').click();
  await page.waitForSelector('.day-tabs');
  check('Day 4 remembers Wet mode from kr2026-daymode', (await page.locator('#day-tab-wet').getAttribute('aria-selected')) === 'true');
  await page.locator('#day-tab-normal').click();
  await page.waitForSelector('.visit-btn[data-visit-id="d4-normal-0"]');
  check('Checklist untoggle reflects in Day 4 view',
    (await page.locator('.visit-btn[data-visit-id="d4-normal-0"]').getAttribute('aria-pressed')) === 'false');
  await page.evaluate(() => { localStorage.removeItem('kr2026-visited'); localStorage.removeItem('kr2026-daymode'); });

  // Checklist dedupe (Day 1 has 5 tiles not 10; shared Day 1 stop stays synced across Normal, Wet, and Checklist).
  await page.goto(ORIGIN + '/?now=2026-12-30T10:00#checklist');
  await page.waitForSelector('.cl-summary');
  check('Day 1 has 5 deduplicated tiles and 0 Wet badges in #checklist', await page.evaluate(() => {
    const d1 = document.querySelector('.cl-day[data-day-id="d1"]');
    return d1.querySelectorAll('.cl-tile').length === 5 && d1.querySelectorAll('.cl-kind-wet').length === 0;
  }));
  await page.goto(ORIGIN + '/?now=2026-12-30T10:00#d1');
  await page.waitForSelector('.visit-btn[data-visit-id="d1-normal-0"]');
  await page.locator('.visit-btn[data-visit-id="d1-normal-0"]').click();
  await page.locator('#day-tab-wet').click();
  await page.waitForSelector('.wetcard');
  check('Shared Day 1 stop ticked in Normal shows visited in Wet view',
    (await page.locator('.visit-btn[data-visit-id="d1-normal-0"]').getAttribute('aria-pressed')) === 'true');
  await page.goto(ORIGIN + '/?now=2026-12-30T10:00#checklist');
  await page.waitForSelector('.cl-summary');
  check('Shared Day 1 stop shows visited in #checklist',
    await page.locator('.cl-tile[data-visit-id="d1-normal-0"]').evaluate((el) => el.classList.contains('is-visited')));
  await page.evaluate(() => { localStorage.removeItem('kr2026-visited'); localStorage.removeItem('kr2026-daymode'); });

  // Zero horizontal overflow at 390px and 1280px on day normal, day wet, and checklist.
  for (const vw of [390, 1280]) {
    await page.setViewportSize({ width: vw, height: 800 });
    for (const h of ['#d1', '#d1/wet', '#d4', '#d4/wet', '#checklist']) {
      await page.goto(ORIGIN + '/?now=2026-12-30T10:00' + h);
      await page.waitForSelector(h === '#checklist' ? '.cl-summary' : '.day-tabs');
      const noOverflow = await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
      check('no horizontal overflow at ' + vw + 'px on ' + h, noOverflow);
    }
  }
  await page.setViewportSize({ width: 390, height: 844 });

  // Right now panel: pre-trip, in-trip, Normal/Wet sync, dropdown, See all, food filters, convenience store, geolocation, overflow.
  await page.evaluate(() => { localStorage.removeItem('kr2026-daymode'); localStorage.removeItem('kr2026-mode'); localStorage.removeItem('kr2026-pal'); });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(ORIGIN + '/?now=2026-12-12T12:00');
  await page.waitForSelector('#right-now');
  check('pre-trip panel is above ov-tabs, visible on load without scrolling, and shows Day 1 first stop', await page.evaluate(() => {
    const rn = document.getElementById('right-now');
    const ov = document.querySelector('.ov-tabs');
    const r = rn.getBoundingClientRect();
    const pos = rn.compareDocumentPosition(ov);
    return !!(pos & Node.DOCUMENT_POSITION_FOLLOWING) && r.top < innerHeight &&
      /Starts Sun 13 Dec/.test(rn.textContent) &&
      /Land at Incheon/.test(rn.textContent) &&
      rn.querySelector('.rn-open-day').getAttribute('href') === '#d1';
  }));
  check('pre-trip no horizontal overflow at 390px', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));

  // In-trip ?now=2026-12-14T13:00: shows current/next stop, Normal/Wet switch updates panel & syncs with Day 2.
  await page.goto(ORIGIN + '/?now=2026-12-14T13:00#overview');
  await page.waitForSelector('#right-now');
  check('in-trip 14 Dec 13:00 shows Lunch now and Bellarsi next in Normal mode', await page.evaluate(() => {
    const rn = document.getElementById('right-now');
    const txt = rn.querySelector('.rn-next-card').textContent;
    return /Now/.test(txt) && /Lunch in Seochon/.test(txt) && /Up next/.test(txt) && /Bellarsi/.test(txt) &&
      rn.querySelector('.rn-open-day').getAttribute('href') === '#d2';
  }));
  await page.locator('.rn-modebtn[data-daymode="wet"]').click();
  check('switching to Wet on panel updates Open Day 2 href to #d2/wet and removes Bellarsi nav', await page.evaluate(() => {
    const rn = document.getElementById('right-now');
    return rn.querySelector('.rn-open-day').getAttribute('href') === '#d2/wet' &&
      rn.querySelectorAll('.rn-next-card .rn-stop-links').length === 0;
  }));
  await page.locator('.rn-open-day').click();
  await page.waitForSelector('.wetcard');
  check('Day 2 opens in Wet mode matching panel switch', (await page.locator('#day-tab-wet').getAttribute('aria-selected')) === 'true');
  await page.goto(ORIGIN + '/?now=2026-12-14T17:00#overview');
  await page.waitForSelector('#right-now');
  check('in-trip 14 Dec 17:00 in Wet mode shows Kyobo Book Centre now and DDP next', await page.evaluate(() => {
    const txt = document.querySelector('#right-now .rn-next-card').textContent;
    return /Kyobo Book Centre/.test(txt) && /Dongdaemun Design Plaza/.test(txt);
  }));
  await page.locator('.rn-modebtn[data-daymode="normal"]').click();
  check('switching back to Normal at 17:00 shows Paris Baguette and Gwanghwamun Square', await page.evaluate(() => {
    const txt = document.querySelector('#right-now .rn-next-card').textContent;
    return /Paris Baguette Gwanghwamun 1945/.test(txt) && /Gwanghwamun Square/.test(txt) &&
      document.querySelector('#right-now .rn-open-day').getAttribute('href') === '#d2';
  }));
  await page.evaluate(() => localStorage.removeItem('kr2026-daymode'));

  // Area dropdown, food category filter pills, convenience store fallback, and "See all in <Area> ->".
  await page.goto(ORIGIN + '/?now=2026-12-14T13:00#overview');
  await page.waitForSelector('#right-now');
  await page.selectOption('#rn-area-select', 'yeongdo');
  check('area dropdown switches top 3 picks to Yeongdo', await page.evaluate(() => {
    const txt = document.querySelector('#right-now .rn-picks').textContent;
    return /Mongjak/.test(txt) && /Ttosia/.test(txt) && /Keopimimi/.test(txt) &&
      document.querySelector('#right-now .rn-see-all').textContent.includes('Yeongdo');
  }));
  check('convenience store fallback searches area Korean name without GPS', await page.evaluate(() => {
    const links = [...document.querySelectorAll('#right-now .rn-conv-links a')].map((a) => decodeURIComponent(a.getAttribute('href')));
    return links.length === 1 && links[0].startsWith('https://map.naver.com/') && links[0].includes('편의점 영도');
  }));
  await page.locator('.rn-cat-pill[data-cat="cafe"]').click();
  check('Cafe / dessert pill filters Yeongdo picks to cafes/bakeries', await page.evaluate(() => {
    const picks = [...document.querySelectorAll('#right-now .rn-pick')];
    return picks.length === 3 && /Keopimimi/.test(picks[0].textContent) && /Mejongdeukon/.test(picks[1].textContent) && /Gureume/.test(picks[2].textContent);
  }));
  await page.selectOption('#rn-area-select', 'seochon');
  check('empty category state shows clean message for Seochon Cafe / dessert', await page.evaluate(() => {
    const txt = document.querySelector('#right-now .rn-picks').textContent;
    return /No Cafe \/ dessert picks/.test(txt);
  }));
  await page.locator('.rn-cat-pill[data-cat="snack"]').click();
  check('Street food / snack pill in Seochon shows Tongin Market lunchbox with not verified rating', await page.evaluate(() => {
    const txt = document.querySelector('#right-now .rn-picks').textContent;
    return /Tongin Market/.test(txt) && /not verified/.test(txt);
  }));
  await page.locator('.rn-cat-pill[data-cat="all"]').click();
  await page.selectOption('#rn-area-select', 'haeundae');
  await page.locator('.rn-see-all').click();
  await page.waitForFunction(() => location.hash === '#overview/food' && document.getElementById('me-area-haeundae').open);
  check('See all in Haeundae jumps to #overview/food and opens me-area-haeundae', true);

  // Mocked geolocation: inside Korea (Haeundae) vs outside Korea (Singapore).
  await page.goto(ORIGIN + '/?now=2026-12-14T13:00#overview');
  await page.waitForSelector('#right-now');
  await page.evaluate(() => {
    navigator.geolocation.getCurrentPosition = (ok) => ok({ coords: { latitude: 35.159, longitude: 129.160 } });
  });
  await page.locator('[data-action="rn-gps"]').click();
  check('GPS in Haeundae picks haeundae and centres convenience store search on GPS', await page.evaluate(() => {
    const sel = document.getElementById('rn-area-select').value;
    const naverHref = document.querySelector('#right-now .rn-conv-links a.nb-naver').getAttribute('href');
    return sel === 'haeundae' && /35\.159/.test(naverHref) && /129\.160/.test(naverHref);
  }));
  await page.evaluate(() => {
    navigator.geolocation.getCurrentPosition = (ok) => ok({ coords: { latitude: 1.29, longitude: 103.85 } });
  });
  await page.locator('[data-action="rn-gps"]').click();
  check('GPS in Singapore falls back to itinerary area with outside-Korea message', await page.evaluate(() => {
    const status = document.querySelector('#right-now .rn-gps-status').textContent;
    const sel = document.getElementById('rn-area-select').value;
    return /outside Korea/i.test(status) && sel === 'seochon';
  }));

  // Zero horizontal overflow at 390px and 1280px for panel states (pre-trip, in-trip, post-trip).
  for (const vw of [390, 1280]) {
    await page.setViewportSize({ width: vw, height: 800 });
    for (const now of ['2026-12-12T12:00', '2026-12-14T13:00', '2026-12-30T10:00']) {
      await page.goto(ORIGIN + '/?now=' + now + '#overview');
      await page.waitForSelector('#right-now');
      const noOverflow = await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth &&
        [...document.querySelectorAll('#right-now .rn-card, #right-now .rn-cat-pills, #right-now .rn-select')].every((el) => el.getBoundingClientRect().right <= innerWidth + 1));
      check('Right now no horizontal overflow at ' + vw + 'px (' + now + ')', noOverflow);
    }
  }
  await page.setViewportSize({ width: 390, height: 844 });

  // Food photo preview popovers across Right now, Day timelines (normal + wet + backups + restaurant), All places, 10-day board, and dark-mode contrast.
  await page.evaluate(() => { localStorage.removeItem('kr2026-mode'); localStorage.removeItem('kr2026-pal'); });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(ORIGIN + '/?now=2026-12-14T13:00#overview');
  await page.waitForSelector('#right-now .rn-picks .me-name');
  // 1) "What to eat nearby" tap opens popover, image loads, stays inside 390px viewport.
  const rnPickBtn = page.locator('#right-now .rn-picks .me-name').first();
  const rnPickPopId = await rnPickBtn.getAttribute('aria-controls');
  await rnPickBtn.tap();
  await page.waitForFunction((id) => {
    const img = document.querySelector('#' + id + ' img');
    return img && img.complete && img.naturalWidth > 0;
  }, rnPickPopId, { timeout: 5000 });
  const rnPickRectOk = await page.evaluate((id) => {
    const r = document.getElementById(id).getBoundingClientRect();
    return r.width > 0 && r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight &&
      document.documentElement.scrollWidth <= document.documentElement.clientWidth;
  }, rnPickPopId);
  check('Right now "What to eat nearby" tap opens popover with loaded img inside 390px',
    (await rnPickBtn.getAttribute('aria-expanded')) === 'true' && rnPickRectOk);
  await page.keyboard.press('Escape');

  // 2) Right now "Next itinerary stop" meal stop has preview; generic non-meal stop does not.
  const rnNowBtn = page.locator('#right-now .rn-stop-place .me-name').first();
  const rnNowPopId = await rnNowBtn.getAttribute('aria-controls');
  await rnNowBtn.tap();
  await page.waitForFunction((id) => {
    const img = document.querySelector('#' + id + ' img');
    return img && img.complete && img.naturalWidth > 0;
  }, rnNowPopId, { timeout: 5000 });
  check('Right now meal stop trigger opens popover with loaded img',
    (await rnNowBtn.getAttribute('aria-expanded')) === 'true');
  await page.keyboard.press('Escape');
  await page.goto(ORIGIN + '/?now=2026-12-12T12:00#overview');
  await page.waitForSelector('#right-now');
  check('Non-meal stop in Right now gets no trigger', (await page.locator('#right-now .rn-stop-place .me-name').count()) === 0);

  // 3) Day normal view: meal heading, restaurant line, backup item open popovers; non-meal & generic get none.
  await page.goto(ORIGIN + '/?now=2026-12-30T10:00#d5');
  await page.waitForSelector('.dayhead');
  const d5MealBtn = page.locator('.tli h4 .me-name').first();
  const d5MealPopId = await d5MealBtn.getAttribute('aria-controls');
  await d5MealBtn.tap();
  await page.waitForFunction((id) => {
    const img = document.querySelector('#' + id + ' img');
    return img && img.complete && img.naturalWidth > 0;
  }, d5MealPopId, { timeout: 5000 });
  check('Day normal meal stop heading opens popover with loaded img',
    (await d5MealBtn.getAttribute('aria-expanded')) === 'true');
  await page.keyboard.press('Escape');

  const d5RestBtn = page.locator('.tli .restaurant .me-name').first();
  const d5RestPopId = await d5RestBtn.getAttribute('aria-controls');
  await d5RestBtn.tap();
  await page.waitForFunction((id) => {
    const img = document.querySelector('#' + id + ' img');
    return img && img.complete && img.naturalWidth > 0;
  }, d5RestPopId, { timeout: 5000 });
  check('Day normal restaurant line opens popover with loaded img',
    (await d5RestBtn.getAttribute('aria-expanded')) === 'true');
  await page.keyboard.press('Escape');

  // Backup inside <details class="planb backups"> must not be clipped.
  await page.goto(ORIGIN + '/?now=2026-12-30T10:00#d2');
  await page.waitForSelector('.dayhead');
  const d2Lunch = page.locator('.tli', { hasText: 'Lunch in Seochon' });
  await d2Lunch.locator('details.backups summary').click();
  const d2BkBtn = d2Lunch.locator('.bk .me-name').first();
  const d2BkPopId = await d2BkBtn.getAttribute('aria-controls');
  await d2BkBtn.tap();
  await page.waitForFunction((id) => {
    const img = document.querySelector('#' + id + ' img');
    return img && img.complete && img.naturalWidth > 0;
  }, d2BkPopId, { timeout: 5000 });
  const bkUnclipped = await page.evaluate((id) => {
    const r = document.getElementById(id).getBoundingClientRect();
    const det = document.getElementById(id).closest('details.backups');
    return r.height > 80 && getComputedStyle(det).overflow !== 'hidden';
  }, d2BkPopId);
  check('Day backup item opens unclipped popover with loaded img', bkUnclipped);
  await page.keyboard.press('Escape');
  check('Unphotographed meal stop (Paris Baguette on d2) gets no trigger',
    (await page.locator('.tli', { hasText: 'Paris Baguette' }).locator('.me-name').count()) === 0);
  check('Non-meal stop (Hanbok on d2) gets no trigger',
    (await page.locator('.tli', { hasText: 'Hanbok' }).locator('h4 .me-name').count()) === 0);
  await page.goto(ORIGIN + '/?now=2026-12-30T10:00#d9');
  await page.waitForSelector('.dayhead');
  check('Generic TBD restaurant line on d9 Yeonnam-dong cafés gets no trigger',
    (await page.locator('.tli', { hasText: 'Yeonnam-dong cafés' }).locator('.restaurant .me-name').count()) === 0);

  // 3b) Restaurant lines with alternatives always show the primary restaurant's photo (not an alt's).
  const restCases = [
    ['d1', 'Ginseng chicken soup', 'seochon-9-tosokchonsamgyetang.jpg'],
    ['d2', 'Lunch in Seochon', 'seochon-2-ongsimi-gyeongbokgungjeom.jpg'],
    ['d5', 'Dinner near Nampo', 'nampo-jagalchi-9-halmaegayamilmyeon.jpg'],
    ['d6', 'Lunch near Haeundae', 'haeundae-6-geumsubokguk-haeundaebonjeom.jpg'],
    ['d6', 'Dinner in Gwangalli', 'gwangalli-3-ojingeoranghaemurirang.jpg'],
    ['d7', 'Dinner in Myeongdong', 'myeongdong-8-myeongdonggyoja-bonjeom.jpg'],
    ['d8', 'Korean BBQ dinner', 'myeongdong-7-wangbijip-myeongdongjungangjeom.jpg'],
    ['d9', 'Mangwon Market lunch', 'mangwon-6-basakmacha.jpg']
  ];
  for (const [dayId, stopText, wantFile] of restCases) {
    await page.goto(ORIGIN + '/?now=2026-12-30T10:00#' + dayId);
    await page.waitForSelector('.dayhead');
    const src = await page.locator('.tli', { hasText: stopText }).locator('.restaurant .me-pop img').getAttribute('data-src');
    check(dayId + ' restaurant line (' + stopText + ') picks primary photo ' + wantFile,
      Boolean(src && src.endsWith('/' + wantFile)), src);
  }
  await page.goto(ORIGIN + '/?now=2026-12-30T10:00#d6');
  await page.waitForSelector('.dayhead');
  const d6HeadSrc = await page.locator('.tli', { hasText: 'Dinner in Gwangalli' }).locator('h4 .me-pop img').getAttribute('data-src');
  check('d6 Gwangalli dinner heading picks primary Ojingeoranghaemurirang',
    Boolean(d6HeadSrc && d6HeadSrc.endsWith('/gwangalli-3-ojingeoranghaemurirang.jpg')), d6HeadSrc);

  // 4) Day wet view: d8/wet Korean BBQ dinner has preview; d7/wet generic "Dinner in Myeongdong" gets none.
  await page.goto(ORIGIN + '/?now=2026-12-30T10:00#d8/wet');
  await page.waitForSelector('.wetcard');
  const d8WetBtn = page.locator('#day-panel-wet .tli', { hasText: 'Korean BBQ dinner' }).locator('h4 .me-name');
  const d8WetPopId = await d8WetBtn.getAttribute('aria-controls');
  await d8WetBtn.tap();
  await page.waitForFunction((id) => {
    const img = document.querySelector('#' + id + ' img');
    return img && img.complete && img.naturalWidth > 0;
  }, d8WetPopId, { timeout: 5000 });
  check('Wet day meal stop (Korean BBQ dinner on d8/wet) opens popover with loaded img',
    (await d8WetBtn.getAttribute('aria-expanded')) === 'true');
  await page.keyboard.press('Escape');
  await page.goto(ORIGIN + '/?now=2026-12-30T10:00#d7/wet');
  await page.waitForSelector('.wetcard');
  check('Generic wet meal stop (Dinner in Myeongdong on d7/wet) gets no trigger',
    (await page.locator('#day-panel-wet .tli .me-name').count()) === 0);

  // 5) Overview All places + 10-day board: food items open popovers with loaded images, non-food get none.
  await page.goto(ORIGIN + '/?now=2026-12-30T10:00#overview/food');
  await page.waitForSelector('.pinlist');
  const pinCount = await page.locator('.pinlist .me-name').count();
  check('All places wires food pins and skips non-food pins', pinCount === 9, pinCount);
  const pinBtn = page.locator('.pinlist .me-name').first();
  const pinPopId = await pinBtn.getAttribute('aria-controls');
  await pinBtn.tap();
  await page.waitForFunction((id) => {
    const img = document.querySelector('#' + id + ' img');
    return img && img.complete && img.naturalWidth > 0;
  }, pinPopId, { timeout: 5000 });
  check('All places food pin opens popover with loaded img',
    (await pinBtn.getAttribute('aria-expanded')) === 'true');
  await page.keyboard.press('Escape');

  const boardBtn = page.locator('.board .csname .me-name').first();
  const boardPopId = await boardBtn.getAttribute('aria-controls');
  await boardBtn.tap();
  await page.waitForFunction((id) => {
    const img = document.querySelector('#' + id + ' img');
    return img && img.complete && img.naturalWidth > 0;
  }, boardPopId, { timeout: 5000 });
  const boardRectOk = await page.evaluate((id) => {
    const pop = document.getElementById(id);
    const r = pop.getBoundingClientRect();
    return r.width > 150 && r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight;
  }, boardPopId);
  check('10-day board meal item opens unclipped popover with loaded img inside viewport', boardRectOk);
  await page.keyboard.press('Escape');

  // Unique IDs across the whole food overview page.
  const dupIds = await page.evaluate(() => {
    const ids = [...document.querySelectorAll('[id]')].map((x) => x.id);
    return ids.length - new Set(ids).size;
  });
  check('all element IDs on food overview are unique', dupIds === 0, dupIds);

  // 6) Dark-mode contrast across all 3 dark themes + zero horizontal overflow at 390px and 1280px.
  for (const pal of ['pastel', 'winter', 'hanok']) {
    await page.evaluate((p) => {
      localStorage.setItem('kr2026-mode', 'dark');
      localStorage.setItem('kr2026-pal', p);
    }, pal);
    for (const vw of [390, 1280]) {
      await page.setViewportSize({ width: vw, height: 844 });
      await page.goto(ORIGIN + '/?now=2026-12-14T13:00#overview/food');
      await page.waitForSelector('#right-now .rn-picks .me-name');
      const btn = page.locator('#right-now .rn-picks .me-name').first();
      const popId = await btn.getAttribute('aria-controls');
      await btn.tap();
      await page.waitForFunction((id) => {
        const img = document.querySelector('#' + id + ' img');
        return img && img.complete && img.naturalWidth > 0;
      }, popId, { timeout: 5000 });
      const metrics = await page.evaluate((id) => {
        function parseRgb(str) {
          const m = str.match(/\d+(\.\d+)?/g);
          const vals = m ? m.slice(0, 3).map(Number) : [0, 0, 0];
          return str.startsWith('color(srgb') ? vals.map((v) => v * 255) : vals;
        }
        function lum(rgb) {
          const c = rgb.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
          return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
        }
        function cr(a, b) {
          const la = lum(a), lb = lum(b);
          return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
        }
        const pop = document.getElementById(id);
        const cap = pop.querySelector('figcaption');
        const note = pop.querySelector('.me-imgnote');
        const card = pop.closest('.rn-pick') || pop.closest('.card');
        const popBg = parseRgb(getComputedStyle(pop).backgroundColor);
        const popBorder = parseRgb(getComputedStyle(pop).borderTopColor);
        const capInk = parseRgb(getComputedStyle(cap).color);
        const noteInk = parseRgb(getComputedStyle(note).color);
        const surrBg = parseRgb(getComputedStyle(card).backgroundColor);
        const r = pop.getBoundingClientRect();
        return {
          capCr: cr(capInk, popBg),
          noteCr: cr(noteInk, popBg),
          borderVsBgCr: cr(popBorder, popBg),
          borderVsSurrCr: cr(popBorder, surrBg),
          inView: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight,
          noOverflow: document.documentElement.scrollWidth <= document.documentElement.clientWidth
        };
      }, popId);
      check('dark ' + pal + ' @ ' + vw + 'px popover contrast & overflow',
        metrics.capCr >= 4.5 && metrics.noteCr >= 4.5 && metrics.borderVsBgCr >= 3 && metrics.borderVsSurrCr >= 3 && metrics.inView && metrics.noOverflow,
        JSON.stringify(metrics));
    }
  }
  await page.evaluate(() => { localStorage.removeItem('kr2026-mode'); localStorage.removeItem('kr2026-pal'); });

  // 7) Desktop 1280x800 popover placement: directly above when no room below, directly below when scrolled into view.
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(ORIGIN + '/?now=2026-12-14T13:00#overview');
  await page.waitForSelector('#right-now .rn-picks .me-name');
  for (const scrolled of [false, true]) {
    await page.evaluate((s) => {
      if (s) document.getElementById('right-now').scrollIntoView({ block: 'start' });
      else window.scrollTo(0, 0);
    }, scrolled);
    const btn = page.locator('#right-now .rn-picks .me-name').first();
    const popId = await btn.getAttribute('aria-controls');
    await btn.click();
    await page.waitForFunction((id) => {
      const img = document.querySelector('#' + id + ' img');
      return img && img.complete && img.naturalWidth > 0;
    }, popId, { timeout: 5000 });
    const adj = await page.evaluate((id) => {
      const pop = document.getElementById(id);
      const btn = pop.closest('.me-namewrap').querySelector('.me-name');
      const wr = btn.getBoundingClientRect();
      const pr = pop.getBoundingClientRect();
      const vGap = pr.top >= wr.bottom ? pr.top - wr.bottom : (wr.top >= pr.bottom ? wr.top - pr.bottom : -1);
      const hOverlap = Math.min(pr.right, wr.right) - Math.max(pr.left, wr.left);
      return { vGap, hOverlap, up: pop.closest('.me-namewrap').classList.contains('me-up'), inView: pr.top >= 0 && pr.bottom <= innerHeight };
    }, popId);
    check('desktop 1280x800 popover adjacent to trigger (' + (scrolled ? 'below' : 'above') + ')',
      adj.vGap >= 0 && adj.vGap <= 16 && adj.hOverlap > 0 && adj.inView && adj.up === !scrolled, JSON.stringify(adj));
    await page.keyboard.press('Escape');
  }

  await page.setViewportSize({ width: 390, height: 844 });

  await page.goto(ORIGIN + '/?now=2026-12-30T10:00#overview');
  await page.locator('[data-action="toggle-mode"]').click();
  await page.goto(ORIGIN + '/?now=2026-12-17T13:00#d5');
  await page.waitForSelector('.dayhead');
  if (SHOTS) await page.screenshot({ path: SHOTS + '/dark.png' });
  check('dark mode remembered on day page', (await page.locator('#app.m-dark').count()) === 1);
  check('no page errors', errors.length === 0, errors.join(' | '));

  // Manifest + service worker list every 800px photo.
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.webmanifest'), 'utf8'));
  check('manifest has icons', manifest.icons.length === 2 && manifest.icons.every((x) => fs.existsSync(path.join(ROOT, x.src))));
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const photos = fs.readdirSync(path.join(ROOT, 'img/photos')).filter((f) => f.endsWith('-800.webp'));
  check('sw precaches all 800px photos', photos.every((f) => sw.includes('img/photos/' + f)));
  const pre = JSON.parse('[' + /PRECACHE = \[([\s\S]*?)\];/.exec(sw)[1] + ']');
  check('every precached file exists', pre.every((f) => f === './' || fs.existsSync(path.join(ROOT, f))));
  check('sw is v39, precaches app.js/styles.css, and does not precache must-eat photos',
    sw.includes("VERSION = 'kr2026-v39-2026-12-20'") && pre.includes('app.js') && pre.includes('styles.css') && !pre.some((f) => f.includes('must-eat')));

  // 8) Phase 2: Collapsible lazy Leaflet maps + offline SVG fallback across Day timelines, Right-now, and Must-eat.
  const mapCtx = await browser.newContext({ ...devices['iPhone 13'], serviceWorkers: 'block' });
  await mapCtx.addInitScript(() => {
    window.__simOnline = true;
    Object.defineProperty(Navigator.prototype, 'onLine', { get: () => window.__simOnline, configurable: true });
  });
  await serve(mapCtx);
  const mp = await mapCtx.newPage();
  const mapErrors = [];
  const mapConsoleErrors = [];
  const leafletReqs = [];
  const tileReqs = [];
  const cartoReqs = [];
  mp.on('pageerror', (e) => mapErrors.push(e.message));
  mp.on('console', (msg) => { if (msg.type() === 'error') mapConsoleErrors.push(msg.text()); });
  mp.on('request', (r) => {
    const u = r.url();
    if (u.includes('vendor/leaflet/leaflet.js')) leafletReqs.push(u);
    if (u.includes('tile.openstreetmap.org')) tileReqs.push(u);
    if (u.includes('cartocdn.com')) cartoReqs.push(u);
  });

  // 8a) Day 1 Normal: meal stop toggle exists, starts collapsed, leaflet.js NOT requested yet, tap target >=44px.
  tileMode = 'ok';
  await mp.goto(ORIGIN + '/?now=2026-12-30T10:00#d1');
  await mp.waitForSelector('.dayhead');
  const d1Btn = mp.locator('.tli .fmap-toggle').first();
  const d1Box = await d1Btn.boundingBox();
  check('d1 meal stop has collapsed map toggle (>=44px tap target)',
    (await mp.locator('.tli .fmap-toggle').count()) === 1 &&
    (await d1Btn.getAttribute('aria-expanded')) === 'false' &&
    (await mp.locator('.leaflet-container').count()) === 0 &&
    leafletReqs.length === 0 &&
    Boolean(d1Box && d1Box.height >= 44),
    JSON.stringify(d1Box));

  // Click expands -> loads Leaflet once, renders pins + reference pin + readout + dashed line, fits 390px.
  await d1Btn.click();
  await mp.waitForSelector('.leaflet-container');
  await mp.waitForSelector('.leaflet-tile-loaded');
  await mp.waitForTimeout(150);
  const d1Expanded = await mp.evaluate(() => {
    const btn = document.querySelector('.tli .fmap-toggle');
    const ro = document.querySelector('.tli .fmap-readout');
    const roText = ro ? ro.textContent : '';
    const pins = document.querySelectorAll('.fmap-pin-primary, .fmap-pin-backup, .fmap-pin-area').length;
    const refs = document.querySelectorAll('.fmap-pin-ref').length;
    const areaPin = document.querySelector('.fmap-pin-area');
    const tipTexts = [...document.querySelectorAll('.fmap-tip')].map((t) => t.textContent);
    const tileImgs = [...document.querySelectorAll('.tli .leaflet-tile')];
    const tilePaneFilter = getComputedStyle(document.querySelector('.tli .fmap-box .leaflet-tile-pane')).filter;
    return {
      expanded: btn.getAttribute('aria-expanded') === 'true',
      label: btn.textContent.trim(),
      pins,
      refs,
      hasApprox: areaPin && areaPin.textContent.trim() === '≈',
      hasAreaCentreTip: tipTexts.some((t) => t.includes('(area centre)')),
      skipsAreaBackups: !tipTexts.some((t) => /Convenience store|Sejong Village Food Street/.test(t)),
      roMatch: /(~|<)\s?[\d.]+ ?(km|m)? .*(N|NE|E|SE|S|SW|W|NW) of Seochon stay area/.test(roText),
      roText,
      osmTiles: tileImgs.length > 0 && tileImgs.every((img) => img.src.startsWith('https://tile.openstreetmap.org/')),
      lightNoFilter: tilePaneFilter === 'none',
      noOverflow: document.documentElement.scrollWidth <= document.documentElement.clientWidth
    };
  });
  check('d1 expanded food map renders Leaflet, primary/area/backup pins, ref pin & readout',
    d1Expanded.expanded && d1Expanded.label === '🗺️ Hide map' && d1Expanded.pins >= 3 && d1Expanded.refs === 1 &&
    d1Expanded.hasApprox && d1Expanded.hasAreaCentreTip && d1Expanded.skipsAreaBackups && d1Expanded.roMatch &&
    d1Expanded.noOverflow && leafletReqs.length === 1,
    JSON.stringify(d1Expanded));
  check('expanded tile map uses tile.openstreetmap.org and never requests cartocdn.com',
    d1Expanded.osmTiles && d1Expanded.lightNoFilter && tileReqs.length > 0 && cartoReqs.length === 0,
    JSON.stringify({ osmTiles: d1Expanded.osmTiles, lightNoFilter: d1Expanded.lightNoFilter, tileReqs: tileReqs.length, cartoReqs: cartoReqs.length }));

  // Click again collapses and destroys Leaflet instance.
  await d1Btn.click();
  check('d1 second click collapses and destroys Leaflet map',
    (await d1Btn.getAttribute('aria-expanded')) === 'false' &&
    (await d1Btn.textContent()).trim() === '🗺️ Show map' &&
    (await mp.locator('.leaflet-container').count()) === 0);

  // 8a2) Day 2 first stop (Breakfast in Seochon): Wonchang Sikdang + collapsed map toggle expands cleanly.
  await mp.goto(ORIGIN + '/?now=2026-12-30T10:00#d2');
  await mp.waitForSelector('.dayhead');
  const d2First = mp.locator('.tli').first();
  const d2BfBtn = d2First.locator('.fmap-toggle');
  check('d2 first stop is Breakfast in Seochon (Wonchang Sikdang) with collapsed map toggle',
    /Breakfast in Seochon/.test(await d2First.locator('h4').textContent()) &&
    /Wonchang Sikdang/.test(await d2First.locator('.restaurant').textContent()) &&
    (await d2BfBtn.count()) === 1 &&
    (await d2BfBtn.getAttribute('aria-expanded')) === 'false' &&
    (await mp.locator('.leaflet-container').count()) === 0);
  await d2BfBtn.click();
  await mp.waitForSelector('.tli .leaflet-container');
  await mp.waitForTimeout(150);
  const d2BfExpanded = await mp.evaluate(() => {
    const first = document.querySelector('.tli');
    const btn = first.querySelector('.fmap-toggle');
    const ro = first.querySelector('.fmap-readout');
    const roText = ro ? ro.textContent : '';
    return {
      expanded: btn.getAttribute('aria-expanded') === 'true',
      hasMap: !!first.querySelector('.leaflet-container'),
      hasWonchang: /Wonchang Sikdang/.test(roText),
      hasSeochonRef: /Seochon stay area/.test(roText),
      noStayCoords: !/37\.5758|126\.9735/.test(first.querySelector('.fmap-wrap').innerHTML),
      noOverflow: document.documentElement.scrollWidth <= document.documentElement.clientWidth
    };
  });
  check('d2 breakfast map expands to show Leaflet map and Seochon readout without errors',
    d2BfExpanded.expanded && d2BfExpanded.hasMap && d2BfExpanded.hasWonchang &&
    d2BfExpanded.hasSeochonRef && d2BfExpanded.noStayCoords && d2BfExpanded.noOverflow,
    JSON.stringify(d2BfExpanded));

  // 8b) Day 1 Wet meal stop + Day 4 area-only meal stop + Day 8 Plan B meal stop.
  await mp.goto(ORIGIN + '/?now=2026-12-30T10:00#d1/wet');
  await mp.waitForSelector('.wetcard');
  check('d1/wet has collapsed food map toggle',
    (await mp.locator('#day-panel-wet .fmap-toggle').count()) === 1 &&
    (await mp.locator('#day-panel-wet .fmap-toggle').first().getAttribute('aria-expanded')) === 'false');

  await mp.goto(ORIGIN + '/?now=2026-12-30T10:00#d3');
  await mp.waitForSelector('.dayhead');
  const d3AreaBtn = mp.locator('.tli', { hasText: 'Breakfast in Seochon' }).locator('.fmap-toggle');
  await d3AreaBtn.click();
  await mp.waitForSelector('.leaflet-container');
  const d3AreaOnly = await mp.evaluate(() => {
    const ro = document.querySelector('.tli .fmap-readout');
    return {
      areaPins: document.querySelectorAll('.fmap-pin-area').length,
      exactPins: document.querySelectorAll('.fmap-pin-primary, .fmap-pin-backup').length,
      roText: ro ? ro.textContent : ''
    };
  });
  check('d3 area-only stop draws one area-centre marker and stay-area centre readout',
    d3AreaOnly.areaPins === 1 && d3AreaOnly.exactPins === 0 &&
    /at the stay-area centre \(area centre\)/.test(d3AreaOnly.roText),
    JSON.stringify(d3AreaOnly));

  await mp.goto(ORIGIN + '/?now=2026-12-30T10:00#d4');
  await mp.waitForSelector('.dayhead');
  const d4DinnerBtn = mp.locator('.tli', { hasText: 'Grazie' }).locator('.fmap-toggle');
  await d4DinnerBtn.click();
  await mp.waitForSelector('.leaflet-container');
  const d4GrazieMap = await mp.evaluate(() => {
    const ro = document.querySelector('.tli .fmap-readout');
    return {
      primaryPins: document.querySelectorAll('.fmap-pin-primary').length,
      backupPins: document.querySelectorAll('.fmap-pin-backup').length,
      roText: ro ? ro.textContent : ''
    };
  });
  check('d4 Grazie dinner map shows exact primary and backup pins with Yeongdo readout',
    d4GrazieMap.primaryPins === 1 && d4GrazieMap.backupPins === 1 &&
    /Yeongdo stay area/.test(d4GrazieMap.roText),
    JSON.stringify(d4GrazieMap));

  for (const modePath of ['#d7', '#d7/wet']) {
    await mp.goto(ORIGIN + '/?now=2026-12-30T10:00' + modePath);
    await mp.waitForSelector('.dayhead');
    await mp.locator('.tli', { hasText: 'Cochonnet' }).locator('.fmap-toggle').click();
    await mp.waitForSelector('.leaflet-container');
    const cochRo = await mp.locator('.tli', { hasText: 'Cochonnet' }).locator('.fmap-readout').textContent();
    check(modePath + ' Cochonnet mini-map uses Yeongdo stay area, not Myeongdong',
      /Yeongdo stay area/.test(cochRo) && !/Myeongdong/.test(cochRo), cochRo);
  }

  await mp.goto(ORIGIN + '/?now=2026-12-30T10:00#d8');
  await mp.waitForSelector('.planbtl');
  const d8PbBtn = mp.locator('.planbtl .fmap-toggle').first();
  check('d8 Plan B meal stop starts collapsed', (await d8PbBtn.getAttribute('aria-expanded')) === 'false');
  await d8PbBtn.click();
  await mp.waitForSelector('.planbtl .leaflet-container');
  const d8Ro = await mp.locator('.planbtl .fmap-readout').textContent();
  check('d8 Plan B expanded shows Myeongdong stay area readout',
    /(~|<)\s?[\d.]+ ?(km|m)? .*(N|NE|E|SE|S|SW|W|NW) of Myeongdong stay area/.test(d8Ro), d8Ro);

  // 8c) Right-now "What to eat nearby": 3 toggles, re-render safety, GPS reference.
  await mp.goto(ORIGIN + '/?now=2026-12-14T13:00#overview/food');
  await mp.waitForSelector('#right-now .rn-picks .fmap-toggle');
  check('Right now What to eat nearby has 3 collapsed toggles',
    (await mp.locator('#right-now .rn-picks .fmap-toggle').count()) === 3 &&
    (await mp.locator('#right-now .rn-picks .fmap-toggle[aria-expanded="true"]').count()) === 0);
  await mp.locator('#right-now .rn-picks .fmap-toggle').first().click();
  await mp.waitForSelector('#right-now .leaflet-container');
  // Re-render via category change must safely tear down open map.
  await mp.locator('#right-now .rn-cat-pill[data-cat="snack"]').click();
  check('Right now re-render tears down map cleanly',
    (await mp.locator('#right-now .leaflet-container').count()) === 0 &&
    (await mp.locator('#right-now .rn-picks .fmap-toggle').count()) >= 1);
  // Mock GPS -> reference pin becomes "You are here".
  await mp.evaluate(() => {
    navigator.geolocation.getCurrentPosition = (ok) => ok({ coords: { latitude: 35.159, longitude: 129.160 } });
  });
  await mp.locator('#right-now [data-action="rn-gps"]').click();
  await mp.locator('#right-now .rn-cat-pill[data-cat="all"]').click();
  await mp.locator('#right-now .rn-picks .fmap-toggle').first().click();
  await mp.waitForSelector('#right-now .leaflet-container');
  const gpsRo = await mp.locator('#right-now .fmap-readout').textContent();
  check('Right now with GPS shows "You are here" reference', /You are here/.test(gpsRo), gpsRo);

  // 8d) Must-eat by area: all 117 entries have collapsed toggles; Busan entry uses Yeongdo stay area.
  await mp.evaluate(() => document.querySelectorAll('details.me-area').forEach((d) => { d.open = true; }));
  const meToggles = await mp.locator('#must-eat .fmap-toggle').count();
  check('Must-eat by area has toggles on all 117 entries (collapsed)',
    meToggles === 117 && (await mp.locator('#must-eat .fmap-toggle[aria-expanded="true"]').count()) === 0, meToggles);
  await mp.locator('#me-area-haeundae .fmap-toggle').first().click();
  await mp.waitForSelector('#me-area-haeundae .leaflet-container');
  const haeRo = await mp.locator('#me-area-haeundae .fmap-readout').textContent();
  check('Must-eat Busan entry uses Yeongdo stay area', /Yeongdo stay area/.test(haeRo), haeRo);

  // 8e) Privacy check: no seochon_stay exact coordinates (37.5758 / 126.9735) or internal_notes anywhere in food map DOM or page text.
  const privOk = await mp.evaluate(() => {
    const fmaps = [...document.querySelectorAll('.fmap-wrap')].map((x) => x.innerHTML).join(' ');
    const txt = document.getElementById('app').textContent;
    return !/37\.5758|126\.9735/.test(fmaps) && !/internal_notes|seochon_stay/.test(fmaps) && !/internal_notes/.test(txt);
  });
  check('privacy: food maps never expose seochon_stay coordinates or internal_notes', privOk);

  // 8f) Dark mode works cleanly across Pastel / Winter / Hanok.
  for (const pal of ['pastel', 'winter', 'hanok']) {
    await mp.evaluate((p) => {
      localStorage.setItem('kr2026-mode', 'dark');
      localStorage.setItem('kr2026-pal', p);
    }, pal);
    await mp.goto(ORIGIN + '/?now=2026-12-30T10:00#d1');
    await mp.reload();
    await mp.waitForSelector('.tli .fmap-toggle');
    await mp.locator('.tli .fmap-toggle').first().click();
    await mp.waitForSelector('.tli .leaflet-container');
    const darkOk = await mp.evaluate((p) => {
      const tilePane = document.querySelector('.tli .fmap-box .leaflet-tile-pane');
      const markerPane = document.querySelector('.tli .fmap-box .leaflet-marker-pane');
      const pin = document.querySelector('.tli .fmap-pin');
      const tileFilter = tilePane ? getComputedStyle(tilePane).filter : 'none';
      const markerFilter = markerPane ? getComputedStyle(markerPane).filter : 'none';
      const pinFilter = pin ? getComputedStyle(pin).filter : 'none';
      return document.getElementById('app').classList.contains('p-' + p) &&
        document.getElementById('app').classList.contains('m-dark') &&
        document.documentElement.scrollWidth <= document.documentElement.clientWidth &&
        document.querySelectorAll('.tli .leaflet-container').length === 1 &&
        tileFilter !== 'none' && /invert/.test(tileFilter) &&
        markerFilter === 'none' && pinFilter === 'none';
    }, pal);
    check('food map works in dark mode with filtered tiles and unfiltered markers (' + pal + ')', darkOk);
  }
  await mp.evaluate(() => { localStorage.removeItem('kr2026-mode'); localStorage.removeItem('kr2026-pal'); });

  // 8g) Tile abort triggers clean inline-SVG fallback with zero pageerrors.
  tileMode = 'abort';
  await mp.reload();
  await mp.waitForSelector('.tli .fmap-toggle');
  await mp.locator('.tli .fmap-toggle').first().click();
  await mp.waitForSelector('.tli .fmap-svg', { timeout: 6000 });
  const svgFallbackOk = await mp.evaluate(() => {
    const svg = document.querySelector('.tli .fmap-svg');
    const ro = document.querySelector('.tli .fmap-readout');
    return !!svg && !!svg.querySelector('.fmap-svg-ref') && !!svg.querySelector('.fmap-svg-line') &&
      !!svg.querySelector('.fmap-svg-compass') && !!svg.querySelector('.fmap-svg-scale') &&
      !!ro && /Seochon stay area/.test(ro.textContent);
  });
  check('tile abort switches to inline-SVG fallback cleanly', svgFallbackOk);
  check('no pageerrors during food map tests', mapErrors.length === 0, mapErrors.join(' | '));

  // Verify zero console errors and pageerrors when offline (SVG mode renders directly without tile requests).
  const offlineErrBefore = mapConsoleErrors.length;
  await mapCtx.setOffline(true);
  await mp.evaluate(() => {
    window.__simOnline = false;
    document.querySelector('.tli .fmap-toggle').click();
    document.querySelector('.tli .fmap-toggle').click();
  });
  await mp.waitForSelector('.tli .fmap-svg');
  check('offline SVG toggle emits zero console errors and pageerrors',
    mapErrors.length === 0 && mapConsoleErrors.length === offlineErrBefore,
    mapErrors.join(' | ') + ' console:' + mapConsoleErrors.slice(offlineErrBefore).join(' | '));
  await mapCtx.close();

  // 9) v21: At-a-glance day timeline (Days 1-10, now-highlight, mobile tap-to-scroll, wet mode).
  const tripData = JSON.parse(fs.readFileSync(path.join(ROOT, 'data.json'), 'utf8'));
  const gCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  await serve(gCtx);
  const gp = await gCtx.newPage();
  const gErrors = [];
  gp.on('pageerror', (e) => gErrors.push(e.message));

  for (const day of tripData.days) {
    await gp.goto(ORIGIN + '/?now=2026-12-30T10:00#' + day.id);
    await gp.waitForSelector('.glance-card');
    const expectedPlaces = day.stops.filter((s) => s.type !== 'transport').map((s) => s.place);
    const res = await gp.evaluate(() => {
      const card = document.querySelector('.glance-card');
      const tl = document.querySelector('.tlcard');
      const places = [...document.querySelectorAll('.glance-place')].map((el) => el.textContent.trim());
      const links = [...document.querySelectorAll('.glance-link')];
      const minHeight = links.reduce((m, el) => Math.min(m, el.getBoundingClientRect().height), Infinity);
      const beforeTl = !!(card && tl && (card.compareDocumentPosition(tl) & Node.DOCUMENT_POSITION_FOLLOWING));
      return {
        exists: !!card,
        beforeTl,
        places,
        nowCount: document.querySelectorAll('.glance-item.is-now').length,
        minHeight,
        noOverflow: document.documentElement.scrollWidth <= document.documentElement.clientWidth
      };
    });
    const samePlaces = res.places.length === expectedPlaces.length && res.places.every((p, idx) => p === expectedPlaces[idx]);
    check(day.id + ' at-a-glance lists all non-transit stops at top of day view',
      res.exists && res.beforeTl && samePlaces && res.nowCount === 0 && res.minHeight >= 40 && res.noOverflow,
      JSON.stringify({ expectedCount: expectedPlaces.length, gotCount: res.places.length, minHeight: res.minHeight, beforeTl: res.beforeTl, noOverflow: res.noOverflow }));
  }

  // Now-highlight on 15 Dec 16:00 (#d3) matches .tli.is-next, and other days have none.
  await gp.goto(ORIGIN + '/?now=2026-12-15T16:00#d3');
  await gp.waitForSelector('.glance-card');
  const nowInfo = await gp.evaluate(() => {
    const nowItems = [...document.querySelectorAll('.glance-item.is-now')];
    const nextStopTitle = document.querySelector('.tli.is-next h4');
    return {
      nowCount: nowItems.length,
      nowPlace: nowItems[0] ? nowItems[0].querySelector('.glance-place').textContent.trim() : '',
      nowBadge: nowItems[0] && nowItems[0].querySelector('.glance-now') ? nowItems[0].querySelector('.glance-now').textContent.trim() : '',
      nextStopPlace: nextStopTitle ? nextStopTitle.textContent.trim() : ''
    };
  });
  check('d3 at 16:00 on 15 Dec highlights exactly one at-a-glance entry matching .tli.is-next',
    nowInfo.nowCount === 1 && nowInfo.nowPlace.length > 0 && nowInfo.nowPlace === nowInfo.nextStopPlace && /^(Now|Next)$/.test(nowInfo.nowBadge),
    JSON.stringify(nowInfo));

  // Tapping a later entry ("Dinner: Yukjeup Gwanriso The Room Euljiro") scrolls target card into viewport and keeps #d3 route.
  const dinnerLink = gp.locator('.glance-link', { hasText: 'Yukjeup Gwanriso' });
  const targetId = await dinnerLink.getAttribute('data-target');
  await dinnerLink.click();
  await gp.waitForFunction((id) => {
    const el = document.getElementById(id);
    if (!el) return false;
    const r = el.getBoundingClientRect();
    return r.top >= 0 && r.top < window.innerHeight && Math.abs(window.scrollY - (window.__prevY ?? -1)) < 1;
  }, targetId, { timeout: 5000 }).catch(() => {});
  // Wait briefly for smooth scroll to settle cleanly, sampling scrollY stability.
  await gp.evaluate(() => new Promise((resolve) => {
    let last = window.scrollY, stable = 0;
    function tick() {
      if (Math.abs(window.scrollY - last) < 0.5) stable++; else stable = 0;
      last = window.scrollY;
      if (stable >= 4) return resolve();
      requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  }));
  const tapRes = await gp.evaluate((id) => {
    const el = document.getElementById(id);
    const r = el ? el.getBoundingClientRect() : null;
    const stickyBottom = [...document.querySelectorAll('header, nav, .hd, .tabs')].reduce((m, h) => {
      const cs = getComputedStyle(h);
      if (cs.position !== 'sticky' && cs.position !== 'fixed') return m;
      const hr = h.getBoundingClientRect();
      return hr.top <= 4 ? Math.max(m, hr.bottom) : m;
    }, 0);
    return {
      hash: location.hash,
      found: !!el,
      top: r ? r.top : -1,
      vh: window.innerHeight,
      stickyBottom
    };
  }, targetId);
  check('tapping Dinner: Yukjeup Gwanriso on 390x844 scrolls target card into view and stays on #d3',
    tapRes.hash === '#d3' && tapRes.found && tapRes.top >= tapRes.stickyBottom && tapRes.top < tapRes.vh,
    JSON.stringify(tapRes));

  // Verify sticky/fixed header offset calculation when a fixed header exists.
  await gp.evaluate(() => {
    window.scrollTo(0, 0);
    const hd = document.querySelector('.hd');
    hd.style.position = 'fixed';
    hd.style.top = '0px';
    hd.style.left = '0px';
    hd.style.right = '0px';
    hd.style.zIndex = '50';
  });
  await gp.locator('.glance-link', { hasText: 'Changdeokgung Palace' }).click();
  await gp.evaluate(() => new Promise((resolve) => {
    let last = window.scrollY, stable = 0;
    function tick() {
      if (Math.abs(window.scrollY - last) < 0.5) stable++; else stable = 0;
      last = window.scrollY;
      if (stable >= 4) return resolve();
      requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  }));
  const stickyRes = await gp.evaluate(() => {
    const hd = document.querySelector('.hd');
    const hb = hd.getBoundingClientRect().bottom;
    const el = document.getElementById('stop-d3-normal-2');
    const r = el.getBoundingClientRect();
    return { hb, top: r.top, vh: window.innerHeight, hash: location.hash };
  });
  check('sticky header offset keeps tapped stop card below sticky header',
    stickyRes.hash === '#d3' && stickyRes.hb > 20 && stickyRes.top >= stickyRes.hb && stickyRes.top < stickyRes.vh,
    JSON.stringify(stickyRes));

  // Non-today day has no now-highlight; wet plan targets visible wet cards.
  await gp.goto(ORIGIN + '/?now=2026-12-15T16:00#d4');
  await gp.waitForSelector('.glance-card');
  check('non-today day (#d4 on 15 Dec) has no at-a-glance highlight',
    (await gp.locator('.glance-item.is-now').count()) === 0);

  await gp.goto(ORIGIN + '/?now=2026-12-15T16:00#d3/wet');
  await gp.waitForSelector('#day-panel-wet .glance-card');
  const wetTargetId = await gp.locator('#day-panel-wet .glance-link').last().getAttribute('data-target');
  check('wet weather mode targets visible wet stop cards',
    /^stop-d3-wet-\d+$/.test(wetTargetId || '') && (await gp.locator('#' + wetTargetId).isVisible()),
    wetTargetId);
  check('no pageerrors during at-a-glance timeline tests', gErrors.length === 0, gErrors.join(' | '));
  await gCtx.close();

  await browser.close();
  console.log(failures ? failures + ' failed' : 'all passed');
  process.exit(failures ? 1 : 0);
})();
