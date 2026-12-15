process.env.PW_EXPERIMENTAL_SERVICE_WORKER_NETWORK_EVENTS = '1';
// Offline check: open once online, then reload with no network.
// Run: node tests/offline.test.js
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..'), ORIGIN = 'https://trip.test';
const T = { '.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg','.webmanifest':'application/manifest+json' };
let offline = false;
async function launchBrowser() {
  try { return await chromium.launch(); }
  catch (e) { return await chromium.launch({ channel: 'chrome' }); }
}
(async () => {
  const b = await launchBrowser();
  const ctx = await b.newContext({ ignoreHTTPSErrors: true });
  await ctx.route('**/*', (route) => {
    const u = new URL(route.request().url());
    if (offline || u.origin !== ORIGIN) return route.abort('internetdisconnected');
    let p = decodeURIComponent(u.pathname); if (p.endsWith('/')) p += 'index.html';
    const f = path.join(ROOT, p);
    if (!fs.existsSync(f)) return route.fulfill({ status: 404, body: 'nf' });
    route.fulfill({ status: 200, body: fs.readFileSync(f), contentType: T[path.extname(f)] || 'application/octet-stream' });
  });
  const page = await ctx.newPage();
  await page.goto(ORIGIN + '/?now=2026-12-30T10:00');
  await page.waitForSelector('.firsttimer', { state: 'attached' });
  const ok = await page.evaluate(async () => { const r = await navigator.serviceWorker.ready; return !!r.active; });
  const cacheKeys = await page.evaluate(async () => await caches.keys());
  console.log('sw active', ok, 'caches', cacheKeys);
  if (!ok || !cacheKeys.includes('kr2026-v26-2026-12-15')) { console.log('FAIL version'); process.exit(1); }
  await page.reload(); await page.waitForSelector('.firsttimer', { state: 'attached' });  // now controlled by SW, data cached with timestamp
  console.log('controlled', await page.evaluate(() => !!navigator.serviceWorker.controller));
  // A must-eat photo viewed online (hover) goes through the SW and must still show offline.
  await page.goto(ORIGIN + '/?now=2026-12-30T10:00#overview/food'); await page.waitForSelector('#must-eat');
  const meName = '#' + await page.evaluate(() => document.querySelector('#must-eat .me-name').id);
  await page.hover(meName);
  await page.waitForFunction(() => { const i = document.querySelector('#must-eat .me-pop img'); return i.complete && i.naturalWidth > 0; }, null, { timeout: 5000 });
  offline = true; await ctx.setOffline(true);
  await page.goto(ORIGIN + '/?now=2026-12-30T10:00#d4');
  await page.reload(); await page.waitForSelector('.dayhead', { timeout: 10000 });
  const status = await page.locator('.status').textContent();
  const n = await page.locator('.tli h4').count();
  console.log('offline status:', status, '| d4 stops:', n);
  if (!/No signal/.test(status) || n !== 7) { console.log('FAIL'); process.exit(1); }
  const img = await page.evaluate(() => { const i = [...document.images].find(x => x.src.includes('chiikawa')); return i && i.naturalWidth; });
  console.log('chiikawa img loaded offline:', img);
  await page.goto(ORIGIN + '/?now=2026-12-30T10:00#overview/food'); await page.waitForSelector('#must-eat');
  await page.hover(meName);
  const me = await page.waitForFunction(() => { const i = document.querySelector('#must-eat .me-pop img'); return i.complete && i.naturalWidth; }, null, { timeout: 5000 }).then((h) => h.jsonValue(), () => 0);
  console.log('must-eat photo loaded offline:', me);
  if (!me) { console.log('FAIL'); process.exit(1); }

  // Food map offline check: expanding a food map offline renders the inline-SVG fallback with zero pageerrors.
  const pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));
  const mapBtn = page.locator('#must-eat .fmap-toggle').first();
  await mapBtn.click();
  await page.waitForSelector('#must-eat .fmap-svg');
  const svgOk = await page.evaluate(() => {
    const svg = document.querySelector('#must-eat .fmap-svg');
    const ro = document.querySelector('#must-eat .fmap-readout');
    return !!svg && !!svg.querySelector('.fmap-svg-ref') && !!ro && /stay area|stay-area centre/.test(ro.textContent);
  });
  console.log('food map SVG fallback offline:', svgOk, 'pageErrors:', pageErrors.length);
  if (!svgOk || pageErrors.length) { console.log('FAIL offline map'); process.exit(1); }

  await b.close();
  console.log('offline ok');
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
