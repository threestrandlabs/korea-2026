/* Offline support for the Korea 2026 trip page.
 * Bump VERSION on every deploy so phones pick up the new files.
 * - data.json: network first (always fresh when online), cached copy when offline.
 * - everything else: cache first, filled on install and on first view.
 */
var VERSION = 'kr2026-v32-2026-12-16';
var PRECACHE = [
  "./",
  "index.html",
  "app.js",
  "styles.css",
  "data.json",
  "manifest.webmanifest",
  "vendor/leaflet/leaflet.js",
  "vendor/leaflet/leaflet.css",
  "vendor/leaflet/images/layers.png",
  "vendor/leaflet/images/layers-2x.png",
  "vendor/leaflet/images/marker-icon.png",
  "vendor/leaflet/images/marker-icon-2x.png",
  "vendor/leaflet/images/marker-shadow.png",
  "img/chiikawa.png",
  "img/hachiware.png",
  "img/usagi.png",
  "img/momonga.png",
  "img/kurimanju.png",
  "img/shisa.png",
  "img/icon-192.png",
  "img/icon-512.png",
  "img/apple-touch-icon.png",
  "img/photos/arex-800.webp",
  "img/photos/bibimbap-800.webp",
  "img/photos/biff-800.webp",
  "img/photos/bindaetteok-800.webp",
  "img/photos/blueline-800.webp",
  "img/photos/bokguk-800.webp",
  "img/photos/bugak-800.webp",
  "img/photos/bukchon-800.webp",
  "img/photos/busanstn-800.webp",
  "img/photos/busantower-800.webp",
  "img/photos/centum-800.webp",
  "img/photos/changdeokgung-800.webp",
  "img/photos/dakgalbi-800.webp",
  "img/photos/doota-800.webp",
  "img/photos/everland-800.webp",
  "img/photos/gamcheon-800.webp",
  "img/photos/gotomall-800.webp",
  "img/photos/guard-800.webp",
  "img/photos/gukbap_b-800.webp",
  "img/photos/gukje-800.webp",
  "img/photos/gwangan-800.webp",
  "img/photos/gwanghwamun-800.webp",
  "img/photos/gwangjang-800.webp",
  "img/photos/gyeongbokgung-800.webp",
  "img/photos/haeundae-800.webp",
  "img/photos/hanbok-800.webp",
  "img/photos/hansik-800.webp",
  "img/photos/hongdae-800.webp",
  "img/photos/hotteok-800.webp",
  "img/photos/huinnyeoul-800.webp",
  "img/photos/hyundai-800.webp",
  "img/photos/icn2-800.webp",
  "img/photos/icnarr-800.webp",
  "img/photos/ikseon-800.webp",
  "img/photos/insadong-800.webp",
  "img/photos/jagalchi-800.webp",
  "img/photos/jjimjil_b-800.webp",
  "img/photos/kalguksu_b-800.webp",
  "img/photos/kbbq-800.webp",
  "img/photos/ktx-800.webp",
  "img/photos/lantern-800.webp",
  "img/photos/lotte-800.webp",
  "img/photos/lwtower-800.webp",
  "img/photos/mangwon-800.webp",
  "img/photos/milmyeon_b-800.webp",
  "img/photos/myeongdong-800.webp",
  "img/photos/naksan-800.webp",
  "img/photos/namsan-800.webp",
  "img/photos/noryangjin-800.webp",
  "img/photos/railpark-800.webp",
  "img/photos/samgyetang-800.webp",
  "img/photos/sejongfood-800.webp",
  "img/photos/seochon_vil-800.webp",
  "img/photos/seomyeon-800.webp",
  "img/photos/seongsu-800.webp",
  "img/photos/seoulforest_c-800.webp",
  "img/photos/seoulstn-800.webp",
  "img/photos/starfield-800.webp",
  "img/photos/taejongdae-800.webp",
  "img/photos/tongin-800.webp",
  "img/photos/tteokbokki-800.webp",
  "img/photos/yeongdo-800.webp",
  "img/photos/yeonnam-800.webp",
  "img/photos/yeouido-800.webp",
  "img/photos/yonggungsa-800.webp"
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(VERSION).then(function (cache) {
      return cache.addAll(PRECACHE.map(function (u) { return new Request(u, { cache: 'reload' }); }));
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== VERSION; }).map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

function stamp(res, fromCache) {
  // Copy the response and add headers the page reads to show "offline copy from ...".
  return res.clone().blob().then(function (body) {
    var h = new Headers(res.headers);
    if (fromCache) h.set('X-From-Cache', '1');
    else h.set('X-Saved-At', String(Date.now()));
    return new Response(body, { status: res.status, statusText: res.statusText, headers: h });
  });
}

function dataFirst(request) {
  return fetch(request, { cache: 'no-cache' }).then(function (res) {
    if (!res.ok) throw new Error('bad status');
    return stamp(res, false).then(function (stamped) {
      return caches.open(VERSION).then(function (cache) {
        cache.put('data.json', stamped.clone());
        return stamped;
      });
    });
  }).catch(function () {
    return caches.open(VERSION).then(function (cache) {
      return cache.match('data.json').then(function (hit) {
        if (!hit) return Response.error();
        return stamp(hit, true);
      });
    });
  });
}

function cacheFirst(request) {
  return caches.match(request, { ignoreSearch: true }).then(function (hit) {
    if (hit) return hit;
    return fetch(request).then(function (res) {
      if (res && (res.ok || res.type === 'opaque')) {
        var copy = res.clone();
        caches.open(VERSION).then(function (cache) { cache.put(request, copy); });
      }
      return res;
    }).catch(function () {
      if (request.mode === 'navigate') return caches.match('index.html');
      return Response.error();
    });
  });
}

self.addEventListener('fetch', function (event) {
  var req = event.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.pathname.indexOf('/expenses/') !== -1 || /\/expenses$/.test(url.pathname)) return;
  var sameOrigin = url.origin === self.location.origin;
  var fontHost = /fonts\.(googleapis|gstatic)\.com$|cdn\.jsdelivr\.net$/.test(url.hostname);
  if (!sameOrigin && !fontHost) return; // tile.openstreetmap.org maps, booking sites: straight to network
  if (sameOrigin && /\/data\.json$/.test(url.pathname)) {
    event.respondWith(dataFirst(req));
    return;
  }
  if (sameOrigin && req.mode === 'navigate') {
    // Page shell: network first so updates show up, cache when offline.
    event.respondWith(fetch(req).catch(function () {
      return caches.match('index.html').then(function (hit) { return hit || caches.match('./'); });
    }));
    return;
  }
  event.respondWith(cacheFirst(req));
});
