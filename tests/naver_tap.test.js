// Mobile tap checks for Naver links on Android Chrome emulation.
// Run: node tests/naver_tap.test.js
const { chromium, devices } = require('playwright');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const ORIGIN = 'https://trip.test';
const TYPES = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.webmanifest': 'application/manifest+json'
};

let failures = 0;
function check(name, ok, extra) {
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok || !extra ? '' : '  -> ' + extra));
  if (!ok) failures++;
}

async function serve(ctx) {
  await ctx.route('**/*', (route) => {
    const rawUrl = route.request().url();
    if (rawUrl.startsWith('nmap://')) {
      return route.abort('failed');
    }
    const url = new URL(rawUrl);
    if (url.hostname === 'map.naver.com') {
      return route.fulfill({
        status: 200,
        contentType: 'text/html',
        body: '<!doctype html><meta charset="utf-8"><title>Naver Map Stub</title><p>Naver</p>'
      });
    }
    if (url.origin !== ORIGIN) return route.abort();
    let p = decodeURIComponent(url.pathname);
    if (p.endsWith('/')) p += 'index.html';
    const file = path.join(ROOT, p);
    if (!file.startsWith(ROOT) || !fs.existsSync(file)) return route.fulfill({ status: 404, body: 'nf' });
    route.fulfill({
      status: 200,
      body: fs.readFileSync(file),
      contentType: TYPES[path.extname(file)] || 'application/octet-stream'
    });
  });
}

async function tapAndVerifyNaverLink(ctx, page, link, label) {
  const startUrl = page.url();
  const href = await link.getAttribute('href');
  const target = await link.getAttribute('target');
  const dataApp = await link.getAttribute('data-app');
  const dataAction = await link.getAttribute('data-action');

  check(label + ' is plain _blank Naver link',
    !!href && href.startsWith('https://map.naver.com/') && target === '_blank' && !dataApp && dataAction !== 'open-naver',
    `href=${href} target=${target} data-app=${dataApp} data-action=${dataAction}`);

  await link.scrollIntoViewIfNeeded();
  const box = await link.boundingBox();
  check(label + ' has visible bounding box', !!box && box.width > 0 && box.height > 0, JSON.stringify(box));
  if (!box) return;

  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const hitOk = await link.evaluate((el, pt) => {
    const hit = document.elementFromPoint(pt.x, pt.y);
    return !!hit && (el === hit || el.contains(hit));
  }, { x: cx, y: cy });
  check(label + ' elementFromPoint hits link', hitOk);

  const [popup] = await Promise.all([
    ctx.waitForEvent('page', { timeout: 5000 }),
    link.tap()
  ]);
  await popup.waitForLoadState('domcontentloaded');
  const popupUrl = popup.url();
  await popup.close();

  check(label + ' opens popup with matching Naver URL', popupUrl === href, `expected=${href} got=${popupUrl}`);
  check(label + ' keeps original page URL', page.url() === startUrl, `start=${startUrl} now=${page.url()}`);
}

(async () => {
  const browser = await chromium.launch({ channel: 'chrome' });
  const device = devices['Galaxy S9+'];
  const ctx = await browser.newContext({
    ...device,
    hasTouch: true,
    isMobile: true,
    serviceWorkers: 'block'
  });
  await serve(ctx);
  const page = await ctx.newPage();
  const errors = [];
  const nmapRequests = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('request', (req) => {
    if (req.url().startsWith('nmap://')) nmapRequests.push(req.url());
  });

  // 1) Days 3, 4, 8, 9 in both dry and wet modes
  const daySpecs = [
    { hash: '#d3', label: 'd3 dry' },
    { hash: '#d3/wet', label: 'd3 wet' },
    { hash: '#d4', label: 'd4 dry' },
    { hash: '#d4/wet', label: 'd4 wet' },
    { hash: '#d8', label: 'd8 dry' },
    { hash: '#d8/wet', label: 'd8 wet' },
    { hash: '#d9', label: 'd9 dry' },
    { hash: '#d9/wet', label: 'd9 wet' }
  ];

  for (const spec of daySpecs) {
    await page.goto(ORIGIN + '/?now=2026-12-30T10:00' + spec.hash);
    await page.waitForSelector('.dayhead');

    const hijackedCount = await page.locator('[data-app], [data-action="open-naver"]').count();
    check(spec.label + ' has zero open-naver / data-app attrs', hijackedCount === 0, `count=${hijackedCount}`);

    // Stop nav button ("Go (Naver)")
    const stopNavBtns = page.locator('.day-panel:not([hidden]) .navrow-stop a.nb-naver');
    const stopCount = await stopNavBtns.count();
    if (stopCount > 0) {
      await tapAndVerifyNaverLink(ctx, page, stopNavBtns.first(), spec.label + ' first stop Go (Naver)');
      if (stopCount > 1) {
        await tapAndVerifyNaverLink(ctx, page, stopNavBtns.nth(1), spec.label + ' second stop Go (Naver)');
      }
    }

    // Breakfast Naver button (if present and open)
    const bkFast = page.locator('.day-panel:not([hidden]) details.breakfast a.nb-naver');
    if ((await bkFast.count()) > 0) {
      await tapAndVerifyNaverLink(ctx, page, bkFast.first(), spec.label + ' breakfast Naver');
    }

    // Backups & "More food nearby on Naver"
    const backupDetails = page.locator('.day-panel:not([hidden]) details.backups:not(.breakfast)');
    if ((await backupDetails.count()) > 0) {
      const firstBackups = backupDetails.first();
      await firstBackups.locator('summary').tap();
      const bkBtn = firstBackups.locator('.bk:not(.bk-more) a.nb-naver');
      if ((await bkBtn.count()) > 0) {
        await tapAndVerifyNaverLink(ctx, page, bkBtn.first(), spec.label + ' backup Naver');
      }
      const moreBtn = firstBackups.locator('.bk-more a.nb-naver');
      if ((await moreBtn.count()) > 0) {
        await tapAndVerifyNaverLink(ctx, page, moreBtn.first(), spec.label + ' more-food-nearby Naver');
      }
    }

    // Direction "Naver Map" links (on dry days that have dir.naver_url, e.g. d9)
    const dirLinks = page.locator('.day-panel:not([hidden]) .dirlinks a[href*="map.naver.com"]');
    if ((await dirLinks.count()) > 0) {
      await tapAndVerifyNaverLink(ctx, page, dirLinks.first(), spec.label + ' direction Naver Map');
    }
  }

  // Verify Taxi card button still works on d8
  await page.goto(ORIGIN + '/?now=2026-12-30T10:00#d8');
  await page.waitForSelector('.dayhead');
  const samsungTaxi = page.locator('.tli', { hasText: 'Samsung Gangnam flagship store' }).locator('.nb-taxi');
  await samsungTaxi.tap();
  check('d8 Samsung Gangnam Taxi card opens', (await page.locator('.taxi-ko').textContent()) === '삼성 강남');
  await page.locator('[data-action="close-taxi"]').tap();
  check('d8 Taxi card closes', await page.locator('.taxicard').isHidden());

  // 2) Right now panel (21 Dec 10:30 KST -> Day 9 Mangwon transport)
  await page.goto(ORIGIN + '/?now=2026-12-21T10:30#overview');
  await page.waitForSelector('#right-now');
  await tapAndVerifyNaverLink(ctx, page, page.locator('#right-now .rn-stop-links a.nb-naver').first(), 'Right now stop Naver');
  await tapAndVerifyNaverLink(ctx, page, page.locator('#right-now .rn-pick-links a.nb-naver').first(), 'Right now pick Naver');
  await tapAndVerifyNaverLink(ctx, page, page.locator('#right-now .rn-conv-links a.nb-naver').first(), 'Right now convenience store Naver');

  // 3) Overview -> Food & places: must-eat Naver rating link + All places map pin Naver link
  await page.goto(ORIGIN + '/?now=2026-12-30T10:00#overview/food');
  await page.waitForSelector('#must-eat');
  const meNaver = page.locator('#must-eat .me-area[open] a.me-open[href*="map.naver.com"]').first();
  if ((await meNaver.count()) > 0) {
    await tapAndVerifyNaverLink(ctx, page, meNaver, 'Must-eat Open Naver link');
  }
  const pinNaver = page.locator('.pinlinks a.pinlink[href*="map.naver.com"]').first();
  await tapAndVerifyNaverLink(ctx, page, pinNaver, 'All places pin Naver link');

  check('zero nmap:// requests triggered', nmapRequests.length === 0, nmapRequests.join(', '));
  check('zero pageerrors', errors.length === 0, errors.join(' | '));

  await browser.close();
  if (failures > 0) {
    console.log(failures + ' failures');
    process.exit(1);
  }
  console.log('all naver tap tests passed');
})().catch((e) => {
  console.error('ERR', e);
  process.exit(1);
});
