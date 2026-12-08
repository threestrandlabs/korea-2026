// Render checks for the trip page. Run: node tests/render.test.js
// Serves files from disk through request interception (no local server).
const { chromium, devices } = require('playwright');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const ORIGIN = 'https://trip.test';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.png': 'image/png', '.webp': 'image/webp', '.webmanifest': 'application/manifest+json' };
const SHOTS = process.env.SHOTS;

let failures = 0;
function check(name, ok, extra) {
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok || !extra ? '' : '  -> ' + extra));
  if (!ok) failures++;
}

async function serve(ctx) {
  await ctx.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== ORIGIN) return route.abort();
    let p = decodeURIComponent(url.pathname);
    if (p.endsWith('/')) p += 'index.html';
    const file = path.join(ROOT, p);
    if (!file.startsWith(ROOT) || !fs.existsSync(file)) return route.fulfill({ status: 404, body: 'nf' });
    route.fulfill({ status: 200, body: fs.readFileSync(file), contentType: TYPES[path.extname(file)] || 'application/octet-stream' });
  });
}

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ ...devices['iPhone 13'], serviceWorkers: 'block' });
  await serve(ctx);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));

  // Outside trip dates: overview, no jump.
  await page.goto(ORIGIN + '/?now=2026-12-30T10:00');
  await page.waitForSelector('.firsttimer');
  check('overview opens outside trip dates', !(await page.evaluate(() => location.hash)));
  check('first-timer checklist has 8 items', (await page.locator('.ft').count()) === 8);
  check('good-to-know is folded', (await page.locator('details.notice[open]').count()) === 0);
  if (SHOTS) await page.screenshot({ path: SHOTS + '/overview.png' });

  // Packing checklist: folded, ticks survive a reload.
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
  check('next stop at 13:00 on d5 is Gamcheon', /Gamcheon/.test(next), next);
  check('today tab marked', (await page.locator('.tab-today').count()) === 1);
  if (SHOTS) await page.screenshot({ path: SHOTS + '/today.png' });

  // Day 4: breakfast, booked KTX, nav buttons, backups.
  await page.goto(ORIGIN + '/?now=2026-12-30T10:00#d4');
  await page.waitForSelector('.dayhead');
  const stops = await page.locator('.tli h4').allTextContents();
  check('d4 starts with breakfast', /breakfast/i.test(stops[0]), stops[0]);
  check('d4 shows booked KTX 13:18', (await page.locator('.ttime', { hasText: '13:18–15:59' }).count()) === 1);
  check('d4 has Naver buttons on stops', (await page.locator('.navrow-stop .nb-naver').count()) >= 6);
  check('d4 breakfast has 3 backups', (await page.locator('.tli').first().locator('.bk:not(.bk-more)').count()) === 3);
  const kakao = await page.locator('.nb-kakao').nth(5).getAttribute('href');
  check('kakao link has coords', /map\.kakao\.com\/link\/to\/.+,35\.\d+,129\.\d+$/.test(kakao), kakao);

  // Taxi card.
  await page.locator('.nb-taxi').nth(5).click();
  check('taxi card shows Korean', (await page.locator('.taxi-ko').textContent()) === '흰여울문화마을');
  if (SHOTS) await page.screenshot({ path: SHOTS + '/taxi.png' });
  await page.locator('[data-action="close-taxi"]').click();
  check('taxi card closes', await page.locator('.taxicard').isHidden());

  // Optional stop and the Day 9 fix.
  await page.goto(ORIGIN + '/?now=2026-12-30T10:00#d2');
  await page.waitForSelector('.dayhead');
  check('d2 Naksan is optional', (await page.locator('.tli.optional h4', { hasText: 'Naksan' }).count()) === 1);
  if (SHOTS) {
    await page.locator('.tli', { hasText: 'Lunch' }).first().locator('summary').first().click();
    await page.locator('.tli', { hasText: 'Lunch' }).first().scrollIntoViewIfNeeded();
    await page.screenshot({ path: SHOTS + '/d2-lunch.png' });
  }
  const d2 = await page.locator('.tli h4').allTextContents();
  check('d2 starts with hanbok, then palace', /Hanbok/.test(d2[0]) && /Gyeongbokgung/.test(d2[1]), d2.slice(0, 2).join(' | '));
  const salon = page.locator('.tli', { hasText: 'Bellarsi' });
  check('d2 salon booked at 14:00', (await salon.count()) === 1 && /14:00/.test(await salon.textContent()) && /Booked/.test(await salon.textContent()));
  check('d2 has no Bukchon', (await page.locator('.tli h4', { hasText: 'Bukchon' }).count()) === 0);
  await page.goto(ORIGIN + '/?now=2026-12-30T10:00#d3');
  await page.waitForSelector('.dayhead');
  check('d3 has Bukchon and Ikseon', (await page.locator('.tli h4', { hasText: /Bukchon|Ikseon/ }).count()) === 2);
  await page.goto(ORIGIN + '/?now=2026-12-30T10:00#d7');
  await page.waitForSelector('.dayhead');
  check('d7 Namsan is optional', (await page.locator('.tli.optional h4', { hasText: 'Namsan' }).count()) === 1);
  await page.goto(ORIGIN + '/?now=2026-12-30T10:00#d8');
  await page.waitForSelector('.dayhead');
  check('d8 has the Chiikawa spa', (await page.locator('.tlcard:not(.planbtl) .tli h4', { hasText: 'Chiikawa Winter Spa' }).count()) === 1);
  check('d8 keeps Korean BBQ', (await page.locator('.tlcard:not(.planbtl) .tli h4', { hasText: 'Korean BBQ' }).count()) === 1);
  check('d8 Plan B has Seongsu', (await page.locator('.planbtl .tli h4', { hasText: 'Seongsu' }).count()) === 1);
  if (SHOTS) await page.screenshot({ path: SHOTS + '/d8.png' });
  await page.goto(ORIGIN + '/?now=2026-12-30T10:00#d9');
  await page.waitForSelector('.dayhead');
  check('d9 has no Wangbijib stop', (await page.locator('.tli h4', { hasText: 'Wangbijib' }).count()) === 0);
  check('d9 has the Chiikawa Clinic', (await page.locator('.tli h4', { hasText: 'Chiikawa Clinic' }).count()) === 1);

  // Every day renders, no broken hrefs, no JS errors; dark mode works.
  for (let i = 1; i <= 10; i++) {
    await page.goto(ORIGIN + '/?now=2026-12-30T10:00#d' + i);
    await page.waitForSelector('.dayhead');
    const bad = await page.locator('a[href*="undefined"], a[href*="null"], [data-ko=""]').count();
    check('d' + i + ' no broken links', bad === 0, bad);
  }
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

  await browser.close();
  console.log(failures ? failures + ' failed' : 'all passed');
  process.exit(failures ? 1 : 0);
})();
