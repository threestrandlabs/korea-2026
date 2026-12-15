(function () {
  'use strict';

  // Chiikawa + Hachiware lead; the friends appear in quieter spots.
  var CHAR_IMAGES = ['chiikawa.png', 'hachiware.png'];
  var FRIENDS = ['usagi.png', 'momonga.png', 'kurimanju.png', 'shisa.png'];
  var WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  var MO = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  var TYPE_INFO = {
    flight: { label: 'Flight', cls: 'tg-trans' },
    transport: { label: 'Transport', cls: 'tg-trans' },
    activity: { label: 'Sightseeing', cls: 'tg-sight' },
    hotel: { label: 'Stay', cls: 'tg-stay' },
    meal: { label: 'Food', cls: 'tg-food' }
  };

  var OVERVIEW_TABS = [
    { id: 'trip', label: 'Trip' },
    { id: 'before', label: 'Before you go' },
    { id: 'flights', label: 'Flights & stays' },
    { id: 'food', label: 'Food & places' },
    { id: 'help', label: 'Help' }
  ];

  var state = {
    pal: 'pastel',
    mode: 'light',
    filter: 'all',
    clFilter: 'all',
    tab: 'overview',
    subtab: 'trip',
    dayMode: 'normal'
  };
  var rnState = {
    manualArea: null,
    cat: 'all',
    gpsStatus: 'idle', // idle | loading | ok | outside | denied | unavailable
    gpsNote: '',
    gpsKorea: null,    // { lat, lng } when inside Korea
    gpsArea: null,
    gpsDistKm: null
  };
  var DATA = null;

  // Neighbourhood centres (WGS84) + short UI labels + Korean search names for the 12 must_eat areas.
  var AREA_META = {
    'seochon':               { lat: 37.57850, lng: 126.97150, short: 'Seochon',            ko: '서촌' },
    'anguk-insadong-ikseon': { lat: 37.57650, lng: 126.98540, short: 'Anguk · Insadong',   ko: '안국 인사동' },
    'gwangjang':             { lat: 37.57019, lng: 126.99950, short: 'Gwangjang Market',   ko: '광장시장' },
    'myeongdong':            { lat: 37.56360, lng: 126.98500, short: 'Myeongdong',         ko: '명동' },
    'seongsu':               { lat: 37.54398, lng: 127.05400, short: 'Seongsu',            ko: '성수' },
    'mangwon':               { lat: 37.55662, lng: 126.90605, short: 'Mangwon Market',     ko: '망원' },
    'noryangjin':            { lat: 37.51472, lng: 126.93774, short: 'Noryangjin',         ko: '노량진' },
    'busan-station':         { lat: 35.11510, lng: 129.04220, short: 'Busan Station',      ko: '부산역' },
    'nampo-jagalchi':        { lat: 35.09800, lng: 129.02850, short: 'Nampo · Jagalchi',   ko: '남포 자갈치' },
    'yeongdo':               { lat: 35.08300, lng: 129.06000, short: 'Yeongdo',            ko: '영도' },
    'haeundae':              { lat: 35.15929, lng: 129.15861, short: 'Haeundae',           ko: '해운대' },
    'gwangalli':             { lat: 35.15089, lng: 129.11678, short: 'Gwangalli',          ko: '광안리' }
  };

  function esc(s) {
    if (s === null || s === undefined) return '';
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function charFor(dayNumber) {
    return CHAR_IMAGES[(dayNumber - 1) % CHAR_IMAGES.length];
  }

  function fmtDate(iso) {
    var d = new Date(iso + 'T00:00:00Z');
    return { day: d.getUTCDate(), mo: MO[d.getUTCMonth()], wd: WD[d.getUTCDay()] };
  }

  function fmtDateLong(iso) {
    var f = fmtDate(iso);
    return f.wd + ' ' + f.day + ' ' + f.mo;
  }

  function typeInfo(type) {
    return TYPE_INFO[type] || { label: type || 'Other', cls: 'tg-trans' };
  }

  function badgeClass(status) {
    if (!status || status === 'TBD') return 'badge-tbd';
    var key = String(status).toLowerCase().replace(/[^a-z]/g, '');
    if (key === 'booked') return 'badge-booked';
    if (key === 'needsbooking') return 'badge-needsbooking';
    if (key === 'notbooked') return 'badge-notbooked';
    if (key === 'nobookingneeded') return 'badge-nobookingneeded';
    return 'badge-neutral';
  }

  function badgeHtml(status) {
    var text = status ? status : 'TBD';
    return '<span class="badge ' + badgeClass(status) + '">' + esc(text) + '</span>';
  }

  // ---------- photos ----------
  function photoLib(key) {
    return DATA.photo_library && DATA.photo_library[key];
  }

  function photoCreditHtml(p) {
    return '<figcaption class="photo-credit">Photo: <a href="' + esc(p.source_url) + '" target="_blank" rel="noopener">' +
      esc(p.author) + '</a> · <a href="' + esc(p.licence_url) + '" target="_blank" rel="noopener">' + esc(p.licence) + '</a></figcaption>';
  }

  function photoFigure(key, cls) {
    var p = photoLib(key);
    if (!p) return '';
    return '' +
      '<figure class="photo' + (cls ? ' ' + cls : '') + '">' +
      '<button type="button" class="photo-btn" data-action="open-lightbox" data-key="' + esc(key) + '" aria-label="View full-size photo: ' + esc(p.caption) + '">' +
      '<img src="' + esc(p.src_800) + '" srcset="' + esc(p.src_800) + ' 800w, ' + esc(p.src_1800) + ' 1800w" ' +
      'sizes="(min-width: 900px) 420px, 92vw" width="' + p.w_800 + '" height="' + p.h_800 + '" ' +
      'loading="lazy" decoding="async" alt="' + esc(p.caption) + '">' +
      '</button>' +
      photoCreditHtml(p) +
      '</figure>';
  }

  function stopPhotosHtml(stop) {
    var photos = stop.photos || [];
    if (!photos.length) return '';
    var figs = photos.map(function (ph) { return photoFigure(ph.key); }).join('');
    return '<div class="photogrid pg-' + photos.length + '">' + figs + '</div>';
  }

  function heroPhotoHtml(heroPhoto) {
    if (!heroPhoto || !heroPhoto.key) return '';
    var p = photoLib(heroPhoto.key);
    if (!p) return '';
    return '' +
      '<figure class="photo dayhero-photo">' +
      '<button type="button" class="photo-btn" data-action="open-lightbox" data-key="' + esc(heroPhoto.key) + '" aria-label="View full-size photo: ' + esc(p.caption) + '">' +
      '<img src="' + esc(p.src_800) + '" srcset="' + esc(p.src_800) + ' 800w, ' + esc(p.src_1800) + ' 1800w" ' +
      'sizes="(min-width: 900px) 760px, 94vw" width="' + p.w_800 + '" height="' + p.h_800 + '" ' +
      'loading="lazy" decoding="async" alt="' + esc(p.caption) + '">' +
      '</button>' +
      photoCreditHtml(p) +
      '</figure>';
  }

  function dayHeroPhotoHtml(day) {
    return heroPhotoHtml(day.hero_photo);
  }

  // ---------- maps ----------
  function mapFigure(mapObj, altText, cls) {
    if (!mapObj || !mapObj.src) return '';
    var srcset = mapObj.src_800 ?
      (esc(mapObj.src_800) + ' 800w, ' + esc(mapObj.src) + ' ' + mapObj.w + 'w') : '';
    return '' +
      '<figure class="mapfig' + (cls ? ' ' + cls : '') + '">' +
      '<button type="button" class="map-btn" data-action="open-map-lightbox" ' +
      'data-src="' + esc(mapObj.src) + '" data-w="' + mapObj.w + '" data-h="' + mapObj.h + '" data-alt="' + esc(altText) + '" ' +
      'aria-label="View full-size map: ' + esc(altText) + '">' +
      '<img src="' + esc(mapObj.src_800 || mapObj.src) + '" ' +
      (srcset ? 'srcset="' + srcset + '" sizes="(min-width: 900px) 760px, 94vw" ' : '') +
      'width="' + mapObj.w + '" height="' + mapObj.h + '" loading="lazy" decoding="async" alt="' + esc(altText) + '">' +
      '</button>' +
      '<figcaption class="map-credit">🗺️ ' + esc(altText) + ' · © OpenStreetMap contributors</figcaption>' +
      '</figure>';
  }

  function pinNaverUrl(p) {
    return p.naver_url || ('https://map.naver.com/p/search/' + encodeURIComponent(p.name_ko || p.name));
  }

  // ---------- navigation (Naver first: it does public transport in Korea) ----------
  var APP_NAME = 'kr2026.trip';

  function naverWebUrl(q) {
    return 'https://map.naver.com/p/search/' + encodeURIComponent(q);
  }
  function naverAppRouteUrl(nav) {
    return 'nmap://route/public?dlat=' + nav.lat + '&dlng=' + nav.lng +
      '&dname=' + encodeURIComponent(nav.name_ko) + '&appname=' + APP_NAME;
  }
  // Place-ID links (https://map.naver.com/p/entry/place/<id>) open the exact place; a text search is only the fallback.
  function naverBtn(q, nav, label, placeUrl) {
    var app = (nav && nav.lat != null) ? ' data-app="' + esc(naverAppRouteUrl(nav)) + '"' : '';
    var href = placeUrl || (nav && nav.naver_url) || naverWebUrl(q);
    return '<a class="navbtn nb-naver" href="' + esc(href) + '" target="_blank" rel="noopener" data-action="open-naver"' + app + '>' +
      esc(label || '🚇 Naver') + '</a>';
  }

  function navRowHtml(nav) {
    if (!nav || !nav.name_ko) return '';
    return '' +
      '<div class="navrow-stop">' +
      naverBtn(nav.name_ko, nav, '🚇 Go (Naver)') +
      '<button type="button" class="navbtn nb-taxi" data-action="open-taxi" data-ko="' + esc(nav.name_ko) + '" data-en="' + esc(nav.name) + '">🚕 Taxi card</button>' +
      '</div>';
  }

  // Sit-down breakfast options for a day (day.breakfast = { area, intro, spots: [...] }). Naver links open the exact place.
  function breakfastHtml(day) {
    var b = day && day.breakfast;
    if (!b || !b.spots || !b.spots.length) return '';
    var items = b.spots.map(function (x) {
      var koHtml = x.name_ko ? ' <span class="pinko">' + esc(x.name_ko) + '</span>' : '';
      var cost = x.cost_text ? '<span class="bk-note bk-cost">' + esc(x.cost_text) + '</span>' : '';
      var vs = x.vs_singapore ? '<span class="bk-note bk-vs">vs Singapore: ' + esc(x.vs_singapore) + '</span>' : '';
      return '' +
        '<li class="bk">' +
        '<span class="bk-txt"><b>' + esc(x.name) + '</b>' + koHtml +
        '<span class="bk-note">🕗 ' + esc(x.hours || '') + (x.where ? ' · ' + esc(x.where) : '') + '</span>' +
        '<span class="bk-note">' + esc(x.description || '') + '</span>' +
        cost + vs +
        (x.caution ? '<span class="bk-note bk-caution">⚠️ ' + esc(x.caution) + '</span>' : '') +
        '</span>' +
        naverBtn(x.name_ko || x.name, null, '🚇 Naver', x.naver_url) +
        '</li>';
    }).join('');
    return '' +
      '<details class="planb backups breakfast" open>' +
      '<summary>🥐 Breakfast options' + (b.area ? ' · ' + esc(b.area) : '') + ' (' + b.spots.length + ')</summary>' +
      (b.intro ? '<p class="note">' + esc(b.intro) + '</p>' : '') +
      '<ul class="bklist">' + items + '</ul>' +
      '</details>';
  }

  var FOOD_PIN_KEYS = { tongin: 1, gwangjang: 1, mangwon: 1, noryangjin: 1, jagalchi: 1, biff: 1, gukje: 1 };

  function backupsHtml(s, stopPrefix) {
    var list = s.backups || [];
    if (!list.length && !s.nearby_query) return '';
    var items = list.map(function (x, bi) {
      var bkPhoto = foodPhotoFor(x.name + (x.query ? ' ' + x.query : ''), null);
      var nameHtml = bkPhoto ? mePopoverHtml(stopPrefix + '-bk-' + bi, x.name, null, bkPhoto) : '<b>' + esc(x.name) + '</b>';
      var btnHtml = (x.naver_url || x.query) ? naverBtn(x.query, null, '🚇 Naver', x.naver_url) : '';
      return '' +
        '<li class="bk">' +
        '<span class="bk-txt">' + nameHtml + '<span class="bk-note">' + esc(x.note || '') + '</span></span>' +
        btnHtml +
        '</li>';
    }).join('');
    var nearby = s.nearby_query ?
      '<li class="bk bk-more">' + naverBtn(s.nearby_query, null, '🔍 More food nearby on Naver') + '</li>' : '';
    return '' +
      '<details class="planb backups">' +
      '<summary>' + (s.backups_label ? '✨ ' + esc(s.backups_label) + ' (' + list.length + ')' :
        '🍙 If it\'s crowded: ' + list.length + ' backup' + (list.length === 1 ? '' : 's') + ' nearby') + '</summary>' +
      '<ul class="bklist">' + items + nearby + '</ul>' +
      '</details>';
  }

  // ---------- Korea time ----------
  function nowKST() {
    var m = /[?&]now=([0-9T:\-]+)/.exec(location.search);
    if (m) return new Date(m[1] + (m[1].length <= 10 ? 'T09:00' : '') + ':00+09:00');
    return new Date();
  }
  function kstParts(date) {
    var k = new Date(date.getTime() + 9 * 3600 * 1000);
    return { iso: k.toISOString().slice(0, 10), minutes: k.getUTCHours() * 60 + k.getUTCMinutes() };
  }
  function todayDay() {
    var iso = kstParts(nowKST()).iso;
    return DATA.days.find(function (d) { return d.date === iso; }) || null;
  }
  function startMinutes(time) {
    var m = /^(\d{1,2}):(\d{2})/.exec(time || '');
    return m ? (+m[1]) * 60 + (+m[2]) : null;
  }
  function endMinutes(time) {
    var m = /[–-](\d{1,2}):(\d{2})\s*$/.exec(time || '');
    return m ? (+m[1]) * 60 + (+m[2]) : null;
  }
  // Index of the stop happening now or next (by KST clock), or -1 when the day is done.
  function nextStopIndex(stops, minutes) {
    for (var i = 0; i < stops.length; i++) {
      var st = startMinutes(stops[i].time);
      if (st == null) continue;
      var en = endMinutes(stops[i].time);
      if (minutes < st || (en != null && minutes < en)) return i;
    }
    return -1;
  }

  function renderPinList(pins, cityPrefix) {
    if (!pins || !pins.length) return '';
    var items = pins.map(function (p) {
      var dayChips = (p.days || []).map(function (dd) {
        return '<span class="daychip">' + esc(dd) + '</span>';
      }).join('');
      var onMap = p.on_map === 'region' ? '<span class="onmap">on region map</span>' : '';
      var pinPhoto = (p.key && FOOD_PIN_KEYS[p.key] && photoLib(p.key))
        ? foodPhotoFor(p.name, { photos: [{ key: p.key }] })
        : foodPhotoFor(p.name + ' ' + (p.name_ko || ''), null);
      var namesHtml = pinPhoto
        ? mePopoverHtml('pin-' + (cityPrefix || 'x') + '-' + p.no, p.name, p.name_ko || '', pinPhoto)
        : ('<b>' + esc(p.name) + '</b><span class="pinko">' + esc(p.name_ko || '') + '</span>');
      return '' +
        '<li class="pinitem">' +
        '<span class="pinno">' + esc(p.no) + '</span>' +
        '<span class="pinnames">' + namesHtml + '</span>' +
        '<span class="pindays">' + dayChips + onMap + '</span>' +
        '<span class="pinlinks">' +
        '<a class="pinlink" href="' + esc(pinNaverUrl(p)) + '" target="_blank" rel="noopener">Naver</a>' +
        '<a class="pinlink" href="https://www.google.com/maps/search/?api=1&query=' + p.lat + ',' + p.lng + '" target="_blank" rel="noopener">Google</a>' +
        '</span>' +
        '</li>';
    }).join('');
    return '<ul class="pinlist">' + items + '</ul>';
  }

  function renderPhotoCredits() {
    var lib = DATA.photo_library || {};
    var keys = Object.keys(lib);
    if (!keys.length) return '';
    var items = keys.map(function (key) {
      var p = lib[key];
      return '' +
        '<li class="credititem">' +
        '<span class="cc-cap">' + esc(p.caption) + '</span>' +
        '<span class="cc-meta">' + esc(p.author) + ' · <a href="' + esc(p.licence_url) + '" target="_blank" rel="noopener">' + esc(p.licence) + '</a> · ' +
        '<a href="' + esc(p.source_url) + '" target="_blank" rel="noopener">Source ↗</a></span>' +
        '</li>';
    }).join('');
    return '' +
      '<section class="card sec">' +
      '<h2>📷 Photo credits</h2>' +
      '<p class="note">All photos are freely licensed, sourced from Wikimedia Commons.</p>' +
      '<ul class="creditlist">' + items + '</ul>' +
      '</section>';
  }

  function emptyState(title, text, charIdx) {
    var img = FRIENDS[((charIdx % FRIENDS.length) + FRIENDS.length) % FRIENDS.length];
    return '' +
      '<div class="empty">' +
      '<div class="slot slot-empty"><img class="charimg" src="img/' + img + '" alt=""></div>' +
      '<div class="txt"><h3>' + esc(title) + '</h3><p>' + esc(text) + '</p></div>' +
      '</div>';
  }

  function sumCost(stops) {
    var min = 0, max = 0, count = 0;
    stops.forEach(function (s) {
      if (s.cost_krw && (s.cost_krw.min != null || s.cost_krw.max != null)) {
        min += s.cost_krw.min != null ? s.cost_krw.min : s.cost_krw.max;
        max += s.cost_krw.max != null ? s.cost_krw.max : s.cost_krw.min;
        count++;
      }
    });
    return { min: min, max: max, count: count };
  }

  function krwToSgdText(krw, rate) {
    return (krw / rate).toFixed(2);
  }

  function costRangeText(sum, rate) {
    if (!sum.count) return null;
    var k = sum.min === sum.max ?
      '₩' + sum.min.toLocaleString('en-US') :
      '₩' + sum.min.toLocaleString('en-US') + '–' + sum.max.toLocaleString('en-US');
    var s = sum.min === sum.max ?
      'S$' + krwToSgdText(sum.min, rate) :
      'S$' + krwToSgdText(sum.min, rate) + '–' + krwToSgdText(sum.max, rate);
    return k + ' (' + s + ')';
  }

  // ---------- persistence ----------
  function loadTheme() {
    try {
      var pal = localStorage.getItem('kr2026-pal');
      var mode = localStorage.getItem('kr2026-mode');
      if (pal === 'pastel' || pal === 'winter' || pal === 'hanok') state.pal = pal;
      if (mode === 'light' || mode === 'dark') state.mode = mode;
    } catch (e) { /* localStorage unavailable */ }
  }
  function saveTheme() {
    try {
      localStorage.setItem('kr2026-pal', state.pal);
      localStorage.setItem('kr2026-mode', state.mode);
    } catch (e) { /* ignore */ }
  }

  // ---------- header ----------
  function renderHeader() {
    var meta = DATA.meta, ov = DATA.overview;
    if (state.tab !== 'overview') {
      // Day pages: small header so today's plan is on the first screen.
      return '' +
        '<header class="card hd hd-compact">' +
        '<a class="hdc-home" href="#overview" aria-label="Back to overview">' +
        '<img class="bob" src="img/chiikawa.png" alt=""><img class="bob bob2" src="img/hachiware.png" alt="">' +
        '<span class="hdc-title">Korea trip 2026</span></a>' +
        dataStatusHtml() +
        '</header>';
    }
    var start = fmtDate(ov.dates.start), end = fmtDate(ov.dates.end);
    var metaLine = start.day + ' ' + start.mo + ' (' + start.wd + ') – ' + end.day + ' ' + end.mo + ' (' + end.wd + ') · ' +
      ov.travellers + ' travellers · ' + esc((ov.interests || []).join(', '));

    var cityLegs = (ov.route || []).filter(function (r) { return r.nights; });
    var pills = cityLegs.map(function (leg, i) {
      var sub = '';
      if (leg.from && leg.to) {
        sub = fmtDate(leg.from).day + ' ' + fmtDate(leg.from).mo + ' – ' + fmtDate(leg.to).day + ' ' + fmtDate(leg.to).mo;
      }
      var piece = '<span class="rpill"><b>' + esc(leg.leg) + '</b><span>' + esc(sub) + '</span></span>';
      if (i < cityLegs.length - 1) {
        piece += '<span class="rline"></span><span class="rtrain">🚆</span><span class="rline"></span>';
      }
      return piece;
    }).join('');

    var pals = [
      { id: 'pastel', label: 'Pastel', sw: '#FFD65A' },
      { id: 'winter', label: 'Winter', sw: '#8EC5FF' },
      { id: 'hanok', label: 'Hanok', sw: '#A9C7A0' }
    ];
    var palBtns = pals.map(function (p) {
      return '<button class="btn" type="button" aria-pressed="' + (state.pal === p.id) + '" data-action="set-pal" data-pal="' + p.id + '">' +
        '<span class="dotsw" style="background:' + p.sw + '"></span>' + p.label + '</button>';
    }).join('');

    return '' +
      '<header class="card hd">' +
      '<div class="hero-row" aria-hidden="true">' +
      '<img class="charimg bob" src="img/chiikawa.png" alt="">' +
      '<img class="charimg bob bob2" src="img/hachiware.png" alt="">' +
      '</div>' +
      '<div class="hd-main">' +
      '<span class="eyebrow">🔒 Private trip page · unlisted</span>' +
      dataStatusHtml() +
      '<h1 class="ttl">' + esc(meta.title) + '</h1>' +
      '<p class="meta-line">' + metaLine + '</p>' +
      '<div class="route">' + pills + '</div>' +
      '</div>' +
      '<div class="tools">' +
      '<button class="btn" type="button" aria-pressed="' + (state.mode === 'dark') + '" data-action="toggle-mode">' +
      (state.mode === 'dark' ? '🌙 Dark mode' : '☀️ Light mode') +
      '</button>' +
      '<div class="seg" role="group" aria-label="Colour theme">' + palBtns + '</div>' +
      '</div>' +
      '</header>';
  }

  // ---------- visited checklist & day-mode persistence ----------
  var VISITED_KEY = 'kr2026-visited';
  var DAYMODE_KEY = 'kr2026-daymode';
  var visitedMemory = {};
  var dayModeMemory = {};

  function loadDayModes() {
    try {
      var raw = localStorage.getItem(DAYMODE_KEY);
      var parsed = raw ? JSON.parse(raw) : {};
      if (parsed && typeof parsed === 'object') {
        dayModeMemory = parsed;
        return dayModeMemory;
      }
    } catch (e) { /* localStorage unavailable */ }
    return dayModeMemory;
  }

  function savedDayMode(dayId) {
    return loadDayModes()[dayId] === 'wet' ? 'wet' : 'normal';
  }

  function saveDayMode(dayId, mode) {
    var map = Object.assign({}, loadDayModes());
    map[dayId] = mode === 'wet' ? 'wet' : 'normal';
    dayModeMemory = map;
    try {
      localStorage.setItem(DAYMODE_KEY, JSON.stringify(map));
    } catch (e) { /* localStorage unavailable */ }
  }

  function loadVisited() {
    try {
      var raw = localStorage.getItem(VISITED_KEY);
      var parsed = raw ? JSON.parse(raw) : {};
      if (parsed && typeof parsed === 'object') {
        visitedMemory = parsed;
        return visitedMemory;
      }
    } catch (e) { /* localStorage unavailable */ }
    return visitedMemory;
  }

  function saveVisited(map) {
    visitedMemory = map;
    try {
      localStorage.setItem(VISITED_KEY, JSON.stringify(map));
    } catch (e) { /* localStorage unavailable */ }
  }

  function isVisited(visitId) {
    return !!loadVisited()[visitId];
  }

  function wetDayFor(dayId) {
    var ww = DATA && DATA.wet_weather;
    if (!ww || !ww.days) return null;
    return ww.days.find(function (d) { return d.id === dayId; }) || null;
  }

  function stopCity(day, stop) {
    if (day.city === 'Busan') return 'Busan';
    if (day.city === 'Seoul' || day.city === 'Seoul → Incheon') return 'Seoul';
    var p = (stop && stop.place) || '';
    if (/→\s*Busan/i.test(p)) return 'Busan';
    if (/→\s*Seoul/i.test(p)) return 'Seoul';
    if (/yeongdo|busan|huinnyeoul|arte museum|jagalchi/i.test(p) && !/seoul station/i.test(p)) return 'Busan';
    return 'Seoul';
  }

  function normStopPlace(place) {
    var p = String(place || '');
    if (/\(replaces\b/i.test(p)) return 'replaces::' + p.toLowerCase().trim();
    return p.toLowerCase()
      .replace(/\([^)]*\)/g, ' ')
      .replace(/^(pack and |farewell dinner:\s*)/, '')
      .replace(/\btraditional\b/g, ' ')
      .replace(/\bdinner$/, '')
      .replace(/[·.,:;!?'"()\[\]{}—–\-→\/\\+&]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function buildDayChecklist(day) {
    var seen = {};
    var items = [];
    var wetVisitIds = {};
    var wetLegacyMap = {};

    (day.stops || []).forEach(function (s, i) {
      if (s.hide_visit_button) return;
      var vid = day.id + '-normal-' + i;
      var k = normStopPlace(s.place);
      if (!seen[k]) seen[k] = vid;
      items.push({ id: vid, stop: s, kind: 'normal', city: stopCity(day, s) });
    });
    if (day.plan_b && day.plan_b.stops) {
      day.plan_b.stops.forEach(function (s, i) {
        if (s.hide_visit_button) return;
        var vid = day.id + '-planb-' + i;
        var k = normStopPlace(s.place);
        if (!seen[k]) seen[k] = vid;
        items.push({ id: vid, stop: s, kind: 'planb', city: stopCity(day, s) });
      });
    }
    var wd = wetDayFor(day.id);
    if (wd && wd.stops) {
      wd.stops.forEach(function (s, i) {
        if (s.hide_visit_button) return;
        var legacyId = day.id + '-wet-' + i;
        var k = normStopPlace(s.place);
        if (seen[k]) {
          wetVisitIds[i] = seen[k];
          wetLegacyMap[legacyId] = seen[k];
        } else {
          seen[k] = legacyId;
          wetVisitIds[i] = legacyId;
          items.push({ id: legacyId, stop: s, kind: 'wet', city: stopCity(day, s) });
        }
      });
    }
    return { items: items, wetVisitIds: wetVisitIds, wetLegacyMap: wetLegacyMap };
  }

  function checklistItemsForDay(day) {
    return buildDayChecklist(day).items;
  }

  function wetStopVisitId(day, idx) {
    var info = buildDayChecklist(day);
    return info.wetVisitIds[idx] || (day.id + '-wet-' + idx);
  }

  function migrateVisitedKeys() {
    if (!DATA || !DATA.days) return;
    var map = Object.assign({}, loadVisited());
    var changed = false;
    DATA.days.forEach(function (day) {
      var legacy = buildDayChecklist(day).wetLegacyMap;
      Object.keys(legacy).forEach(function (oldId) {
        if (map[oldId]) {
          map[legacy[oldId]] = 1;
          delete map[oldId];
          changed = true;
        }
      });
    });
    if (changed) saveVisited(map);
  }

  function visitedStats() {
    var map = loadVisited();
    var all = { done: 0, total: 0 };
    var seoul = { done: 0, total: 0 };
    var busan = { done: 0, total: 0 };
    (DATA && DATA.days || []).forEach(function (day) {
      checklistItemsForDay(day).forEach(function (it) {
        var on = !!map[it.id];
        all.total++;
        if (on) all.done++;
        var bucket = it.city === 'Busan' ? busan : seoul;
        bucket.total++;
        if (on) bucket.done++;
      });
    });
    return { all: all, seoul: seoul, busan: busan };
  }

  // ---------- tabs ----------
  function renderTabs() {
    var vc = visitedStats().all;
    var out = '<nav class="tabs" aria-label="Trip days">';
    out += '<a class="tab" href="#overview" aria-pressed="' + (state.tab === 'overview') + '">' +
      '<span class="tslot solid">🗺️</span><span class="tt"><b>Overview</b><span>' + DATA.days.length + ' days</span></span></a>';
    out += '<a class="tab tab-checklist" href="#checklist" aria-pressed="' + (state.tab === 'checklist') + '">' +
      '<span class="tslot solid">✅</span><span class="tt"><b>Checklist</b><span class="cl-tab-cnt">' + vc.done + '/' + vc.total + ' visited</span></span></a>';
    var today = todayDay();
    DATA.days.forEach(function (d) {
      var on = state.tab === d.id;
      var isToday = today && today.id === d.id;
      out += '<a class="tab' + (isToday ? ' tab-today' : '') + '" href="#' + d.id + '" aria-pressed="' + on + '">' +
        '<span class="tslot"><img src="img/' + charFor(d.day) + '" alt=""></span>' +
        '<span class="tt"><b>Day ' + d.day + (isToday ? ' · Today' : '') + '</b><span>' + esc(d.date_label) + '</span></span></a>';
    });
    out += '</nav>';
    return out;
  }

  // ---------- overview: summary, flights, hotels ----------
  function renderCaveats() {
    var meta = DATA.meta;
    if (!meta.caveats || !meta.caveats.length) return '';
    var items = meta.caveats.map(function (c) { return '<li>' + esc(c) + '</li>'; }).join('');
    return '<details class="card notice"><summary><img src="img/hachiware.png" alt=""><strong>Good to know</strong> <span class="note">(' + meta.caveats.length + ' notes, tap to open)</span></summary><ul>' + items + '</ul></details>';
  }

  function renderFirstTimer() {
    var list = DATA.first_timer || [];
    if (!list.length) return '';
    var items = list.map(function (x) {
      return '<li class="ft"><span class="ft-emoji" aria-hidden="true">' + esc(x.emoji) + '</span><span><b>' + esc(x.title) + '</b><span class="ft-txt">' + esc(x.text) + '</span></span></li>';
    }).join('');
    return '' +
      '<section class="card sec firsttimer">' +
      '<div class="sec-chars" aria-hidden="true"><img src="img/chiikawa.png" alt=""><img src="img/hachiware.png" alt=""></div>' +
      '<h2>First time in Seoul? Do these first</h2>' +
      '<ul class="ftlist">' + items + '</ul>' +
      '</section>';
  }

  // ---------- cold-weather / day-pack checklist (ticks saved per phone) ----------
  var PACK_KEY = 'kr2026-pack';
  function packTicks() {
    try { return JSON.parse(localStorage.getItem(PACK_KEY) || '{}') || {}; } catch (e) { return {}; }
  }

  function renderPacking() {
    var p = DATA.packing;
    if (!p || !p.groups) return '';
    var ticks = packTicks(), total = 0, done = 0;
    var groups = p.groups.map(function (g) {
      var items = g.items.map(function (it) {
        total++; if (ticks[it[0]]) done++;
        return '<li><label class="pk"><input type="checkbox" data-pack="' + esc(it[0]) + '"' + (ticks[it[0]] ? ' checked' : '') + '>' +
          '<span>' + esc(it[1]) + '</span></label></li>';
      }).join('');
      return '<div class="pkgroup"><h3><span aria-hidden="true">' + esc(g.emoji) + '</span> ' + esc(g.title) + '</h3><ul>' + items + '</ul></div>';
    }).join('');
    return '' +
      '<details class="card sec packing">' +
      '<summary><img src="img/hachiware.png" alt=""><strong>' + esc(p.title) + '</strong> ' +
      '<span class="note pkcount">' + done + '/' + total + ' ticked · tap to open</span></summary>' +
      '<p class="pkintro">' + esc(p.intro) + '</p>' +
      '<div class="pkgrid">' + groups + '</div>' +
      (p.tip ? '<p class="note">' + esc(p.tip) + '</p>' : '') +
      '</details>';
  }

  function renderTodayCard() {
    var t = todayDay();
    if (!t) return '';
    return '' +
      '<a class="card todaycard" href="#' + t.id + '">' +
      '<img src="img/' + charFor(t.day) + '" alt="">' +
      '<span><b>Today is Day ' + t.day + '</b><span>' + esc(t.title) + ' · tap to open</span></span>' +
      '</a>';
  }

  function renderRouteLeg(leg) {
    var bits = [];
    if (leg.nights) bits.push(leg.nights + ' nights');
    if (leg.from && leg.to) bits.push(fmtDateLong(leg.from) + ' – ' + fmtDateLong(leg.to));
    if (leg.date) bits.push(fmtDateLong(leg.date) + (leg.weekday ? ' (' + esc(leg.weekday) + ')' : ''));
    if (leg.time) bits.push('Time: ' + esc(leg.time));
    if (leg.duration) bits.push('Duration: ' + esc(leg.duration));
    if (leg.fare) bits.push('Fare: ' + esc(leg.fare));
    var badge = leg.booking_status ? badgeHtml(leg.booking_status) : '';
    return '<div class="routeitem"><b>' + esc(leg.leg) + '</b>' + badge +
      (bits.length ? '<span class="sub">' + bits.join(' · ') + '</span>' : '') + '</div>';
  }

  function renderSummary() {
    var ov = DATA.overview;
    var legs = (ov.route || []).map(renderRouteLeg).join('');
    return '' +
      '<section class="card sec">' +
      '<h2>Trip summary</h2>' +
      '<p>' + esc(ov.summary) + '</p>' +
      '<p class="note">' + esc(ov.traveller_note || '') + '</p>' +
      '<h3>Route</h3>' +
      '<div class="routelist">' + legs + '</div>' +
      '</section>';
  }

  // ---------- overview: must-eat by area (photo shows on hover / focus / tap / hold) ----------
  function meNum(n) { return Number(n).toLocaleString('en-US'); }

  function meLink(url, text) {
    return '<a href="' + esc(url) + '" target="_blank" rel="noopener">' + esc(text) + '</a>';
  }

  function meCreditMeta(c) {
    if (!c) return '';
    var lic = c.licence_url ? meLink(c.licence_url, c.licence) : esc(c.licence || '');
    var src = c.source_url ? (' · ' + meLink(c.source_url, 'Source ↗')) : '';
    return esc(c.author || '') + (lic ? ' · ' + lic : '') + src;
  }

  function meNone(v) { return v === null || v === undefined; }

  function meDish(x) {
    var price = meNone(x.price_krw) || meNone(x.price_sgd)
      ? '<span class="me-price me-muted">price not listed</span>'
      : '<span class="me-price">₩' + meNum(x.price_krw) + ' · S$' + Number(x.price_sgd).toFixed(2) + '</span>';
    return '<li class="me-dish"><span class="me-dname">' + esc(x.name) + '</span>' + price +
      (x.sg_comparison ? '<span class="me-muted">' + esc(x.sg_comparison) + '</span>' : '') + '</li>';
  }

  function meRating(r) {
    var score = meNone(r.score) ? 'not verified' : '★ ' + r.score;
    var count = meNone(r.review_count) ? 'not verified' : meNum(r.review_count) + (r.review_count === 1 ? ' review' : ' reviews');
    return '<li class="me-rating"><span class="me-app">' + esc(String(r.app).split(' (')[0]) + '</span>' +
      '<span class="me-score">' + esc(score) + ' · ' + esc(count) + '</span>' +
      (r.url ? '<a class="me-open" href="' + esc(r.url) + '" target="_blank" rel="noopener">Open ↗</a>' : '') +
      (r.note ? '<span class="me-muted">' + esc(r.note) + '</span>' : '') + '</li>';
  }

  function meList(cls, head, items) {
    if (!items || !items.length) return '';
    return '<div class="me-' + cls + '"><h4>' + head + '</h4><ul>' +
      items.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul></div>';
  }

  function meSources(urls) {
    var seen = {}, out = [];
    (urls || []).forEach(function (u) {
      var host;
      try { var p = new URL(u); if (!/^https?:$/.test(p.protocol)) return; host = p.hostname.replace(/^www\./, ''); } catch (err) { return; }
      if (!seen[host]) { seen[host] = 1; out.push('<a href="' + esc(u) + '" target="_blank" rel="noopener">' + esc(host) + '</a>'); }
    });
    return out.length ? '<p class="me-sources me-muted">Sources: ' + out.join(' · ') + '</p>' : '';
  }

  function mePopoverHtml(id, nameEn, nameKo, photo) {
    var ko = nameKo ? '<span class="me-ko" lang="ko">' + esc(nameKo) + '</span>' : '';
    if (!photo || !photo.src) return '<span class="me-name-plain"><span class="me-en">' + esc(nameEn) + '</span>' + ko + '</span>';
    var safeId = esc(id);
    // The img has no src until the popover is needed (see mePrepare): photos must not load with the page.
    return '<span class="me-namewrap">' +
      '<button type="button" class="me-name" id="me-name-' + safeId + '" aria-expanded="false" aria-controls="me-pop-' + safeId + '">' +
      '<span class="me-en">' + esc(nameEn) + '</span><span class="me-cam" aria-hidden="true">📷</span>' + ko + '</button>' +
      '<figure class="me-pop" id="me-pop-' + safeId + '" role="group" aria-label="Photo: ' + esc(nameEn) + '">' +
      '<img data-src="' + esc(photo.src) + '" width="' + photo.w + '" height="' + photo.h + '" style="aspect-ratio:' + photo.w + '/' + photo.h + '" decoding="async" alt="' + esc(photo.alt) + '">' +
      '<figcaption class="photo-credit">Photo: ' + photo.creditHtml +
      (photo.note ? '<span class="me-imgnote">' + esc(photo.note) + '</span>' : '') +
      '</figcaption></figure></span>';
  }

  function meName(e, id) {
    var photo = e.image ? {
      src: e.image, w: e.image_w, h: e.image_h, alt: e.alt,
      creditHtml: meCreditMeta(e.credit), note: e.image_note
    } : null;
    return mePopoverHtml(id, e.name_en, e.name_ko, photo);
  }

  var meIndexCache = null;
  var ME_KO_BRANCH_RE = /(본점|\d+호점|명동중앙점|명동점|성수점|성수본점|성수직영점|해운대본점|해운대점|경복궁점|인사동점|종로인사동점|익선점|광장시장점|서울숲점|서울망원본점|노량진본점|노량진점|망원본점|부산역점|남포본점|을지로입구역\s*본점)$/;

  function meMatchIndex() {
    if (meIndexCache) return meIndexCache;
    var areas = (DATA && DATA.must_eat && DATA.must_eat.areas) || [];
    var out = [];
    areas.forEach(function (a) {
      (a.entries || []).forEach(function (e) {
        if (!e.image) return;
        var enHead = String(e.name_en || '').replace(/\([^)]*\)/g, '').split(',')[0].trim();
        var koHead = String(e.name_ko || '').replace(/\([^)]*\)/g, '').trim();
        var enKeys = [];
        var k1 = enHead.toLowerCase().replace(/[^a-z0-9]/g, '');
        if (k1.length >= 5) enKeys.push({ key: k1, word: null });
        var k2 = k1.replace(/^original/, '');
        if (k2.length >= 5 && k2 !== k1) enKeys.push({ key: k2, word: null });
        var words = enHead.split(/\s+/);
        if (words.length >= 2 && /^(seongsu|myeongdong|seochon|nampo|haeundae|noryangjin)$/i.test(words[words.length - 1])) {
          var prefix = words.slice(0, -1).join(' ');
          var k3 = prefix.toLowerCase().replace(/[^a-z0-9]/g, '');
          if (k3.length >= 5 && k3 !== k1) enKeys.push({ key: k3, word: prefix });
        }
        var koKeys = [];
        var kk1 = koHead.replace(/[^가-힣0-9]/g, '');
        if (kk1.length >= 3) koKeys.push(kk1);
        var kk2 = koHead.replace(ME_KO_BRANCH_RE, '').trim().replace(/[^가-힣0-9]/g, '');
        if (kk2.length >= 3 && kk2 !== kk1) koKeys.push(kk2);
        out.push({ entry: e, enKeys: enKeys, koKeys: koKeys });
      });
    });
    meIndexCache = out;
    return out;
  }

  // Strip trailing alternatives ("· Alts:", "Alts:", " · ", " / ", ", or ", " or ") so previews match only the primary pick.
  function primaryFoodText(text) {
    return String(text || '').split(/\s*(?:[·,;]\s*Alts?:|\(?\bAlts?:)|\s+(?:·|\/|or)\s+|,\s+or\s+/i)[0].trim();
  }

  // Resolve a food photo: stop's own photos[0] in photo_library first, else a conservative match in must_eat.
  function foodPhotoFor(placeText, stop) {
    if (stop && stop.photos && stop.photos.length) {
      var ph = stop.photos[0];
      var p = ph && ph.key && photoLib(ph.key);
      if (p) {
        return {
          src: p.src_800,
          w: p.w_800,
          h: p.h_800,
          alt: p.caption || '',
          creditHtml: meCreditMeta(p),
          note: p.caption || ''
        };
      }
    }
    var primary = primaryFoodText(placeText);
    var navKo = stop && stop.nav && stop.nav.name_ko ? primaryFoodText(stop.nav.name_ko) : '';
    var raw = primary ? (primary + (navKo ? ' ' + navKo : '')) : '';
    if (!raw) return null;
    var normEn = raw.toLowerCase().replace(/\([^)]*\)/g, ' ').replace(/[^a-z0-9]/g, '');
    // Keep Korean substrings inside parentheses too (e.g. "Tosokchon Samgyetang (토속촌삼계탕)")
    var normEnAll = raw.toLowerCase().replace(/[^a-z0-9]/g, '');
    var normKo = raw.replace(/[^가-힣0-9]/g, '');
    var best = null, bestLen = 0;
    meMatchIndex().forEach(function (item) {
      item.koKeys.forEach(function (kk) {
        if (normKo.indexOf(kk) >= 0 && kk.length > bestLen) {
          best = item.entry;
          bestLen = kk.length;
        }
      });
      item.enKeys.forEach(function (ek) {
        var hit = normEn.indexOf(ek.key) >= 0 || normEnAll.indexOf(ek.key) >= 0;
        if (hit && ek.word) {
          var re = new RegExp('\\b' + ek.word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'i');
          hit = re.test(raw);
        }
        if (hit && ek.key.length > bestLen) {
          best = item.entry;
          bestLen = ek.key.length;
        }
      });
    });
    if (!best) return null;
    return {
      src: best.image,
      w: best.image_w,
      h: best.image_h,
      alt: best.alt || best.name_en || '',
      creditHtml: meCreditMeta(best.credit),
      note: best.image_note || ''
    };
  }

  function meCard(e, slug) {
    var id = slug + '-' + e.rank;
    return '' +
      '<article class="me-card ' + (e.highlight ? 'me-hero' : 'me-compact') + '">' +
      '<div class="me-head"><span class="me-rank"><span class="me-sr">Rank </span>' + e.rank + '</span>' +
      '<h3 class="me-title">' + meName(e, id) + '</h3>' +
      (e.category ? '<span class="badge badge-neutral me-cat">' + esc(e.category) + '</span>' : '') + '</div>' +
      '<ul class="me-dishes">' + ((e.dishes || []).length ? e.dishes.map(meDish).join('') :
        '<li class="me-dish"><span class="me-price me-muted">price not listed</span></li>') + '</ul>' +
      '<ul class="me-ratings">' + (e.ratings || []).map(meRating).join('') + '</ul>' +
      '<div class="me-procon">' + meList('pros', '👍 Pros', e.pros) + meList('cons', '👎 Cons', e.cons) + '</div>' +
      (e.tips ? '<p class="me-tips">' + esc(e.tips) + '</p>' : '') +
      meSources(e.review_sources) +
      foodMapHtml('me-' + slug + '-' + e.rank, e.geo ? [{
        name: e.name_en,
        name_ko: e.name_ko,
        lat: e.geo.lat,
        lng: e.geo.lng,
        precision: e.geo.precision,
        role: 'primary'
      }] : [], e.geo ? stayRefForCoords(e.geo.lat, e.geo.lng, slug) : null) +
      '</article>';
  }

  // Open groups survive render() (hashchange, theme toggle): slug -> true, kept up to date by the 'toggle' listener below.
  var meOpen = null;

  // Today's area: the itinerary slot (times in the itinerary_days text) happening now or next; else the first area for today; else the first area.
  function meDefaultOpen(areas) {
    var t = todayDay(), now = kstParts(nowKST()).minutes, first = null, best = null, bestStart = Infinity, open = {};
    areas.forEach(function (a) {
      if (!t) return;
      if (!first && a.days.indexOf(t.day) >= 0) first = a;
      a.itinerary_days.forEach(function (s) {
        var d = /^Days? (\d+)(?:[–-](\d+))?/.exec(s), re = /(\d{1,2}):(\d{2})(?:[–-](\d{1,2}):(\d{2}))?/g, x;
        if (!d || t.day < +d[1] || t.day > +(d[2] || d[1])) return;
        while ((x = re.exec(s))) {
          var st = +x[1] * 60 + +x[2], en = x[3] ? +x[3] * 60 + +x[4] : st + 60;
          if (now < en && st < bestStart) { bestStart = st; best = a; }
        }
      });
    });
    open[(best || first || areas[0]).slug] = true;
    return open;
  }

  function renderMustEat() {
    var me = DATA.must_eat;
    if (!me || !me.areas || !me.areas.length) return '';
    if (!meOpen) meOpen = meDefaultOpen(me.areas);
    var chips = me.areas.map(function (a) {
      return '<button type="button" class="chip me-chip" data-action="me-jump" data-slug="' + esc(a.slug) + '" aria-controls="me-area-' + esc(a.slug) +
        '" aria-expanded="' + !!meOpen[a.slug] + '">' + esc(a.area) + '</button>';
    }).join('');
    var groups = me.areas.map(function (a) {
      var list = a.entries.slice().sort(function (x, y) { return x.rank - y.rank; });
      var heroes = list.filter(function (e) { return e.highlight; }), rest = list.filter(function (e) { return !e.highlight; });
      return '<details class="me-area" id="me-area-' + esc(a.slug) + '" data-slug="' + esc(a.slug) + '"' + (meOpen[a.slug] ? ' open' : '') + '>' +
        '<summary><span class="me-sum"><span class="me-aname">' + esc(a.area) + '</span>' +
        '<span class="me-count">' + list.length + ' places</span>' +
        '<span class="me-days">' + a.itinerary_days.map(function (d) { return '<span>' + esc(d) + '</span>'; }).join('') + '</span></span></summary>' +
        (a.note ? '<p class="note me-areanote">' + esc(a.note) + '</p>' : '') +
        '<div class="me-heroes">' + heroes.map(function (e) { return meCard(e, a.slug); }).join('') + '</div>' +
        '<div class="me-grid">' + rest.map(function (e) { return meCard(e, a.slug); }).join('') + '</div></details>';
    }).join('');
    return '' +
      '<section class="card sec me-section" id="must-eat">' +
      '<div class="sec-chars" aria-hidden="true"><img src="img/chiikawa.png" alt=""><img src="img/hachiware.png" alt=""></div>' +
      '<h2>' + esc(me.title) + '</h2>' +
      (me.notes || []).map(function (t) { return '<p class="note">' + esc(t) + '</p>'; }).join('') +
      '<nav class="me-chips" aria-label="Must-eat areas">' + chips + '</nav>' +
      groups +
      '<p class="note me-fx">Prices ' + esc(me.fx) + '</p>' +
      '</section>';
  }

  function renderFlights() {
    var fl = DATA.flights;
    if (!fl) return '';
    var opts = (fl.options || []).map(function (o) {
      var link = o.link ? '<a class="extlink" href="' + esc(o.link) + '" target="_blank" rel="noopener">Check flights ↗</a>' : '';
      var title = (o.option === 'Booked' || !o.option) ?
        ('<b>' + esc(o.airline) + '</b>') :
        ('<b>Option ' + esc(o.option) + ': ' + esc(o.airline) + '</b>');
      var badge = o.booking_status ? (' ' + badgeHtml(o.booking_status)) : '';
      return '' +
        '<div class="opt">' +
        '<div class="row" style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between;">' +
        title + badge +
        '</div>' +
        '<span class="note">' + esc(o.type || '') + (o.flight_numbers ? ' · ' + esc(o.flight_numbers) : '') + '</span>' +
        '<div class="kvs">' +
        '<div><span>Outbound</span>' + esc(o.outbound && (o.outbound.dep + ' → ' + o.outbound.arr) || 'TBD') + '</div>' +
        '<div><span>Return</span>' + esc(o.return && (o.return.dep + ' → ' + o.return.arr) || 'TBD') + '</div>' +
        '<div><span>Total for 2</span>' + esc(o.total_for_2 || 'TBD') + '</div>' +
        '<div><span>Per person</span>' + esc(o.per_person || 'TBD') + '</div>' +
        '</div>' +
        '<span class="note">Included: ' + esc(o.included || 'TBD') + '</span>' +
        (o.note ? '<span class="note">' + esc(o.note) + '</span>' : '') +
        link +
        '</div>';
    }).join('');
    return '' +
      '<section class="card sec">' +
      '<div class="row" style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between;">' +
      '<h2 style="margin:0;">Flights</h2>' + badgeHtml(fl.booking_status) +
      '</div>' +
      '<div class="subcard">' +
      '<span class="note">Airline decision: ' + esc(fl.airline_decision || 'TBD') + (fl.budget_cap ? ' · Budget cap: ' + esc(fl.budget_cap) : '') + '</span>' +
      '<div class="optlist">' + (opts || emptyState('No flight options yet', 'Flight search results will show up here.', 0)) + '</div>' +
      '<span class="note">' + esc(fl.source || '') + '</span>' +
      '</div>' +
      '</section>';
  }

  function renderStayCard(title, leg) {
    if (!leg) return '';
    var dates = '';
    if (leg.check_in && leg.check_out) {
      dates = fmtDateLong(leg.check_in.slice(0, 10)) + ' – ' + fmtDateLong(leg.check_out.slice(0, 10)) + ' (' + (leg.nights || 3) + ' nights)';
    }
    var times = [];
    if (leg.check_in && leg.check_in.length > 10) times.push('Check-in: ' + leg.check_in.slice(11));
    if (leg.check_out && leg.check_out.length > 10) times.push('Check-out: ' + leg.check_out.slice(11));

    var kvs = [];
    if (dates) kvs.push('<div><span>Dates</span>' + esc(dates) + '</div>');
    if (times.length) kvs.push('<div><span>Times</span>' + esc(times.join(', ')) + '</div>');
    if (leg.station) kvs.push('<div><span>Nearest station</span>' + esc(leg.station) + '</div>');
    if (leg.provisional_transport_hub) kvs.push('<div><span>Transport hub</span>' + esc(leg.provisional_transport_hub) + '</div>');
    if (leg.requirements) kvs.push('<div><span>Requirements</span>' + esc(leg.requirements) + '</div>');

    return '' +
      '<div class="subcard">' +
      '<div class="row" style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between;">' +
      '<h3 style="margin:0;">' + esc(title) + '</h3>' + badgeHtml(leg.booking_status || leg.decision) +
      '</div>' +
      '<div class="hotelcard">' +
      '<div class="row" style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between;">' +
      '<b>' + esc(leg.name) + '</b>' +
      '</div>' +
      (leg.area && leg.area !== leg.name ? '<span class="note">' + esc(leg.area) + '</span>' : '') +
      '<div class="kvs">' + kvs.join('') + '</div>' +
      (leg.station_note ? '<span class="note">🚇 ' + esc(leg.station_note) + '</span>' : '') +
      (leg.note ? '<span class="note">' + esc(leg.note) + '</span>' : '') +
      '</div>' +
      '</div>';
  }

  function renderAreaRecommendations(recs) {
    if (!recs || !recs.length) return '';
    var items = recs.map(function (r) {
      if (r.recommendation) {
        return '<div class="opt" style="border-style:solid;"><b>💡 Recommendation</b><p style="margin:4px 0 0;">' + esc(r.recommendation) + '</p></div>';
      }
      return '' +
        '<div class="opt">' +
        '<b>' + esc(r.area) + '</b>' +
        '<div class="kvs">' +
        '<div><span>Pros</span>' + esc(r.pros) + '</div>' +
        '<div><span>Cons</span>' + esc(r.cons) + '</div>' +
        '<div><span>Fit</span>' + esc(r.fit) + '</div>' +
        '</div>' +
        '</div>';
    }).join('');
    return '' +
      '<div class="subcard">' +
      '<h3 style="margin:0;">Last-leg area (chosen / considered)</h3>' +
      '<div class="optlist">' + items + '</div>' +
      '</div>';
  }

  function renderHotelGroup(label, g) {
    if (!g) return '';
    var shortlist = (g.shortlist || []);
    var cards = shortlist.length ? shortlist.map(function (h) {
      var link = h.link ? '<a class="extlink" href="' + esc(h.link) + '" target="_blank" rel="noopener">Hotel page ↗</a>' : '';
      return '' +
        '<div class="hotelcard">' +
        '<div class="row" style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between;">' +
        '<b>' + esc(h.name) + '</b>' + badgeHtml(h.booking_status) +
        '</div>' +
        '<span class="note">' + esc(h.area || '') + ' · ' + esc(h.stars_room || '') + '</span>' +
        '<div class="kvs">' +
        '<div><span>Per person / night</span>' + esc(h.pp_per_night || 'TBD') + '</div>' +
        '<div><span>Room / night</span>' + esc(h.room_per_night || 'TBD') + '</div>' +
        '<div><span>Whole stay (room)</span>' + esc(h.whole_stay_room || 'TBD') + '</div>' +
        '</div>' +
        (h.note ? '<span class="note">' + esc(h.note) + '</span>' : '') +
        link +
        '</div>';
    }).join('') : emptyState('No hotel shortlist yet', 'Hotel options for ' + label + ' will show up here.', 2);
    return '' +
      '<div class="subcard">' +
      '<div class="row" style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between;">' +
      '<h3 style="margin:0;">' + esc(label) + '</h3>' + badgeHtml(g.decision) +
      '</div>' +
      '<span class="note">Provisional base: ' + esc(g.provisional_base || 'TBD') + ' · ' + esc(g.nights || '?') + ' nights (' +
      (g.check_in ? fmtDateLong(g.check_in) : '?') + ' – ' + (g.check_out ? fmtDateLong(g.check_out) : '?') + ')</span>' +
      '<div class="optlist">' + cards + '</div>' +
      '</div>';
  }

  function renderHotels() {
    var h = DATA.hotels;
    if (!h) return '';
    if (h.seoul_first_leg) {
      var recs = (DATA.overview && DATA.overview.last_leg_area_recommendations) || [];
      return '' +
        '<section class="card sec">' +
        '<div class="row" style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between;">' +
        '<h2 style="margin:0;">Stays</h2>' + badgeHtml(h.booking_status) +
        '</div>' +
        '<span class="note">' + esc(h.price_basis || '') + '</span>' +
        renderStayCard('Leg 1: Seoul (13–16 Dec · 3 nights)', h.seoul_first_leg) +
        renderStayCard('Leg 2: Busan (16–19 Dec · 3 nights)', h.busan) +
        renderStayCard('Leg 3: Seoul (19–22 Dec · 3 nights)', h.seoul_last_leg) +
        renderAreaRecommendations(recs) +
        (h.shortlist_archived && h.shortlist_archived.note ? '<span class="note">' + esc(h.shortlist_archived.note) + '</span>' : '') +
        '</section>';
    }
    return '' +
      '<section class="card sec">' +
      '<div class="row" style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between;">' +
      '<h2 style="margin:0;">Hotels</h2>' + badgeHtml(h.booking_status) +
      '</div>' +
      '<span class="note">' + esc(h.price_basis || '') + '</span>' +
      renderHotelGroup('Seoul', h.seoul) +
      renderHotelGroup('Busan', h.busan) +
      (h.links_note ? '<span class="note">' + esc(h.links_note) + '</span>' : '') +
      '</section>';
  }

  // ---------- overview: all places ----------
  function googleRouteUrl(pins) {
    if (!pins || !pins.length) return '';
    var valid = pins.filter(function (p) { return p.lat != null && p.lng != null; });
    if (!valid.length) return '';
    if (valid.length === 1) {
      return 'https://www.google.com/maps/search/?api=1&query=' + valid[0].lat + ',' + valid[0].lng;
    }
    return 'https://www.google.com/maps/dir/' + valid.map(function (p) {
      return p.lat + ',' + p.lng;
    }).join('/');
  }

  function renderAllPlaces() {
    var ap = DATA.overview && DATA.overview.all_places;
    if (!ap) return '';
    var seoul = ap.seoul, busan = ap.busan;
    var seoulUrl = seoul ? googleRouteUrl(seoul.pins) : '';
    var busanUrl = busan ? googleRouteUrl(busan.pins) : '';
    var seoulLink = seoulUrl ?
      '<div class="maplink-row"><a class="btn" href="' + esc(seoulUrl) + '" target="_blank" rel="noopener">🗺️ Open Seoul route in Google Maps ↗</a></div>' : '';
    var busanLink = busanUrl ?
      '<div class="maplink-row"><a class="btn" href="' + esc(busanUrl) + '" target="_blank" rel="noopener">🗺️ Open Busan route in Google Maps ↗</a></div>' : '';
    return '' +
      '<section class="card sec">' +
      '<h2>🗺️ All places</h2>' +
      '<div class="placesblock">' +
      '<h3>Seoul</h3>' +
      (seoul.note ? '<p class="note">' + esc(seoul.note) + '</p>' : '') +
      seoulLink +
      renderPinList(seoul.pins, 'seoul') +
      '</div>' +
      '<div class="placesblock">' +
      '<h3>Busan</h3>' +
      (busan.note ? '<p class="note">' + esc(busan.note) + '</p>' : '') +
      busanLink +
      renderPinList(busan.pins, 'busan') +
      '</div>' +
      '</section>';
  }

  // ---------- overview: day-map board ----------
  function renderBoard() {
    var rate = DATA.meta.exchange_rate.krw_per_sgd;
    var typeCounts = {};
    DATA.days.forEach(function (d) {
      d.stops.forEach(function (s) { typeCounts[s.type] = (typeCounts[s.type] || 0) + 1; });
    });
    var chipTypes = Object.keys(typeCounts);
    var chips = chipTypes.map(function (t) {
      var info = typeInfo(t);
      return '<button class="chip ' + info.cls + '" type="button" aria-pressed="' + (state.filter === t) + '" data-action="set-filter" data-filter="' + t + '">' +
        esc(info.label) + '<span class="cnt">' + typeCounts[t] + '</span></button>';
    }).join('');

    var allSum = sumCost(DATA.days.reduce(function (a, d) { return a.concat(d.stops); }, []));
    var totalText = costRangeText(allSum, rate);

    var cols = DATA.days.map(function (d) {
      var stopsHtml = d.stops.map(function (s, i) {
        var info = typeInfo(s.type);
        var dim = (state.filter !== 'all' && state.filter !== s.type) ? ' dim' : '';
        var conn = i > 0 ? '<span class="cconn" aria-hidden="true"></span>' : '';
        var boardPhoto = s.type === 'meal' ? foodPhotoFor(s.place, s) : null;
        var csNameHtml = boardPhoto ? mePopoverHtml('board-' + d.id + '-' + i, s.place, null, boardPhoto) : esc(s.place);
        return '' +
          conn +
          '<div class="cstop' + dim + '">' +
          '<span class="node ' + info.cls + '" aria-hidden="true">' + (s.emoji || '') + '</span>' +
          '<span class="csname">' + csNameHtml + '</span>' +
          '<span class="csmeta"><b>' + esc(s.time || '') + '</b></span>' +
          (s.cost_text ? '<span class="csmeta">' + esc(s.cost_text) + '</span>' : '') +
          '<span class="tag ' + info.cls + '">' + esc(info.label) + '</span>' +
          '</div>';
      }).join('');
      return '' +
        '<div class="col">' +
        '<a class="dayh" href="#' + d.id + '" aria-label="Open Day ' + d.day + '">' +
        '<span class="slot slot-day"><img class="charimg" src="img/' + charFor(d.day) + '" alt=""></span>' +
        '<span class="dayno">Day ' + d.day + '</span>' +
        '<span class="dtitle">' + esc(d.title) + '</span>' +
        '<span class="ddate">' + esc(d.date_label) + '</span>' +
        '<span class="city-chip">' + esc(d.city) + '</span>' +
        '</a>' +
        '<div class="colstops">' + stopsHtml + '</div>' +
        '</div>';
    }).join('');

    return '' +
      '<section class="card sec">' +
      '<h2>⭐ Seoul to Busan: your ' + DATA.days.length + '-day food, shopping &amp; sightseeing map ⭐</h2>' +
      '<div class="toolrow">' +
      '<div class="chips" role="group" aria-label="Highlight a group">' +
      '<button class="chip" type="button" aria-pressed="' + (state.filter === 'all') + '" data-action="set-filter" data-filter="all">All groups</button>' +
      chips +
      '</div>' +
      (totalText ? '<span class="total">Est. ' + totalText + ' · excludes flights &amp; stays, estimate</span>' : '') +
      '</div>' +
      '<span class="swipe">Swipe sideways to see all ' + DATA.days.length + ' days. Tap a day header to open it.</span>' +
      '<div class="board">' + cols + '</div>' +
      '</section>';
  }

  // ---------- overview: phrases + emergency ----------
  function renderPhrases() {
    var phrases = DATA.phrases || [];
    var cats = phrases.length ? phrases.map(function (cat) {
      var items = (cat.items || []).length ? cat.items.map(function (p) {
        return '<div class="phrase"><span class="ko">' + esc(p.korean) + '</span><span class="say">' + esc(p.say) + '</span><span class="en">' + esc(p.english) + '</span></div>';
      }).join('') : emptyState('No phrases yet', 'Phrases for ' + cat.category + ' will show up here.', 4);
      return '<div class="phrasecat"><h3>' + (cat.emoji ? cat.emoji + ' ' : '') + esc(cat.category) + '</h3><div class="phraselist">' + items + '</div></div>';
    }).join('') : emptyState('No phrases yet', 'Useful Korean phrases will show up here.', 4);

    var em = DATA.emergency_numbers || {};
    var emItems = Object.keys(em).map(function (key) {
      var label = key.replace(/_/g, ' ').replace(/\b\w/g, function (c) { return c.toUpperCase(); });
      return '<div class="emitem"><a href="tel:' + esc(em[key]) + '">' + esc(em[key]) + '</a><span>' + esc(label) + '</span></div>';
    }).join('');

    return '' +
      '<section class="card sec">' +
      '<h2>🗣️ Phrases &amp; emergency numbers</h2>' +
      '<div class="phrasegrid">' + cats + '</div>' +
      '<h3>Emergency numbers</h3>' +
      '<div class="emlist">' + (emItems || emptyState('No emergency numbers yet', 'Emergency contact numbers will show up here.', 5)) + '</div>' +
      '</section>';
  }

  // ---------- overview: Right now quick panel ----------
  function inKorea(lat, lng) {
    return lat >= 33 && lat <= 39 && lng >= 124 && lng <= 132;
  }

    function haversineKm(lat1, lng1, lat2, lng2) {
    var R = 6371;
    var toRad = Math.PI / 180;
    var dLat = (lat2 - lat1) * toRad;
    var dLng = (lng2 - lng1) * toRad;
    var a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) *
      Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  // ---------- collapsible lazy food maps (Leaflet + inline-SVG offline fallback) ----------
  var fmapSpecs = Object.create(null);
  var fmapActive = Object.create(null);
  var leafletPromise = null;

  function ensureLeaflet() {
    if (window.L && typeof window.L.map === 'function') return Promise.resolve(window.L);
    if (leafletPromise) return leafletPromise;
    leafletPromise = new Promise(function (resolve) {
      if (!document.querySelector('link[data-leaflet-css]')) {
        var link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = 'vendor/leaflet/leaflet.css';
        link.setAttribute('data-leaflet-css', '1');
        document.head.appendChild(link);
      }
      var s = document.createElement('script');
      s.src = 'vendor/leaflet/leaflet.js';
      s.async = true;
      s.setAttribute('data-leaflet-js', '1');
      s.onload = function () {
        resolve(window.L && typeof window.L.map === 'function' ? window.L : null);
      };
      s.onerror = function () {
        leafletPromise = null;
        resolve(null);
      };
      document.head.appendChild(s);
    });
    return leafletPromise;
  }

  function compass8(lat1, lng1, lat2, lng2) {
    var toRad = Math.PI / 180;
    var dLng = (lng2 - lng1) * toRad;
    var y = Math.sin(dLng) * Math.cos(lat2 * toRad);
    var x = Math.cos(lat1 * toRad) * Math.sin(lat2 * toRad) -
      Math.sin(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.cos(dLng);
    var brng = ((Math.atan2(y, x) * 180 / Math.PI) + 360) % 360;
    return ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(brng / 45) % 8];
  }

  function stayRefForDay(dayNum) {
    var meta = dayNum <= 3 ? AREA_META.seochon : (dayNum <= 6 ? AREA_META.yeongdo : AREA_META.myeongdong);
    var label = dayNum <= 3 ? 'Seochon stay area' : (dayNum <= 6 ? 'Yeongdo stay area' : 'Myeongdong stay area');
    return { lat: meta.lat, lng: meta.lng, label: label };
  }

  function stayRefForCoords(lat, lng, slug) {
    var isBusan = (AREA_META[slug] && AREA_META[slug].lat < 36) || lat < 36;
    if (isBusan) {
      return { lat: AREA_META.yeongdo.lat, lng: AREA_META.yeongdo.lng, label: 'Yeongdo stay area' };
    }
    var dSeochon = haversineKm(lat, lng, AREA_META.seochon.lat, AREA_META.seochon.lng);
    var dMyeongdong = haversineKm(lat, lng, AREA_META.myeongdong.lat, AREA_META.myeongdong.lng);
    return dSeochon <= dMyeongdong
      ? { lat: AREA_META.seochon.lat, lng: AREA_META.seochon.lng, label: 'Seochon stay area' }
      : { lat: AREA_META.myeongdong.lat, lng: AREA_META.myeongdong.lng, label: 'Myeongdong stay area' };
  }

  function eatNearbyRef(slug, lat, lng) {
    if (rnState.gpsKorea && rnState.gpsKorea.lat != null && rnState.gpsKorea.lng != null) {
      return { lat: rnState.gpsKorea.lat, lng: rnState.gpsKorea.lng, label: '📍 You are here', isGps: true };
    }
    return stayRefForCoords(lat, lng, slug);
  }

  function selectStopGeoPins(geo) {
    if (!geo || !geo.length) return [];
    var kept = geo.filter(function (g) {
      return g && g.lat != null && g.lng != null && (g.role === 'primary' || g.precision === 'exact');
    });
    if (!kept.length) kept = [geo[0]];
    var hasExact = kept.some(function (g) { return g.precision === 'exact'; });
    if (!hasExact) {
      var first = kept.find(function (g) { return g.role === 'primary'; }) || kept[0];
      return [{ name: first.name, name_ko: first.name_ko, lat: first.lat, lng: first.lng, precision: 'area', role: 'primary' }];
    }
    var out = [];
    var areaBuckets = Object.create(null);
    kept.forEach(function (g) {
      if (g.precision === 'exact') {
        out.push({ name: g.name, name_ko: g.name_ko, lat: g.lat, lng: g.lng, precision: 'exact', role: g.role });
      } else {
        var key = g.lat.toFixed(5) + ',' + g.lng.toFixed(5);
        if (!areaBuckets[key]) {
          areaBuckets[key] = { name: g.name, name_ko: g.name_ko, lat: g.lat, lng: g.lng, precision: 'area', role: 'primary' };
          out.push(areaBuckets[key]);
        } else if (areaBuckets[key].name.indexOf(g.name) < 0) {
          areaBuckets[key].name += ' / ' + g.name;
        }
      }
    });
    return out;
  }

  function primaryTargetPin(pins, ref) {
    var pool = pins.filter(function (p) { return p.role === 'primary' && p.precision === 'exact'; });
    if (!pool.length) pool = pins.filter(function (p) { return p.role === 'primary'; });
    if (!pool.length) pool = pins;
    var best = pool[0], bestD = Infinity;
    pool.forEach(function (p) {
      var d = haversineKm(ref.lat, ref.lng, p.lat, p.lng);
      if (d < bestD) { bestD = d; best = p; }
    });
    return best;
  }

  function fmapPinLabel(p) {
    return p.precision === 'area' ? (p.name + ' (area centre)') : p.name;
  }

  function shortSvgLabel(text, maxLen) {
    var s = String(text || '').replace(/\s*\([^)]*[가-힣]+[^)]*\)\s*/g, ' ').replace(/\s+/g, ' ').trim();
    if (!s) s = String(text || '');
    if (s.length <= maxLen) return s;
    return s.slice(0, maxLen - 1) + '…';
  }

  function fmapDistanceText(pin, ref) {
    var km = haversineKm(ref.lat, ref.lng, pin.lat, pin.lng);
    var areaTag = pin.precision === 'area' ? ' (area centre)' : '';
    if (km < 0.03) {
      return (ref.isGps ? 'at your location' : 'at the stay-area centre') + areaTag;
    }
    var dir = compass8(ref.lat, ref.lng, pin.lat, pin.lng);
    var dist = km < 0.1 ? '<0.1 km' : (km < 1 ? ('~' + (Math.round(km * 100) * 10) + ' m') : ('~' + km.toFixed(1) + ' km'));
    return dist + ' ' + dir + ' of ' + ref.label + areaTag;
  }

  function fmapReadoutHtml(id, pins, ref, activeMode) {
    var shown = pins.slice(0, 3);
    var lines = shown.map(function (p) {
      var prefix = pins.length > 1 ? ('<b>' + esc(p.name) + ':</b> ') : '';
      return '<div class="fmap-ro-line">' + prefix + esc(fmapDistanceText(p, ref)) + '</div>';
    }).join('');
    var more = pins.length > 3 ? ('<div class="fmap-ro-more">+' + (pins.length - 3) + ' more</div>') : '';
    var nextMode = activeMode === 'svg' ? 'leaflet' : 'svg';
    var switchLabel = activeMode === 'svg' ? 'Tile map' : 'Simple map';
    var switchBtn = navigator.onLine
      ? '<button type="button" class="fmap-mode-btn" data-action="fmap-mode" data-fmap-id="' + esc(id) + '" data-mode="' + nextMode + '">' + switchLabel + '</button>'
      : '';
    return '<div class="fmap-readout"><div class="fmap-ro-lines">' + lines + more + '</div>' + switchBtn + '</div>';
  }

  function foodMapHtml(fmapId, pins, ref) {
    if (!pins || !pins.length || !ref) return '';
    fmapSpecs[fmapId] = { pins: pins, ref: ref };
    return '' +
      '<div class="fmap-wrap" data-fmap-id="' + esc(fmapId) + '">' +
      '<button type="button" class="fmap-toggle" data-action="toggle-fmap" data-fmap-id="' + esc(fmapId) + '"' +
      ' aria-expanded="false" aria-controls="fmap-panel-' + esc(fmapId) + '">' +
      '<span class="fmap-toggle-pill">🗺️ Show map</span>' +
      '</button>' +
      '<div class="fmap-panel" id="fmap-panel-' + esc(fmapId) + '" hidden></div>' +
      '</div>';
  }

  function destroyFmap(id) {
    var entry = fmapActive[id];
    if (!entry) return;
    if (entry.timer) clearTimeout(entry.timer);
    if (entry.map) {
      try { entry.map.remove(); } catch (e) { /* already removed */ }
    }
    delete fmapActive[id];
  }

  function destroyMapsIn(rootEl) {
    if (!rootEl) return;
    Object.keys(fmapActive).forEach(function (id) {
      var entry = fmapActive[id];
      if (!entry || !entry.wrap || !entry.wrap.isConnected || rootEl.contains(entry.wrap)) {
        destroyFmap(id);
      }
    });
  }

  function renderSvgMiniMap(id, panel, spec, wrap) {
    destroyFmap(id);
    var pins = spec.pins, ref = spec.ref;
    var target = primaryTargetPin(pins, ref);
    var allPts = [ref].concat(pins);
    var lats = allPts.map(function (p) { return p.lat; });
    var lngs = allPts.map(function (p) { return p.lng; });
    var midLat = (Math.min.apply(null, lats) + Math.max.apply(null, lats)) / 2;
    var midLng = (Math.min.apply(null, lngs) + Math.max.apply(null, lngs)) / 2;
    var cosLat = Math.cos(midLat * Math.PI / 180);

    function toKm(pt) {
      return {
        x: (pt.lng - midLng) * cosLat * 111.32,
        y: -(pt.lat - midLat) * 110.57
      };
    }

    var refK = toKm(ref);
    var pinKs = pins.map(toKm);
    var allKs = [refK].concat(pinKs);
    var xs = allKs.map(function (k) { return k.x; });
    var ys = allKs.map(function (k) { return k.y; });
    var minX = Math.min.apply(null, xs), maxX = Math.max.apply(null, xs);
    var minY = Math.min.apply(null, ys), maxY = Math.max.apply(null, ys);
    var spanX = Math.max(maxX - minX, 0.35);
    var spanY = Math.max(maxY - minY, 0.25);

    var W = 340, H = 204, padX = 58, padT = 30, padB = 34;
    var scale = Math.min((W - padX * 2) / spanX, (H - padT - padB) / spanY);
    var cx = W / 2, cy = padT + (H - padT - padB) / 2;
    var boxMidX = (minX + maxX) / 2, boxMidY = (minY + maxY) / 2;

    function proj(k) {
      return {
        x: Math.round((cx + (k.x - boxMidX) * scale) * 10) / 10,
        y: Math.round((cy + (k.y - boxMidY) * scale) * 10) / 10
      };
    }

    var refP = proj(refK);
    var targetP = proj(toKm(target));

    var barM = 500;
    var choices = [50, 100, 200, 500, 1000, 2000, 5000, 10000];
    for (var ci = 0; ci < choices.length; ci++) {
      var px = (choices[ci] / 1000) * scale;
      if (px >= 34 && px <= 96) { barM = choices[ci]; break; }
      if (px < 34) barM = choices[ci];
    }
    var barPx = Math.max(24, Math.min(110, Math.round((barM / 1000) * scale)));
    var barLabel = barM >= 1000 ? ((barM / 1000) + ' km') : (barM + ' m');

    function labelAnchor(x) {
      if (x < 85) return 'start';
      if (x > W - 85) return 'end';
      return 'middle';
    }

    var dashed = (Math.abs(refP.x - targetP.x) > 1 || Math.abs(refP.y - targetP.y) > 1)
      ? '<line class="fmap-svg-line" x1="' + refP.x + '" y1="' + refP.y + '" x2="' + targetP.x + '" y2="' + targetP.y + '" />'
      : '';

    var placedLabels = [{ x: refP.x, y: refP.y, w: 22 }].concat(pinKs.map(function (k) {
      var pt = proj(k);
      return { x: pt.x, y: pt.y, w: 22 };
    }));
    function placeLabelY(x, prefY) {
      var y = Math.max(16, Math.min(H - 22, prefY));
      for (var t = 0; t < 6; t++) {
        var clash = placedLabels.some(function (pl) {
          return Math.abs(pl.y - y) < 13 && Math.abs(pl.x - x) < (pl.w || 110);
        });
        if (!clash) break;
        y = (y + 14 <= H - 22) ? (y + 14) : Math.max(16, y - 14);
      }
      placedLabels.push({ x: x, y: y, w: 110 });
      return y;
    }

    var refSamePin = pins.some(function (p, idx) {
      var pt = proj(pinKs[idx]);
      return Math.hypot(pt.x - refP.x, pt.y - refP.y) < 12;
    });
    var refY = placeLabelY(refP.x, refSamePin ? (refP.y + 19) : (refP.y > H - 44 ? refP.y - 12 : refP.y + 18));

    var pinEls = pins.map(function (p, idx) {
      var pt = proj(pinKs[idx]);
      var sameAsRef = Math.hypot(pt.x - refP.x, pt.y - refP.y) < 12;
      var prefY = sameAsRef ? (pt.y - 15) : (pt.y < 42 ? pt.y + 17 : pt.y - 12);
      var lbl = shortSvgLabel(p.name, 26) + (p.precision === 'area' ? ' (area centre)' : '');
      var anchor = labelAnchor(pt.x);
      var marker;
      if (p.precision === 'area') {
        marker = '<circle class="fmap-svg-area" cx="' + pt.x + '" cy="' + pt.y + '" r="9" />' +
          '<text class="fmap-svg-approx" x="' + pt.x + '" y="' + (pt.y + 4) + '" text-anchor="middle">≈</text>';
      } else if (p.role === 'backup') {
        marker = '<circle class="fmap-svg-backup" cx="' + pt.x + '" cy="' + pt.y + '" r="5" />';
      } else {
        marker = '<circle class="fmap-svg-primary" cx="' + pt.x + '" cy="' + pt.y + '" r="7" />';
      }
      var showText = p.role === 'primary' || pins.length <= 3;
      var ly = showText ? placeLabelY(pt.x, prefY) : 0;
      var textEl = showText
        ? '<text class="fmap-svg-lbl fmap-svg-lbl-food" x="' + pt.x + '" y="' + ly + '" text-anchor="' + anchor + '">' + esc(lbl) + '</text>'
        : '';
      return '<g><title>' + esc(fmapPinLabel(p)) + '</title>' + marker + textEl + '</g>';
    }).join('');

    var svg = '' +
      '<svg class="fmap-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Relative direction map">' +
      '<rect class="fmap-svg-bg" x="0" y="0" width="' + W + '" height="' + H + '" rx="10" />' +
      '<line class="fmap-svg-grid" x1="0" y1="' + (H / 2) + '" x2="' + W + '" y2="' + (H / 2) + '" />' +
      '<line class="fmap-svg-grid" x1="' + (W / 2) + '" y1="0" x2="' + (W / 2) + '" y2="' + H + '" />' +
      dashed +
      '<g class="fmap-svg-compass" transform="translate(' + (W - 22) + ',22)">' +
      '<circle class="fmap-svg-cring" cx="0" cy="0" r="13" />' +
      '<path class="fmap-svg-carrow" d="M0,-9 L3.5,2 L0,0 L-3.5,2 Z" />' +
      '<text class="fmap-svg-ctext" x="0" y="9" text-anchor="middle">N</text>' +
      '</g>' +
      '<g class="fmap-svg-scale" transform="translate(12,' + (H - 10) + ')">' +
      '<path class="fmap-svg-sbar" d="M0,-4 L0,0 L' + barPx + ',0 L' + barPx + ',-4" />' +
      '<text class="fmap-svg-stext" x="' + (barPx + 6) + '" y="0">' + esc(barLabel) + '</text>' +
      '</g>' +
      '<g><title>' + esc(ref.label) + '</title>' +
      '<circle class="fmap-svg-ref" cx="' + refP.x + '" cy="' + refP.y + '" r="6" />' +
      '<text class="fmap-svg-lbl fmap-svg-lbl-ref" x="' + refP.x + '" y="' + refY + '" text-anchor="' + labelAnchor(refP.x) + '">' + esc(ref.label) + '</text>' +
      '</g>' +
      pinEls +
      '<text class="fmap-svg-badge" x="' + (W - 10) + '" y="' + (H - 10) + '" text-anchor="end">Offline direction map</text>' +
      '</svg>';

    panel.innerHTML = '<div class="fmap-box fmap-box-svg">' + svg + '</div>' + fmapReadoutHtml(id, pins, ref, 'svg');
    fmapActive[id] = { wrap: wrap, mode: 'svg' };
  }

  function openLeafletMap(id, panel, spec, wrap) {
    var pins = spec.pins, ref = spec.ref;
    panel.innerHTML = '<div class="fmap-box fmap-box-loading"><div class="fmap-canvas" id="fmap-canvas-' + esc(id) + '"></div></div>' +
      fmapReadoutHtml(id, pins, ref, 'leaflet');

    ensureLeaflet().then(function (L) {
      if (!panel.isConnected || panel.hidden || !L) {
        if (panel.isConnected && !panel.hidden) renderSvgMiniMap(id, panel, spec, wrap);
        return;
      }
      var canvas = document.getElementById('fmap-canvas-' + id);
      if (!canvas) return;
      var box = canvas.parentElement;
      if (box) box.classList.remove('fmap-box-loading');

      var map = L.map(canvas, {
        scrollWheelZoom: false,
        attributionControl: true,
        zoomControl: true
      });
      if (map.attributionControl) map.attributionControl.setPrefix(false);

      var entry = { map: map, timer: null, wrap: wrap, mode: 'leaflet' };
      fmapActive[id] = entry;

      var tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors',
        maxZoom: 19
      });

      var loadedTiles = 0, errorTiles = 0;
      function fallbackSvg() {
        if (fmapActive[id] !== entry || !panel.isConnected || panel.hidden) return;
        renderSvgMiniMap(id, panel, spec, wrap);
      }
      tiles.on('tileload', function () {
        loadedTiles++;
        if (entry.timer) { clearTimeout(entry.timer); entry.timer = null; }
      });
      tiles.on('tileerror', function () {
        errorTiles++;
        if (loadedTiles === 0 && errorTiles >= 2) fallbackSvg();
      });
      entry.timer = setTimeout(function () {
        if (loadedTiles === 0) fallbackSvg();
      }, 4000);
      tiles.addTo(map);

      var target = primaryTargetPin(pins, ref);
      if (Math.abs(ref.lat - target.lat) > 1e-6 || Math.abs(ref.lng - target.lng) > 1e-6) {
        L.polyline([[ref.lat, ref.lng], [target.lat, target.lng]], {
          color: state.mode === 'dark' ? '#FFD65A' : '#5B4636',
          weight: 2,
          opacity: 0.85,
          dashArray: '6 6'
        }).addTo(map);
      }

      var refOverlap = pins.some(function (p) { return haversineKm(ref.lat, ref.lng, p.lat, p.lng) < 0.03; });
      var refIcon = L.divIcon({
        className: 'fmap-divicon',
        html: '<span class="fmap-pin fmap-pin-ref" aria-hidden="true">' + (ref.isGps ? '📍' : '🏠') + '</span>',
        iconSize: [22, 22],
        iconAnchor: [11, 11]
      });
      L.marker([ref.lat, ref.lng], { icon: refIcon, zIndexOffset: 200 })
        .bindTooltip(esc(ref.label), { permanent: true, direction: refOverlap ? 'bottom' : 'top', offset: [0, refOverlap ? 10 : -10], className: 'fmap-tip fmap-tip-ref' })
        .bindPopup(esc(ref.label))
        .addTo(map);

      pins.forEach(function (p) {
        var lbl = fmapPinLabel(p);
        var cls = p.precision === 'area' ? 'fmap-pin-area' : (p.role === 'backup' ? 'fmap-pin-backup' : 'fmap-pin-primary');
        var inner = p.precision === 'area' ? '≈' : '';
        var sz = p.role === 'backup' && p.precision === 'exact' ? 14 : 20;
        var icon = L.divIcon({
          className: 'fmap-divicon',
          html: '<span class="fmap-pin ' + cls + '" aria-hidden="true">' + inner + '</span>',
          iconSize: [sz, sz],
          iconAnchor: [sz / 2, sz / 2]
        });
        var marker = L.marker([p.lat, p.lng], {
          icon: icon,
          zIndexOffset: p.role === 'primary' ? 300 : 100
        }).bindPopup('<b>' + esc(lbl) + '</b><br>' + esc(fmapDistanceText(p, ref)));
        if (p.role === 'primary' || pins.length <= 2) {
          marker.bindTooltip(esc(lbl), { permanent: true, direction: 'top', offset: [0, -10], className: 'fmap-tip' });
        }
        marker.addTo(map);
      });

      var pts = [[ref.lat, ref.lng]].concat(pins.map(function (p) { return [p.lat, p.lng]; }));
      var bounds = L.latLngBounds(pts);
      var span = Math.max(
        Math.abs(bounds.getNorth() - bounds.getSouth()),
        Math.abs(bounds.getEast() - bounds.getWest())
      );
      if (span < 0.0005) {
        map.setView([ref.lat, ref.lng], 15);
      } else {
        map.fitBounds(bounds, { padding: [36, 36], maxZoom: 16 });
      }
      map.invalidateSize();
      requestAnimationFrame(function () {
        if (fmapActive[id] === entry) map.invalidateSize();
      });
    });
  }

  function openFmap(id, wrap, forcedMode) {
    var spec = fmapSpecs[id];
    var panel = wrap && wrap.querySelector('.fmap-panel');
    if (!spec || !panel) return;
    destroyFmap(id);
    var useSvg = forcedMode === 'svg' || !navigator.onLine;
    if (useSvg) renderSvgMiniMap(id, panel, spec, wrap);
    else openLeafletMap(id, panel, spec, wrap);
  }

  function toggleFmap(btn) {
    var id = btn.getAttribute('data-fmap-id');
    var wrap = btn.closest('.fmap-wrap');
    var panel = wrap && wrap.querySelector('.fmap-panel');
    if (!id || !wrap || !panel) return;
    var isOpen = btn.getAttribute('aria-expanded') === 'true';
    var pill = btn.querySelector('.fmap-toggle-pill');
    if (isOpen) {
      destroyFmap(id);
      panel.hidden = true;
      panel.innerHTML = '';
      btn.setAttribute('aria-expanded', 'false');
      if (pill) pill.textContent = '🗺️ Show map';
    } else {
      btn.setAttribute('aria-expanded', 'true');
      if (pill) pill.textContent = '🗺️ Hide map';
      panel.hidden = false;
      openFmap(id, wrap);
    }
  }

  function nearestAreaByCoords(lat, lng) {
    var areas = (DATA.must_eat && DATA.must_eat.areas) || [];
    var best = null, bestDist = Infinity;
    areas.forEach(function (a) {
      var m = AREA_META[a.slug];
      if (!m) return;
      var d = haversineKm(lat, lng, m.lat, m.lng);
      if (d < bestDist) { bestDist = d; best = a; }
    });
    return best ? { area: best, distKm: bestDist } : null;
  }

  function stopsForDayMode(day, mode) {
    if (mode === 'wet') {
      var wd = wetDayFor(day.id);
      if (wd && wd.stops && wd.stops.length) return wd.stops;
    }
    return day.stops || [];
  }

  function rightNowPlan() {
    var now = nowKST();
    var parts = kstParts(now);
    var iso = parts.iso, minutes = parts.minutes;
    var days = DATA.days || [];
    var firstDate = days[0].date, lastDate = days[days.length - 1].date;

    if (iso < firstDate) {
      var d1 = days[0];
      var m1 = savedDayMode(d1.id);
      var s1 = stopsForDayMode(d1, m1);
      return { status: 'pre', day: d1, mode: m1, current: null, next: s1[0] || null, nextDay: d1, kst: parts };
    }
    if (iso > lastDate) {
      return { status: 'post', day: null, mode: 'normal', current: null, next: null, nextDay: null, kst: parts };
    }

    var idx = days.findIndex(function (d) { return d.date === iso; });
    var day = days[idx];
    var mode = savedDayMode(day.id);
    var stops = stopsForDayMode(day, mode);

    var current = null, next = null, nextDay = day;
    for (var i = 0; i < stops.length; i++) {
      var st = startMinutes(stops[i].time);
      if (st == null) continue;
      if (minutes < st) {
        next = stops[i];
        break;
      }
      var en = endMinutes(stops[i].time);
      var nextSt = (i + 1 < stops.length) ? startMinutes(stops[i + 1].time) : null;
      var effEn = en != null ? en : (nextSt != null ? Math.max(st, nextSt) : st + 60);
      if (minutes < effEn) {
        current = stops[i];
        if (i + 1 < stops.length) {
          next = stops[i + 1];
        } else if (idx + 1 < days.length) {
          nextDay = days[idx + 1];
          next = stopsForDayMode(nextDay, savedDayMode(nextDay.id))[0] || null;
        }
        break;
      }
    }

    if (!current && !next && idx + 1 < days.length) {
      nextDay = days[idx + 1];
      next = stopsForDayMode(nextDay, savedDayMode(nextDay.id))[0] || null;
    }

    return { status: 'in', day: day, mode: mode, current: current, next: next, nextDay: nextDay, kst: parts };
  }

  function areaFromText(text) {
    var t = String(text || '');
    if (/seochon|tongin|gyeongbokgung|gwanghwamun|kyobo|bugak|tosokchon/i.test(t)) return 'seochon';
    if (/anguk|insadong|ikseon|bukchon|changdeokgung|ssamziegil/i.test(t)) return 'anguk-insadong-ikseon';
    if (/gwangjang|cheonggyecheon|dongdaemun|naksan/i.test(t)) return 'gwangjang';
    if (/myeongdong|chungmuro|namsan|shinsegae main|hoehyeon|seoullo|lotte department store myeongdong/i.test(t)) return 'myeongdong';
    if (/seongsu|seoul forest|ramura/i.test(t)) return 'seongsu';
    if (/mangwon|yeonnam|hongdae/i.test(t)) return 'mangwon';
    if (/noryangjin|hyundai seoul|yeouido|yongsan|i'park/i.test(t)) return 'noryangjin';
    if (/busan station|ktx.*busan/i.test(t)) return 'busan-station';
    if (/nampo|jagalchi|biff|gukje|gamcheon|busan tower|gwangbok/i.test(t)) return 'nampo-jagalchi';
    if (/yeongdo|taejongdae|huinnyeoul|arte museum|maritime museum/i.test(t)) return 'yeongdo';
    if (/haeundae|yonggungsa|blueline|centum|bexco|spa land/i.test(t)) return 'haeundae';
    if (/gwangalli|gwangan/i.test(t)) return 'gwangalli';
    return null;
  }

  function fallbackEatArea(plan) {
    var areas = (DATA.must_eat && DATA.must_eat.areas) || [];
    if (!areas.length) return { area: null, reason: '' };
    var refStop = plan.current || plan.next;
    if (refStop && refStop.nav && refStop.nav.lat != null && inKorea(refStop.nav.lat, refStop.nav.lng)) {
      var near = nearestAreaByCoords(refStop.nav.lat, refStop.nav.lng);
      if (near && near.distKm < 15) {
        return { area: near.area, reason: 'Near ' + (AREA_META[near.area.slug] ? AREA_META[near.area.slug].short : near.area.area) + ' stop' };
      }
    }
    var byText = refStop ? areaFromText(refStop.place + ' ' + (refStop.description || '')) : null;
    if (!byText && plan.day) byText = areaFromText(plan.day.area || '');
    if (byText) {
      var hit = areas.find(function (a) { return a.slug === byText; });
      if (hit) return { area: hit, reason: 'Matched to itinerary area' };
    }
    var defSlug = Object.keys(meDefaultOpen(areas))[0];
    var defArea = areas.find(function (a) { return a.slug === defSlug; }) || areas[0];
    return { area: defArea, reason: plan.status === 'in' ? 'Today\'s itinerary area' : 'Day 1 arrival area' };
  }

  function resolveEatArea(plan) {
    var areas = (DATA.must_eat && DATA.must_eat.areas) || [];
    if (rnState.manualArea) {
      var man = areas.find(function (a) { return a.slug === rnState.manualArea; });
      if (man) return { area: man, source: 'manual', note: 'Selected area' };
    }
    if (rnState.gpsStatus === 'ok' && rnState.gpsArea) {
      var gpsA = areas.find(function (a) { return a.slug === rnState.gpsArea; });
      if (gpsA) {
        var dist = rnState.gpsDistKm != null ? ' (~' + rnState.gpsDistKm.toFixed(1) + ' km)' : '';
        return { area: gpsA, source: 'gps', note: 'Nearest to your GPS' + dist };
      }
    }
    var fb = fallbackEatArea(plan);
    return { area: fb.area, source: 'fallback', note: rnState.gpsNote || fb.reason };
  }

  function classifyMustEat(e) {
    var cat = String(e.category || '').toLowerCase();
    var name = (String(e.name_en || '') + ' ' + String(e.name_ko || '')).toLowerCase();
    var dishes = (e.dishes || []).map(function (x) { return String(x.name || ''); }).join(' ').toLowerCase();
    if (/caf[eé]|bakery|dessert|coffee|bingsu|patbingsu|tea\s*house/.test(cat) ||
        (cat !== 'lunchbox' && /\b(caf[eé]|bakery|dessert|coffee|bingsu|patbingsu|tea\s*house)\b/.test(name))) {
      return 'cafe';
    }
    if (/snack|street\s*food|tteokbokki|hotteok|bungeoppang|bindaetteok|gimbap|kimbap|lunchbox|dumpling/.test(cat) ||
        /tteokbokki|hotteok|bungeoppang|bindaetteok|gimbap|kimbap|market-entrance|coin lunchbox|떡볶이|호떡|붕어빵|빈대떡|김밥|분식|만두/.test(name) ||
        /tteokbokki|hotteok|bungeoppang|bindaetteok|gimbap|kimbap|떡볶이|호떡|붕어빵|빈대떡|김밥/.test(dishes)) {
      return 'snack';
    }
    return 'main';
  }

  function rnShortNote(text) {
    var s = String(text || '').trim();
    if (s.length <= 125) return s;
    var cut = s.slice(0, 122);
    var sp = cut.lastIndexOf(' ');
    return (sp > 60 ? cut.slice(0, sp) : cut) + '…';
  }

  function rnStopNavLinks(stop) {
    if (!stop || !stop.nav || !stop.nav.name_ko) return '';
    return '<div class="rn-stop-links">' +
      naverBtn(stop.nav.name_ko, stop.nav, 'Naver') +
      '</div>';
  }

  function rnStopBlock(label, badgeCls, stop, dayLabel) {
    if (!stop) return '';
    var note = rnShortNote(stop.description);
    var stopPhoto = stop.type === 'meal' ? foodPhotoFor(stop.place, stop) : null;
    var stopId = 'rn-' + String(label).toLowerCase().replace(/[^a-z0-9]+/g, '-');
    var placeHtml = stopPhoto ? mePopoverHtml(stopId, stop.place, null, stopPhoto) : esc(stop.place);
    return '' +
      '<div class="rn-stop">' +
      '<div class="rn-stop-head">' +
      '<span class="rn-badge ' + badgeCls + '">' + esc(label) + '</span>' +
      (dayLabel ? '<span class="rn-stop-day">' + esc(dayLabel) + '</span>' : '') +
      (stop.time ? '<span class="rn-stop-time">' + esc(stop.time) + '</span>' : '') +
      '</div>' +
      '<div class="rn-stop-place">' + (stop.emoji ? '<span aria-hidden="true">' + stop.emoji + '</span> ' : '') + placeHtml + '</div>' +
      (note ? '<p class="rn-stop-note">' + esc(note) + '</p>' : '') +
      rnStopNavLinks(stop) +
      '</div>';
  }

  function rnPickPrice(e) {
    var priced = (e.dishes || []).filter(function (d) { return !meNone(d.price_krw) && !meNone(d.price_sgd); });
    if (!priced.length) return 'price not listed';
    var d0 = priced[0];
    return '₩' + meNum(d0.price_krw) + ' · S$' + Number(d0.price_sgd).toFixed(2);
  }

  function rnPickRating(e) {
    var vr = (e.ratings || []).find(function (r) { return !meNone(r.score); });
    if (!vr) return 'not verified';
    var app = String(vr.app || '').split(' (')[0].replace(/ Map$/i, '');
    return app + ' ★ ' + vr.score;
  }

  function renderRightNow() {
    if (!DATA || !DATA.days || !DATA.days.length) return '';
    var plan = rightNowPlan();
    var kstHH = ('0' + Math.floor(plan.kst.minutes / 60)).slice(-2);
    var kstMM = ('0' + (plan.kst.minutes % 60)).slice(-2);
    var clockText = plan.status === 'in'
      ? ('Day ' + plan.day.day + ' · ' + fmtDateLong(plan.day.date) + ' · ' + kstHH + ':' + kstMM + ' KST')
      : (plan.status === 'pre' ? 'Pre-trip · Starts Sun 13 Dec' : 'Post-trip · Wrapped 22 Dec');

    // Card 1: Next stop
    var nextBody = '', modeSwitch = '', openCta = '';
    if (plan.status === 'pre') {
      var d1Href = '#' + plan.day.id + (plan.mode === 'wet' ? '/wet' : '');
      nextBody = '<p class="rn-lead">Starts Sun 13 Dec — First up:</p>' +
        rnStopBlock('First up', 'rn-badge-next', plan.next, 'Day 1');
      openCta = '<a class="btn rn-open-day" href="' + d1Href + '">Open Day 1 →</a>';
    } else if (plan.status === 'post') {
      nextBody = '<p class="rn-empty">Trip wrapped up on Tue 22 Dec — browse your stamps in Checklist or revisit any day above.</p>';
      openCta = '<a class="btn rn-open-day" href="#checklist">Open Checklist →</a>';
    } else {
      var wd = wetDayFor(plan.day.id);
      if (wd) {
        modeSwitch = '' +
          '<div class="rn-modeseg" role="group" aria-label="Day ' + plan.day.day + ' plan mode">' +
          '<button type="button" class="rn-modebtn" data-action="set-rn-daymode" data-day-id="' + esc(plan.day.id) + '" data-daymode="normal" aria-pressed="' + (plan.mode !== 'wet') + '">Normal</button>' +
          '<button type="button" class="rn-modebtn" data-action="set-rn-daymode" data-day-id="' + esc(plan.day.id) + '" data-daymode="wet" aria-pressed="' + (plan.mode === 'wet') + '">☔ Wet</button>' +
          '</div>';
      }
      var nextDayTag = (plan.nextDay && plan.nextDay.id !== plan.day.id) ? ('Day ' + plan.nextDay.day + ' first up') : '';
      if (!plan.current && !plan.next) {
        nextBody = '<p class="rn-empty">All stops done for Day ' + plan.day.day + ' — safe flight home!</p>';
      } else {
        nextBody =
          (plan.current ? rnStopBlock('Now', 'rn-badge-now', plan.current, '') : '') +
          (plan.next ? rnStopBlock('Up next', 'rn-badge-next', plan.next, nextDayTag) : '');
      }
      var dayHref = '#' + plan.day.id + (plan.mode === 'wet' ? '/wet' : '');
      openCta = '<a class="btn rn-open-day" href="' + dayHref + '">Open Day ' + plan.day.day + ' →</a>';
    }

    var nextCard = '' +
      '<div class="rn-card rn-next-card">' +
      '<div class="rn-card-head">' +
      '<h3>🗓️ Next itinerary stop</h3>' +
      modeSwitch +
      '</div>' +
      '<div class="rn-next-body">' + nextBody + '</div>' +
      '<div class="rn-card-foot">' + openCta + '</div>' +
      '</div>';

    // Card 2: Eat nearby
    var eatCard = '';
    var areas = (DATA.must_eat && DATA.must_eat.areas) || [];
    if (areas.length) {
      var res = resolveEatArea(plan);
      var activeArea = res.area || areas[0];
      var meta = AREA_META[activeArea.slug] || { short: activeArea.area, ko: activeArea.area };

      var options = areas.map(function (a) {
        var am = AREA_META[a.slug];
        var label = am ? am.short : a.area;
        return '<option value="' + esc(a.slug) + '"' + (a.slug === activeArea.slug ? ' selected' : '') + '>' + esc(label) + '</option>';
      }).join('');

      var gpsLabel = rnState.gpsStatus === 'loading' ? '⏳ Locating…' : '📍 Use my location';
      var statusCls = rnState.gpsStatus === 'outside' || rnState.gpsStatus === 'denied' || rnState.gpsStatus === 'unavailable' ? ' rn-status-warn' : '';

      var cats = [
        { id: 'all', label: 'All' },
        { id: 'main', label: 'Main meal' },
        { id: 'cafe', label: 'Cafe / dessert' },
        { id: 'snack', label: 'Street food / snack' }
      ];
      var catPills = cats.map(function (c) {
        return '<button type="button" class="chip rn-cat-pill" data-action="rn-cat" data-cat="' + c.id + '" aria-pressed="' + (rnState.cat === c.id) + '">' + esc(c.label) + '</button>';
      }).join('');

      var sorted = (activeArea.entries || []).slice().sort(function (x, y) { return x.rank - y.rank; });
      var filtered = rnState.cat === 'all' ? sorted : sorted.filter(function (e) { return classifyMustEat(e) === rnState.cat; });
      var picks = filtered.slice(0, 3);

      var picksHtml = picks.length ? picks.map(function (e) {
        var q = (e.name_ko || e.name_en) + ' ' + meta.ko;
        var price = rnPickPrice(e);
        var rating = rnPickRating(e);
        var rnMapHtml = e.geo ? foodMapHtml('rn-' + activeArea.slug + '-' + e.rank, [{
          name: e.name_en,
          name_ko: e.name_ko,
          lat: e.geo.lat,
          lng: e.geo.lng,
          precision: e.geo.precision,
          role: 'primary'
        }], eatNearbyRef(activeArea.slug, e.geo.lat, e.geo.lng)) : '';
        return '' +
          '<li class="rn-pick">' +
          '<span class="rn-pick-rank">' + e.rank + '</span>' +
          '<div class="rn-pick-main">' +
          '<div class="rn-pick-names">' + meName(e, 'rn-' + activeArea.slug + '-' + e.rank) + '</div>' +
          '<div class="rn-pick-meta"><span>' + esc(price) + '</span> · <span>' + esc(rating) + '</span></div>' +
          '</div>' +
          '<div class="rn-pick-links">' +
          naverBtn(q, null, 'Naver', e.naver_url) +
          '</div>' +
          rnMapHtml +
          '</li>';
      }).join('') : '<li class="rn-empty">No ' + esc(cats.find(function (c) { return c.id === rnState.cat; }).label) + ' picks in ' + esc(meta.short) + ' — try All.</li>';

      // Convenience store shortcut (Addition B)
      var convNaver, convApp = '';
      if (rnState.gpsKorea) {
        var g = rnState.gpsKorea;
        convNaver = 'https://map.naver.com/p/search/' + encodeURIComponent('편의점') + '?c=15.00,' + g.lng.toFixed(5) + ',' + g.lat.toFixed(5) + ',0,dh';
        convApp = ' data-app="' + esc('nmap://search?query=' + encodeURIComponent('편의점') + '&lat=' + g.lat + '&lng=' + g.lng + '&appname=' + APP_NAME) + '"';
      } else {
        convNaver = naverWebUrl('편의점 ' + meta.ko);
      }

      eatCard = '' +
        '<div class="rn-card rn-eat-card">' +
        '<div class="rn-card-head">' +
        '<h3>🍜 What to eat nearby</h3>' +
        '</div>' +
        '<div class="rn-eat-controls">' +
        '<button type="button" class="btn rn-gps-btn" data-action="rn-gps"' + (rnState.gpsStatus === 'loading' ? ' disabled' : '') + '>' + gpsLabel + '</button>' +
        '<div class="rn-select-wrap"><label class="me-sr" for="rn-area-select">Area</label>' +
        '<select id="rn-area-select" class="rn-select" aria-label="Neighbourhood area">' + options + '</select></div>' +
        '</div>' +
        (res.note ? '<p class="rn-gps-status' + statusCls + '">' + esc(res.note) + '</p>' : '') +
        '<div class="chips rn-cat-pills" role="group" aria-label="Food category">' + catPills + '</div>' +
        '<ul class="rn-picks">' + picksHtml + '</ul>' +
        '<div class="rn-conv-row">' +
        '<span class="rn-conv-label">🏪 Nearest convenience store <small>(CU · GS25 · 7-Eleven)</small></span>' +
        '<div class="rn-conv-links">' +
        '<a class="navbtn nb-naver" href="' + esc(convNaver) + '" target="_blank" rel="noopener" data-action="open-naver"' + convApp + '>Naver</a>' +
        '</div>' +
        '</div>' +
        '<div class="rn-card-foot">' +
        '<a class="btn rn-see-all" href="#overview/food" data-action="rn-see-all" data-slug="' + esc(activeArea.slug) + '">See all in ' + esc(meta.short) + ' →</a>' +
        '</div>' +
        '</div>';
    }

    return '' +
      '<section class="card sec rn-panel" id="right-now" aria-label="Right now">' +
      '<div class="rn-top">' +
      '<h2>⏱️ Right now</h2>' +
      '<span class="rn-clock">' + esc(clockText) + '</span>' +
      '</div>' +
      '<div class="rn-grid">' + nextCard + eatCard + '</div>' +
      '</section>';
  }

  function refreshRightNow() {
    var el = document.getElementById('right-now');
    if (el) {
      destroyMapsIn(el);
      el.outerHTML = renderRightNow();
    }
  }

  function requestRightNowLocation() {
    if (!navigator.geolocation || !navigator.geolocation.getCurrentPosition) {
      rnState.gpsStatus = 'unavailable';
      rnState.gpsNote = 'Location not available on this browser — using itinerary area.';
      refreshRightNow();
      return;
    }
    rnState.gpsStatus = 'loading';
    rnState.gpsNote = 'Checking your location…';
    refreshRightNow();
    navigator.geolocation.getCurrentPosition(
      function (pos) {
        var lat = pos && pos.coords ? pos.coords.latitude : null;
        var lng = pos && pos.coords ? pos.coords.longitude : null;
        if (lat == null || lng == null) {
          rnState.gpsStatus = 'unavailable';
          rnState.gpsNote = 'Could not read coordinates — using itinerary area.';
          refreshRightNow();
          return;
        }
        if (!inKorea(lat, lng)) {
          rnState.gpsStatus = 'outside';
          rnState.gpsKorea = null;
          rnState.gpsArea = null;
          rnState.gpsDistKm = null;
          rnState.gpsNote = 'You appear to be outside Korea — showing itinerary area instead.';
          refreshRightNow();
          return;
        }
        var near = nearestAreaByCoords(lat, lng);
        rnState.gpsStatus = 'ok';
        rnState.gpsKorea = { lat: lat, lng: lng };
        rnState.gpsArea = near ? near.area.slug : null;
        rnState.gpsDistKm = near ? near.distKm : null;
        rnState.manualArea = null;
        rnState.gpsNote = '';
        refreshRightNow();
      },
      function (err) {
        rnState.gpsStatus = (err && err.code === 1) ? 'denied' : 'unavailable';
        rnState.gpsKorea = null;
        rnState.gpsNote = (err && err.code === 1)
          ? 'Location permission denied — using itinerary area.'
          : 'Location unavailable — using itinerary area.';
        refreshRightNow();
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 300000 }
    );
  }

  // ---------- overview page ----------
  function renderOverview() {
    var panels = {
      trip: renderTodayCard() + renderSummary() + renderCaveats(),
      before: renderFirstTimer() + renderPacking(),
      flights: renderFlights() + renderHotels(),
      food: renderMustEat() + renderAllPlaces() + renderBoard(),
      help: renderPhrases() + renderPhotoCredits()
    };
    var tabsHtml = OVERVIEW_TABS.map(function (t) {
      var on = state.subtab === t.id;
      return '<button type="button" class="tab ov-tab" role="tab" id="ov-tab-' + t.id + '"' +
        ' aria-selected="' + on + '" aria-controls="ov-panel-' + t.id + '"' +
        ' tabindex="' + (on ? '0' : '-1') + '" data-action="set-subtab" data-subtab="' + t.id + '">' +
        esc(t.label) + '</button>';
    }).join('');
    var panelsHtml = OVERVIEW_TABS.map(function (t) {
      var on = state.subtab === t.id;
      return '<div class="ov-panel" role="tabpanel" id="ov-panel-' + t.id + '"' +
        ' aria-labelledby="ov-tab-' + t.id + '"' + (on ? '' : ' hidden') + '>' +
        panels[t.id] + '</div>';
    }).join('');
    return renderRightNow() + '<div class="tabs ov-tabs" role="tablist" aria-label="Overview sections">' + tabsHtml + '</div>' + panelsHtml;
  }

  // ---------- day view ----------
  function renderDirection(dir) {
    var steps = (dir.steps || []).map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('');
    var links = '';
    if (dir.naver_url) links += '<a class="btn" href="' + esc(dir.naver_url) + '" target="_blank" rel="noopener">🗺️ Naver Map</a>';
    return '' +
      '<div class="tcard">' +
      '<div class="dirhead"><span class="dirlabel">' + esc(dir.label) + '</span>' + esc(dir.from) + ' → ' + esc(dir.to) + '</div>' +
      '<span class="note">Modes: ' + esc((dir.modes || []).join(', ')) + '</span>' +
      (steps ? '<ol class="dirsteps">' + steps + '</ol>' : '') +
      '<div class="dirmeta">' +
      (dir.time ? '<span>⏱ ' + esc(dir.time) + '</span>' : '') +
      (dir.fare ? '<span>💰 ' + esc(dir.fare) + '</span>' : '') +
      '</div>' +
      (dir.check ? '<span class="dircheck">' + esc(dir.check) + '</span>' : '') +
      (links ? '<div class="dirlinks">' + links + '</div>' : '') +
      '</div>';
  }

  function renderContingency(c) {
    if (!c) return '';
    return '' +
      '<details class="planb">' +
      '<summary>🔀 Plan B</summary>' +
      '<div class="planb-body">' +
      '<p><b>If this happens:</b> ' + esc(c.if_this_happens) + '</p>' +
      '<p><b>Contingency 1:</b> ' + esc(c.contingency_1) + '</p>' +
      (c.contingency_1_caution ? '<p class="planb-caution">⚠️ ' + esc(c.contingency_1_caution) + '</p>' : '') +
      '<p><b>Contingency 2:</b> ' + esc(c.contingency_2) + '</p>' +
      (c.easy_onward ? '<p><b>Easy onward?</b> ' + esc(c.easy_onward) + '</p>' : '') +
      '</div>' +
      '</details>';
  }

  function visitBtnHtml(visitId) {
    if (!visitId) return '';
    var on = isVisited(visitId);
    return '<div class="stop-visit-row">' +
      '<button type="button" class="visit-btn" data-action="toggle-visited" data-visit-id="' + esc(visitId) + '" aria-pressed="' + (on ? 'true' : 'false') + '">' +
      (on ? '✓ Visited' : 'Mark visited') +
      '</button></div>';
  }

  function renderStop(s, i, isLast, isNext, visitId, stopPrefix) {
    var info = typeInfo(s.type);
    var prefix = stopPrefix || visitId;
    var links = (s.booking_links || []).map(function (l) {
      return '<a class="extlink" href="' + esc(l.url) + '" target="_blank" rel="noopener">' + esc(l.label) + ' ↗</a>';
    }).join(' · ');
    var placePhoto = s.type === 'meal' ? foodPhotoFor(s.place, s) : null;
    var placeHtml = placePhoto ? mePopoverHtml(prefix + '-place', s.place, null, placePhoto) : esc(s.place);
    var restPhoto = s.restaurant ? foodPhotoFor(s.restaurant, null) : null;
    var restHtml = s.restaurant ?
      ('<span class="restaurant">' + (restPhoto ? '<span aria-hidden="true">🍽️</span>' + mePopoverHtml(prefix + '-rest', s.restaurant, null, restPhoto) : '🍽️ ' + esc(s.restaurant)) + '</span>') : '';
    var dayMatch = /^d(\d+)-/.exec(prefix);
    var stopPins = (s.type === 'meal' && s.geo && s.geo.length && dayMatch) ? selectStopGeoPins(s.geo) : [];
    var busanPin = stopPins.find(function (p) { return p.lat < 36; });
    var stopMapHtml = stopPins.length
      ? foodMapHtml('stop-' + prefix, stopPins, busanPin ? stayRefForCoords(busanPin.lat, busanPin.lng) : stayRefForDay(+dayMatch[1]))
      : '';
    var cardId = prefix ? 'stop-' + prefix : '';
    return '' +
      '<div class="tli' + (isLast ? ' last' : '') + (s.optional ? ' optional' : '') + (isNext ? ' is-next' : '') + '"' + (isNext ? ' id="next-stop"' : '') + '>' +
      '<div class="ttime">' + esc(s.time || '') + '</div>' +
      '<div class="rail"><span class="dot ' + info.cls + '"></span><span class="rln"></span></div>' +
      '<div class="tcard"' + (cardId ? ' id="' + esc(cardId) + '"' : '') + '>' +
      (isNext ? '<span class="nextpill"><img src="img/chiikawa.png" alt="">Next up</span>' : '') +
      (s.optional ? '<span class="optpill">⭐ Optional — skip if tired</span>' : '') +
      '<div class="trow"><span class="node sm ' + info.cls + '" aria-hidden="true">' + (s.emoji || '') + '</span><h4>' + placeHtml + '</h4>' + (s.booking_status ? badgeHtml(s.booking_status) : '') + '</div>' +
      restHtml +
      stopPhotosHtml(s) +
      (s.description ? '<p class="note">' + esc(s.description) + '</p>' : '') +
      '<div class="trow2">' +
      '<span class="tag ' + info.cls + '">' + esc(info.label) + '</span>' +
      (s.cost_text ? '<span class="cost">' + esc(s.cost_text) + '</span>' : '') +
      (s.vs_singapore ? '<span class="vs">vs Singapore: ' + esc(s.vs_singapore) + '</span>' : '') +
      '</div>' +
      (s.booking_note ? '<span class="bnote">' + esc(s.booking_note) + '</span>' : '') +
      (links ? '<span class="bnote">Book: ' + links + '</span>' : '') +
      navRowHtml(s.nav) +
      (s.hide_visit_button ? '' : visitBtnHtml(visitId)) +
      stopMapHtml +
      backupsHtml(s, prefix) +
      renderContingency(s.contingency) +
      '</div>' +
      '</div>';
  }

  function renderNightViewAlternatives(alts) {
    if (!alts || !alts.length) return '';
    var items = alts.map(function (item) {
      var isBanpo = /banpo/i.test(item);
      var prefixMatch = item.match(/^([^:]+:)(.*)$/);
      var textHtml = prefixMatch ?
        ('<b>' + esc(prefixMatch[1]) + '</b>' + esc(prefixMatch[2])) :
        esc(item);
      if (isBanpo) {
        return '<p class="planb-caution">❄️ ' + textHtml + '</p>';
      }
      return '<p>' + textHtml + '</p>';
    }).join('');

    return '' +
      '<details class="planb night-views" open>' +
      '<summary>🌃 Night view alternatives</summary>' +
      '<div class="planb-body">' +
      items +
      '</div>' +
      '</details>';
  }

  function renderAtAGlance(stops, prefix, nextIdx, nowMinutes) {
    if (!stops || !stops.length) return '';
    var entries = [];
    stops.forEach(function (s, i) {
      if (s.type === 'transport' && i !== nextIdx) return;
      entries.push({ s: s, i: i });
    });
    if (!entries.length) return '';

    var itemsHtml = entries.map(function (entry) {
      var s = entry.s, i = entry.i;
      var targetId = 'stop-' + prefix + '-' + i;
      var isNow = i === nextIdx;
      var st = startMinutes(s.time), en = endMinutes(s.time);
      var nowLabel = (nowMinutes != null && st != null && nowMinutes >= st && (en == null || nowMinutes < en)) ? 'Now' : 'Next';
      var info = typeInfo(s.type);
      return '' +
        '<li class="glance-item' + (isNow ? ' is-now' : '') + (s.optional ? ' optional' : '') + '">' +
        '<a class="glance-link" href="#' + esc(targetId) + '" data-action="jump-stop" data-target="' + esc(targetId) + '">' +
        '<span class="glance-time">' + esc(s.time || '') + '</span>' +
        '<span class="glance-rail" aria-hidden="true"><span class="glance-dot ' + info.cls + '"></span></span>' +
        '<span class="glance-place">' + esc(s.place || '') + '</span>' +
        '<span class="glance-end">' +
        (isNow ? '<span class="glance-now">' + nowLabel + '</span>' : '') +
        '<span class="glance-arrow" aria-hidden="true">↓</span>' +
        '</span>' +
        '</a>' +
        '</li>';
    }).join('');

    return '' +
      '<section class="card sec glance-card" aria-label="At a glance">' +
      '<div class="glance-head">' +
      '<h3>At a glance</h3>' +
      '<span class="glance-hint">' + entries.length + ' ' + (entries.length === 1 ? 'stop' : 'stops') + ' · tap to jump</span>' +
      '</div>' +
      '<ol class="glance-list">' + itemsHtml + '</ol>' +
      '</section>';
  }

  function renderDayNormalBody(day) {
    var today = todayDay();
    var isToday = today && today.id === day.id;
    var nowMins = isToday ? kstParts(nowKST()).minutes : null;
    var nextIdx = isToday ? nextStopIndex(day.stops, nowMins) : -1;

    var glanceHtml = renderAtAGlance(day.stops, day.id + '-normal', nextIdx, nowMins);

    var stopsHtml = day.stops.length ?
      day.stops.map(function (s, i) { return renderStop(s, i, i === day.stops.length - 1, i === nextIdx, day.id + '-normal-' + i); }).join('') :
      emptyState('Nothing planned yet', 'Stops for ' + day.date_label + ' will show up here.', day.day - 1);

    var dirsHtml = (day.directions && day.directions.length) ?
      day.directions.map(renderDirection).join('') :
      emptyState('No directions yet', 'Getting-around steps for ' + day.date_label + ' will show up here.', day.day - 1);

    var mapRouteUrl = googleRouteUrl(day.map_pins);
    var dayMapLink = mapRouteUrl ?
      '<div class="maplink-row"><a class="btn" href="' + esc(mapRouteUrl) + '" target="_blank" rel="noopener">🗺️ See all pins (Google, overview only) ↗</a></div>' +
      '<p class="note">For directions use the 🚇 Go (Naver) button on each stop: Google Maps can\'t route public transport in Korea.</p>' : '';

    return '' +
      glanceHtml +
      (day.planning_summary ? '<section class="card sec"><h3>Planning notes</h3><p>' + esc(day.planning_summary) + '</p></section>' : '') +
      '<section class="card tlcard">' +
      '<h3>Timeline</h3>' +
      breakfastHtml(day) +
      '<div>' + stopsHtml + '</div>' +
      renderNightViewAlternatives(day.night_view_alternatives) +
      '</section>' +
      '<section class="card dircard">' +
      '<h3>Getting around</h3>' +
      dayMapLink +
      '<div>' + dirsHtml + '</div>' +
      '</section>' +
      renderPlanB(day.plan_b, day.id);
  }

  function wetForecastHtml(wetDay) {
    var fs = DATA && DATA.wet_weather && DATA.wet_weather.forecast_summary;
    if (!fs || !wetDay) return '';
    var rows = [];
    function addCity(cityName, list) {
      var hit = (list || []).find(function (x) { return x.date === wetDay.date; });
      if (!hit) return;
      var bits = [hit.condition, hit.rain_prob + ' rain'];
      if (hit.precip_mm > 0) bits.push(hit.precip_mm + ' mm');
      if (hit.snow_cm > 0) bits.push(hit.snow_cm + ' cm snow');
      if (hit.temp_c) bits.push(hit.temp_c);
      rows.push('<div class="wet-fc-row"><b>' + esc(cityName) + ':</b> <span>' + esc(bits.join(' · ')) + '</span></div>');
    }
    addCity('Seoul', fs.seoul);
    addCity('Busan', fs.busan);
    if (!rows.length) return '';
    return '' +
      '<div class="wet-fc">' +
      rows.join('') +
      (fs.checked_at ? '<span class="note wet-checked">Forecast checked: ' + esc(fs.checked_at) + '</span>' : '') +
      '</div>';
  }

  function renderDayWetBody(day) {
    var wd = wetDayFor(day.id);
    if (!wd) return emptyState('No wet-weather plan', 'Indoor backup stops for Day ' + day.day + ' are not listed.', day.day - 1);
    var risk = wd.rain_risk || 'low';
    var riskLabel = risk.charAt(0).toUpperCase() + risk.slice(1) + ' rain risk';
    var stopsHtml = (wd.stops && wd.stops.length) ?
      wd.stops.map(function (s, i) { return renderStop(s, i, i === wd.stops.length - 1, false, wetStopVisitId(day, i), day.id + '-wet-' + i); }).join('') :
      emptyState('No wet stops', 'No wet-weather stops for this day.', day.day - 1);

    var glanceHtml = (wd.stops && wd.stops.length) ? renderAtAGlance(wd.stops, day.id + '-wet', -1, null) : '';

    return '' +
      glanceHtml +
      '<section class="card sec wetcard">' +
      '<div class="wet-head">' +
      '<h3>☔ Wet-weather plan</h3>' +
      '<span class="wet-risk wet-risk-' + esc(risk) + '">☔ ' + esc(riskLabel) + '</span>' +
      '</div>' +
      '<p>' + esc(wd.summary) + '</p>' +
      wetForecastHtml(wd) +
      (wd.note ? '<div class="daynote">' + esc(wd.note) + '</div>' : '') +
      '</section>' +
      '<section class="card tlcard">' +
      '<h3>Wet-weather timeline</h3>' +
      breakfastHtml(day) +
      '<div>' + stopsHtml + '</div>' +
      '</section>';
  }

  function renderDay(day) {
    var rate = DATA.meta.exchange_rate.krw_per_sgd;
    var total = sumCost(day.stops);
    var totalText = costRangeText(total, rate) || 'No priced stops';

    var idx = DATA.days.findIndex(function (d) { return d.id === day.id; });
    var prev = idx > 0 ? DATA.days[idx - 1] : null;
    var next = idx < DATA.days.length - 1 ? DATA.days[idx + 1] : null;

    var today = todayDay();
    var isToday = today && today.id === day.id;
    var nextIdx = isToday ? nextStopIndex(day.stops, kstParts(nowKST()).minutes) : -1;
    var bubble = isToday ?
      (nextIdx >= 0 ? 'Today! Next up: ' + day.stops[nextIdx].place + ' (' + day.stops[nextIdx].time + ')' : 'All done for today. Rest well!') :
      day.title;

    var wd = wetDayFor(day.id);
    var isWet = wd && state.dayMode === 'wet';
    var risk = wd && wd.rain_risk ? wd.rain_risk : '';
    var dayTabsHtml = wd ? (
      '<div class="tabs ov-tabs day-tabs" role="tablist" aria-label="Day plan">' +
      '<button type="button" class="tab ov-tab day-tab" role="tab" id="day-tab-normal"' +
      ' aria-selected="' + (!isWet) + '" aria-controls="day-panel-normal"' +
      ' tabindex="' + (!isWet ? '0' : '-1') + '" data-action="set-daymode" data-daymode="normal">Normal plan</button>' +
      '<button type="button" class="tab ov-tab day-tab" role="tab" id="day-tab-wet"' +
      ' aria-selected="' + (!!isWet) + '" aria-controls="day-panel-wet"' +
      ' tabindex="' + (isWet ? '0' : '-1') + '" data-action="set-daymode" data-daymode="wet">Wet weather' +
      (risk ? ' <span class="wet-risk wet-risk-' + esc(risk) + '">☔ ' + esc(risk) + '</span>' : '') +
      '</button>' +
      '</div>'
    ) : '';

    var normalPanel = '<div class="ov-panel day-panel" role="tabpanel" id="day-panel-normal" aria-labelledby="day-tab-normal"' +
      (isWet ? ' hidden' : '') + '>' + (isWet ? '' : renderDayNormalBody(day)) + '</div>';
    var wetPanel = wd ? (
      '<div class="ov-panel day-panel" role="tabpanel" id="day-panel-wet" aria-labelledby="day-tab-wet"' +
      (isWet ? '' : ' hidden') + '>' + (isWet ? renderDayWetBody(day) : '') + '</div>'
    ) : '';

    return '' +
      dayTabsHtml +
      '<section class="card dayhead' + (isToday ? ' is-today' : '') + '">' +
      '<div class="speech"><div class="slot slot-dayhero"><img class="charimg" src="img/' + charFor(day.day) + '" alt=""></div>' +
      '<p class="bubble">' + esc(bubble) + (isToday && nextIdx >= 0 ? ' <a href="#next-stop" data-action="jump-next">Show me ↓</a>' : '') + '</p></div>' +
      '<div class="dh-main">' +
      '<h2>Day ' + day.day + ': ' + esc(day.title) + '</h2>' +
      '<p>' + esc(day.weekday) + ' ' + esc(day.date_label.replace(/^\w{3} /, '')) + ' · ' + esc(day.city) + ' · ' + esc(day.area || '') + ' · ' + day.stops.length + ' stops</p>' +
      '<p>' + esc(day.walking || '') + (day.walking && day.rides ? ' · ' : '') + esc(day.rides || '') + '</p>' +
      '</div>' +
      dayHeroPhotoHtml(day) +
      (day.note ? '<div class="daynote">' + esc(day.note) + '</div>' : '') +
      (day.time_sensitive ? '<div class="daynote daytimesensitive">⏰ Time-sensitive: ' + esc(day.time_sensitive) + '</div>' : '') +
      (day.changes_2026_10_27 ? '<div class="daynote daychangenote">🔄 Updated 27 Oct 2026: ' + esc(day.changes_2026_10_27) + '</div>' : '') +
      '<div class="daytotal">Day total<b>' + esc(totalText) + '</b>' + (total.count ? 'estimate from priced stops' : '') + '</div>' +
      '<div class="navrow">' +
      (prev ? '<a class="btn" href="#' + prev.id + '">← Day ' + prev.day + '</a>' : '') +
      (next ? '<a class="btn" href="#' + next.id + '">Day ' + next.day + ' →</a>' : '') +
      '</div>' +
      '</section>' +
      normalPanel +
      wetPanel;
  }

  // ---------- day view: Plan B (alternative whole-day plan) ----------
  function renderPlanB(pb, dayId) {
    if (!pb) return '';
    var stopsHtml = (pb.stops && pb.stops.length) ?
      pb.stops.map(function (s, i) { return renderStop(s, i, i === pb.stops.length - 1, false, (dayId || 'd8') + '-planb-' + i); }).join('') :
      '';
    var dirsHtml = (pb.directions && pb.directions.length) ? pb.directions.map(renderDirection).join('') : '';
    var subline = [pb.area, pb.walking, pb.rides].filter(Boolean).map(esc).join(' · ');
    var summaries = '' +
      (pb.rail_bike_summary ? '<div class="othernote"><b>Gangchon Rail Park (Option A):</b><p>' + esc(pb.rail_bike_summary) + '</p></div>' : '') +
      (pb.everland_summary ? '<div class="othernote"><b>Everland (Option B):</b><p>' + esc(pb.everland_summary) + '</p></div>' : '');
    var extraLists = '' +
      (pb.other_ways_to_get_there && pb.other_ways_to_get_there.length ?
        '<div class="othernote"><b>Other ways there:</b><ul>' +
        pb.other_ways_to_get_there.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') +
        '</ul></div>' : '') +
      (pb.notes && pb.notes.length ?
        '<div class="othernote"><ul>' + pb.notes.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul></div>' : '');

    var tlSection = stopsHtml ?
      '<section class="card tlcard planbtl"><h3>Plan B timeline</h3><div>' + stopsHtml + '</div></section>' : '';
    var dirSection = dirsHtml ?
      '<section class="card dircard planbdir"><h3>Plan B: getting around</h3><div>' + dirsHtml + '</div>' + extraLists + '</section>' : '';

    return '' +
      '<section class="card planbday">' +
      '<div class="planbday-badge">🔀 ' + esc(pb.label) + ' — pick one for the day</div>' +
      '<h2 class="planbday-title">' + esc(pb.title) + '</h2>' +
      (pb.summary ? '<p class="note">' + esc(pb.summary) + '</p>' : '') +
      (subline ? '<p class="note">' + subline + '</p>' : '') +
      summaries +
      heroPhotoHtml(pb.hero_photo) +
      '</section>' +
      tlSection +
      dirSection;
  }

  // ---------- checklist page ----------
  function pctOf(done, total) {
    return total ? Math.round((done / total) * 100) : 0;
  }

  function renderChecklist() {
    var map = loadVisited();
    var stats = visitedStats();
    var allPct = pctOf(stats.all.done, stats.all.total);
    var seoulPct = pctOf(stats.seoul.done, stats.seoul.total);
    var busanPct = pctOf(stats.busan.done, stats.busan.total);
    var unvisitedCount = stats.all.total - stats.all.done;

    var filters = [
      { id: 'all', label: 'All', cnt: stats.all.total },
      { id: 'visited', label: 'Visited', cnt: stats.all.done },
      { id: 'unvisited', label: 'To revisit', cnt: unvisitedCount }
    ];
    var filterHtml = filters.map(function (f) {
      return '<button type="button" class="chip cl-filter" data-action="set-cl-filter" data-cl-filter="' + f.id + '" aria-pressed="' + (state.clFilter === f.id) + '">' +
        esc(f.label) + '<span class="cnt">' + f.cnt + '</span></button>';
    }).join('');

    var summaryHtml = '' +
      '<section class="card sec cl-summary">' +
      '<div class="sec-chars" aria-hidden="true"><img src="img/chiikawa.png" alt=""><img src="img/hachiware.png" alt=""></div>' +
      '<h2>Trip Checklist</h2>' +
      '<div class="cl-overall">' +
      '<div class="cl-prog-head"><span class="cl-stat-label"><b>' + stats.all.done + ' / ' + stats.all.total + '</b> places visited</span><span class="cl-pct">' + allPct + '%</span></div>' +
      '<div class="cl-bar" role="progressbar" aria-valuenow="' + stats.all.done + '" aria-valuemin="0" aria-valuemax="' + stats.all.total + '" aria-label="Overall places visited">' +
      '<div class="cl-bar-fill" style="width:' + allPct + '%"></div></div>' +
      '</div>' +
      '<div class="cl-cities">' +
      '<div class="cl-city">' +
      '<div class="cl-prog-head"><span>🗼 <b>Seoul</b></span><span>' + stats.seoul.done + ' / ' + stats.seoul.total + '</span></div>' +
      '<div class="cl-bar cl-bar-sm" role="progressbar" aria-valuenow="' + stats.seoul.done + '" aria-valuemin="0" aria-valuemax="' + stats.seoul.total + '" aria-label="Seoul places visited">' +
      '<div class="cl-bar-fill" style="width:' + seoulPct + '%"></div></div>' +
      '</div>' +
      '<div class="cl-city">' +
      '<div class="cl-prog-head"><span>🌊 <b>Busan</b></span><span>' + stats.busan.done + ' / ' + stats.busan.total + '</span></div>' +
      '<div class="cl-bar cl-bar-sm" role="progressbar" aria-valuenow="' + stats.busan.done + '" aria-valuemin="0" aria-valuemax="' + stats.busan.total + '" aria-label="Busan places visited">' +
      '<div class="cl-bar-fill" style="width:' + busanPct + '%"></div></div>' +
      '</div>' +
      '</div>' +
      '<div class="chips cl-filters" role="group" aria-label="Filter checklist">' + filterHtml + '</div>' +
      '</section>';

    var dayCards = DATA.days.map(function (day) {
      var allItems = checklistItemsForDay(day);
      var dayDone = allItems.filter(function (it) { return !!map[it.id]; }).length;
      var dayTotal = allItems.length;
      var dayPct = pctOf(dayDone, dayTotal);
      var shown = allItems.filter(function (it) {
        var on = !!map[it.id];
        if (state.clFilter === 'visited') return on;
        if (state.clFilter === 'unvisited') return !on;
        return true;
      });
      if (!shown.length) return '';

      var tiles = shown.map(function (it) {
        var on = !!map[it.id];
        var kindBadge = it.kind === 'wet' ? '<span class="cl-kind cl-kind-wet">☔ Wet</span>' :
          (it.kind === 'planb' ? '<span class="cl-kind cl-kind-planb">🔀 Plan B</span>' : '');
        return '' +
          '<button type="button" class="cl-tile' + (on ? ' is-visited' : '') + (it.kind === 'wet' ? ' is-wet' : '') + '" ' +
          'data-action="toggle-visited" data-visit-id="' + esc(it.id) + '" aria-pressed="' + (on ? 'true' : 'false') + '">' +
          '<span class="cl-tile-top">' +
          '<span class="cl-emoji" aria-hidden="true">' + (it.stop.emoji || '📍') + '</span>' +
          kindBadge +
          '<span class="cl-stamp">' + (on ? '✓ Visited' : 'Tap') + '</span>' +
          '</span>' +
          '<span class="cl-place">' + esc(it.stop.place) + '</span>' +
          (it.stop.time ? '<span class="cl-time">' + esc(it.stop.time) + '</span>' : '') +
          '</button>';
      }).join('');

      return '' +
        '<section class="card cl-day" data-day-id="' + esc(day.id) + '">' +
        '<div class="cl-day-head">' +
        '<div class="cl-day-titlewrap">' +
        '<img class="cl-day-char" src="img/' + charFor(day.day) + '" alt="">' +
        '<div>' +
        '<h3>Day ' + day.day + ': ' + esc(day.title) + '</h3>' +
        '<p class="note">' + esc(day.date_label) + ' · ' + esc(day.city) + (day.area ? ' · ' + esc(day.area) : '') + '</p>' +
        '</div>' +
        '</div>' +
        '<a class="btn cl-day-link" href="#' + esc(day.id) + '">Day ' + day.day + ' →</a>' +
        '</div>' +
        '<div class="cl-day-prog">' +
        '<span class="cl-day-cnt"><b>' + dayDone + ' / ' + dayTotal + '</b> visited</span>' +
        '<div class="cl-bar cl-bar-sm" role="progressbar" aria-valuenow="' + dayDone + '" aria-valuemin="0" aria-valuemax="' + dayTotal + '" aria-label="Day ' + day.day + ' visited">' +
        '<div class="cl-bar-fill" style="width:' + dayPct + '%"></div></div>' +
        '</div>' +
        '<div class="cl-grid">' + tiles + '</div>' +
        '</section>';
    }).join('');

    if (!dayCards) {
      var emptyTitle = state.clFilter === 'visited' ? 'No visited places yet' : 'Every place visited!';
      var emptyMsg = state.clFilter === 'visited' ?
        'Tap any stop tile or use "Mark visited" on a day page to start collecting stamps.' :
        'Amazing — every stop on the normal and wet-weather plans is ticked off!';
      dayCards = '<section class="card sec">' + emptyState(emptyTitle, emptyMsg, 0) + '</section>';
    }

    return '<div class="cl-wrap">' + summaryHtml + dayCards + '</div>';
  }

  // ---------- footer ----------
  function renderFooter() {
    var meta = DATA.meta;
    return '' +
      '<footer class="foot">' +
      '<div class="foot-chars" aria-hidden="true"><img src="img/hachiware.png" alt=""><img src="img/chiikawa.png" alt=""></div>' +
      'Personal, unlisted trip page · ₩' + meta.exchange_rate.krw_per_sgd.toLocaleString('en-US') + ' = S$1 (' + esc(meta.exchange_rate.as_of) + ')<br>' +
      'Chiikawa characters © nagano / chiikawa committee; used for a personal page only' +
      '</footer>';
  }

  // ---------- data freshness (offline support) ----------
  var dataStatus = { offline: false, savedAt: null };

  function fmtSaved(ms) {
    if (!ms) return 'earlier';
    var k = new Date(ms + 9 * 3600 * 1000);
    return k.getUTCDate() + ' ' + MO[k.getUTCMonth()] + ' ' + ('0' + k.getUTCHours()).slice(-2) + ':' + ('0' + k.getUTCMinutes()).slice(-2) + ' KST';
  }

  function dataStatusHtml() {
    if (dataStatus.offline) {
      return '<span class="status st-off">📴 No signal: showing the copy saved ' + esc(fmtSaved(dataStatus.savedAt)) + '</span>';
    }
    return '<span class="status st-on">✅ Up to date · works offline once opened</span>';
  }

  // ---------- taxi card ----------
  var taxiEl = null;
  function openTaxi(ko, en) {
    if (!taxiEl) {
      taxiEl = document.createElement('div');
      taxiEl.className = 'taxicard';
      taxiEl.setAttribute('role', 'dialog');
      taxiEl.setAttribute('aria-modal', 'true');
      document.body.appendChild(taxiEl);
    }
    taxiEl.innerHTML = '' +
      '<div class="taxi-inner">' +
      '<img src="img/chiikawa.png" alt="">' +
      '<p class="taxi-ask">여기로 가 주세요</p>' +
      '<p class="taxi-ko">' + esc(ko) + '</p>' +
      '<p class="taxi-en">Please take me here · ' + esc(en) + '</p>' +
      '<button type="button" class="btn" data-action="close-taxi">Close</button>' +
      '</div>';
    taxiEl.hidden = false;
    taxiEl.querySelector('button').focus();
  }
  function closeTaxi() { if (taxiEl) taxiEl.hidden = true; }

  // ---------- main render ----------
  function currentDay() {
    return DATA.days.find(function (d) { return d.id === state.tab; });
  }

  function parseHash() {
    var hash = (location.hash || '').replace(/^#/, '');
    if (hash === 'checklist') {
      return { tab: 'checklist', subtab: state.subtab || 'trip', dayMode: 'normal' };
    }
    var dm = /^d([1-9]|10)(?:\/(normal|wet))?$/.exec(hash);
    if (dm) {
      var did = 'd' + dm[1];
      if (DATA.days.some(function (d) { return d.id === did; })) {
        return { tab: did, subtab: state.subtab || 'trip', dayMode: dm[2] || savedDayMode(did), explicitDayMode: !!dm[2] };
      }
    }
    var m = /^overview(?:\/([a-z]+))?$/.exec(hash);
    if (m) {
      var sub = m[1] && OVERVIEW_TABS.some(function (t) { return t.id === m[1]; }) ? m[1] : 'trip';
      return { tab: 'overview', subtab: sub, dayMode: 'normal' };
    }
    return { tab: 'overview', subtab: 'trip', dayMode: 'normal' };
  }

  function syncSubtabDom(focusTab) {
    if (state.subtab !== 'food') {
      meCloseAll();
      destroyMapsIn(document.getElementById('ov-panel-food'));
    }
    OVERVIEW_TABS.forEach(function (t) {
      var on = state.subtab === t.id;
      var tab = document.getElementById('ov-tab-' + t.id);
      var panel = document.getElementById('ov-panel-' + t.id);
      if (tab) {
        tab.setAttribute('aria-selected', on ? 'true' : 'false');
        tab.setAttribute('tabindex', on ? '0' : '-1');
        if (on && focusTab) {
          tab.focus();
          if (tab.scrollIntoView) tab.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        }
      }
      if (panel) panel.hidden = !on;
    });
  }

  function setSubtab(subId, focusTab) {
    if (!OVERVIEW_TABS.some(function (t) { return t.id === subId; })) subId = 'trip';
    state.subtab = subId;
    var targetHash = '#overview/' + subId;
    if (location.hash !== targetHash) {
      history.pushState(null, '', targetHash);
    }
    syncSubtabDom(focusTab);
  }

  function syncDayModeDom(focusTab) {
    var day = currentDay();
    if (!day) return;
    var scrollY = window.scrollY;
    var isWet = state.dayMode === 'wet';
    var modes = [
      { id: 'normal', on: !isWet, html: !isWet ? renderDayNormalBody(day) : '' },
      { id: 'wet', on: isWet, html: isWet ? renderDayWetBody(day) : '' }
    ];
    modes.forEach(function (m) {
      var tab = document.getElementById('day-tab-' + m.id);
      var panel = document.getElementById('day-panel-' + m.id);
      if (tab) {
        tab.setAttribute('aria-selected', m.on ? 'true' : 'false');
        tab.setAttribute('tabindex', m.on ? '0' : '-1');
        if (m.on && focusTab) {
          tab.focus();
          if (tab.scrollIntoView) tab.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        }
      }
      if (panel) {
        destroyMapsIn(panel);
        panel.innerHTML = m.html;
        panel.hidden = !m.on;
      }
    });
    if (!focusTab && window.scrollY !== scrollY) window.scrollTo(0, scrollY);
  }

  function setDayMode(mode, focusTab) {
    mode = (mode === 'wet') ? 'wet' : 'normal';
    state.dayMode = mode;
    if (/^d\d+$/.test(state.tab)) saveDayMode(state.tab, mode);
    var base = '#' + state.tab;
    var targetHash = mode === 'wet' ? base + '/wet' : base;
    if (mode === 'wet' ? location.hash !== targetHash : (location.hash !== base && location.hash !== base + '/normal')) {
      history.pushState(null, '', targetHash);
    }
    syncDayModeDom(focusTab);
  }

  var lastRenderedTab = null;
  function render() {
    var route = parseHash();
    var sameTab = (lastRenderedTab === route.tab);
    var scrollY = sameTab ? window.scrollY : 0;
    state.tab = route.tab;
    state.subtab = route.subtab;
    state.dayMode = route.dayMode;
    lastRenderedTab = state.tab;

    var app = document.getElementById('app');
    destroyMapsIn(app);
    app.className = 'kp p-' + state.pal + ' m-' + state.mode;
    document.body.className = 'p-' + state.pal + ' m-' + state.mode;

    var main = state.tab === 'overview' ? renderOverview() :
      (state.tab === 'checklist' ? renderChecklist() : renderDay(currentDay()));

    app.innerHTML = '<div class="wrap">' + renderHeader() + renderTabs() + main + renderFooter() + '</div>';
    if (sameTab && scrollY) window.scrollTo(0, scrollY);
  }

  // ---------- lightbox ----------
  var lightboxEl = null;
  var lightboxLastFocus = null;

  function setupLightbox() {
    lightboxEl = document.createElement('div');
    lightboxEl.className = 'lightbox';
    lightboxEl.hidden = true;
    lightboxEl.innerHTML = '' +
      '<div class="lightbox-backdrop" data-action="close-lightbox"></div>' +
      '<div class="lightbox-panel" role="dialog" aria-modal="true" aria-label="Photo">' +
      '<button type="button" class="lightbox-close" data-action="close-lightbox" aria-label="Close photo">✕</button>' +
      '<img class="lightbox-img" alt="">' +
      '<div class="lightbox-caption"></div>' +
      '</div>';
    document.body.appendChild(lightboxEl);
  }

  function openLightbox(key) {
    var p = photoLib(key);
    if (!p || !lightboxEl) return;
    lightboxLastFocus = document.activeElement;
    var img = lightboxEl.querySelector('.lightbox-img');
    img.src = p.src_1800;
    img.width = p.w_1800;
    img.height = p.h_1800;
    img.alt = p.caption || '';
    var cap = lightboxEl.querySelector('.lightbox-caption');
    cap.innerHTML = esc(p.caption) + ' — Photo: <a href="' + esc(p.source_url) + '" target="_blank" rel="noopener">' +
      esc(p.author) + '</a> · <a href="' + esc(p.licence_url) + '" target="_blank" rel="noopener">' + esc(p.licence) + '</a>';
    lightboxEl.hidden = false;
    document.body.classList.add('lb-open');
    lightboxEl.querySelector('.lightbox-close').focus();
  }

  function openMapLightbox(src, w, h, alt) {
    if (!src || !lightboxEl) return;
    lightboxLastFocus = document.activeElement;
    var img = lightboxEl.querySelector('.lightbox-img');
    img.src = src;
    img.width = w;
    img.height = h;
    img.alt = alt || '';
    var cap = lightboxEl.querySelector('.lightbox-caption');
    cap.textContent = (alt || '') + ' — © OpenStreetMap contributors';
    lightboxEl.hidden = false;
    document.body.classList.add('lb-open');
    lightboxEl.querySelector('.lightbox-close').focus();
  }

  function closeLightbox() {
    if (!lightboxEl || lightboxEl.hidden) return;
    lightboxEl.hidden = true;
    document.body.classList.remove('lb-open');
    if (lightboxLastFocus && lightboxLastFocus.focus) lightboxLastFocus.focus();
    lightboxLastFocus = null;
  }

  document.addEventListener('change', function (e) {
    if (e.target && e.target.id === 'rn-area-select') {
      rnState.manualArea = e.target.value || null;
      refreshRightNow();
      return;
    }
    var id = e.target && e.target.getAttribute && e.target.getAttribute('data-pack');
    if (!id) return;
    var ticks = packTicks();
    if (e.target.checked) ticks[id] = 1; else delete ticks[id];
    try { localStorage.setItem(PACK_KEY, JSON.stringify(ticks)); } catch (err) { /* private mode */ }
    var box = e.target.closest('.packing'), c = box && box.querySelector('.pkcount');
    if (c) c.textContent = box.querySelectorAll('input[data-pack]:checked').length + '/' + box.querySelectorAll('input[data-pack]').length + ' ticked · tap to open';
  });

  function stickyBarOffsets() {
    var top = 0, bottom = 0;
    var vh = window.innerHeight || document.documentElement.clientHeight || 0;
    var nodes = document.querySelectorAll('header, nav, .hd, .tabs, #app .wrap > *, body > *');
    var seen = [];
    Array.prototype.forEach.call(nodes, function (el) {
      if (!el || seen.indexOf(el) >= 0) return;
      seen.push(el);
      if (el.hidden || el.classList.contains('lightbox') || el.classList.contains('taxicard') || el.classList.contains('me-pop')) return;
      var cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') return;
      if (cs.position !== 'sticky' && cs.position !== 'fixed') return;
      var r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0 || r.height >= vh * 0.6) return;
      if (r.top <= 4 && r.bottom > top && r.bottom < vh * 0.5) top = r.bottom;
      if (r.bottom >= vh - 4 && (vh - r.top) > bottom && r.height < vh * 0.5) bottom = vh - r.top;
    });
    return { top: Math.ceil(top), bottom: Math.ceil(bottom) };
  }

  function scrollToStopCard(targetEl) {
    if (!targetEl) return;
    var scrollEl = targetEl.closest ? (targetEl.closest('.tli') || targetEl) : targetEl;
    var off = stickyBarOffsets();
    scrollEl.style.scrollMarginTop = Math.max(12, off.top + 12) + 'px';
    scrollEl.style.scrollMarginBottom = Math.max(12, off.bottom + 12) + 'px';
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    scrollEl.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start', inline: 'nearest' });
  }

  document.addEventListener('click', function (e) {
    var btn = e.target.closest ? e.target.closest('[data-action]') : null;
    if (!btn) return;
    var action = btn.getAttribute('data-action');
    if (action === 'toggle-mode') {
      state.mode = state.mode === 'dark' ? 'light' : 'dark';
      saveTheme();
      render();
    } else if (action === 'set-pal') {
      state.pal = btn.getAttribute('data-pal');
      saveTheme();
      render();
    } else if (action === 'set-subtab') {
      setSubtab(btn.getAttribute('data-subtab'), false);
    } else if (action === 'set-daymode') {
      setDayMode(btn.getAttribute('data-daymode'), false);
    } else if (action === 'set-rn-daymode') {
      var rDayId = btn.getAttribute('data-day-id');
      var rMode = btn.getAttribute('data-daymode');
      if (rDayId) {
        saveDayMode(rDayId, rMode);
        refreshRightNow();
      }
    } else if (action === 'rn-gps') {
      requestRightNowLocation();
    } else if (action === 'rn-cat') {
      rnState.cat = btn.getAttribute('data-cat') || 'all';
      refreshRightNow();
    } else if (action === 'rn-see-all') {
      e.preventDefault();
      var rSlug = btn.getAttribute('data-slug');
      if (rSlug) {
        if (!meOpen) meOpen = {};
        meOpen[rSlug] = true;
      }
      setSubtab('food', false);
      if (rSlug) {
        var targetDetails = document.getElementById('me-area-' + rSlug);
        var targetChip = document.querySelector('.me-chip[data-slug="' + rSlug + '"]');
        if (targetDetails) {
          targetDetails.open = true;
          if (targetChip) targetChip.setAttribute('aria-expanded', 'true');
          targetDetails.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
        }
      }
    } else if (action === 'set-cl-filter') {
      state.clFilter = btn.getAttribute('data-cl-filter') || 'all';
      render();
    } else if (action === 'toggle-visited') {
      var vid = btn.getAttribute('data-visit-id');
      if (vid) {
        var vmap = Object.assign({}, loadVisited());
        if (vmap[vid]) delete vmap[vid]; else vmap[vid] = 1;
        saveVisited(vmap);
        var vc = visitedStats().all;
        Array.prototype.forEach.call(document.querySelectorAll('.cl-tab-cnt'), function (el) {
          el.textContent = vc.done + '/' + vc.total + ' visited';
        });
        if (state.tab === 'checklist') {
          var y = window.scrollY;
          var refocus = document.activeElement === btn;
          var cl = document.querySelector('.cl-wrap');
          if (cl) cl.outerHTML = renderChecklist();
          if (refocus) {
            var nb = document.querySelector('.cl-tile[data-visit-id="' + vid + '"]');
            if (nb) nb.focus();
          }
          if (window.scrollY !== y) window.scrollTo(0, y);
        } else {
          var isOn = !!vmap[vid];
          Array.prototype.forEach.call(document.querySelectorAll('.visit-btn[data-visit-id="' + vid + '"]'), function (b) {
            b.setAttribute('aria-pressed', isOn ? 'true' : 'false');
            b.textContent = isOn ? '✓ Visited' : 'Mark visited';
          });
        }
      }
    } else if (action === 'set-filter') {
      var f = btn.getAttribute('data-filter');
      state.filter = (f === 'all' || state.filter === f) ? 'all' : f;
      render();
    } else if (action === 'open-lightbox') {
      openLightbox(btn.getAttribute('data-key'));
    } else if (action === 'open-map-lightbox') {
      openMapLightbox(btn.getAttribute('data-src'), btn.getAttribute('data-w'), btn.getAttribute('data-h'), btn.getAttribute('data-alt'));
    } else if (action === 'close-lightbox') {
      closeLightbox();
    } else if (action === 'open-taxi') {
      openTaxi(btn.getAttribute('data-ko'), btn.getAttribute('data-en'));
    } else if (action === 'close-taxi') {
      closeTaxi();
    } else if (action === 'jump-stop') {
      e.preventDefault();
      var targetId = btn.getAttribute('data-target');
      var targetEl = targetId && document.getElementById(targetId);
      if (!targetEl || targetEl.closest('[hidden]')) {
        targetEl = document.querySelector('.day-panel:not([hidden]) .tlcard');
      }
      if (targetEl) scrollToStopCard(targetEl);
    } else if (action === 'jump-next') {
      e.preventDefault();
      var el = document.getElementById('next-stop');
      if (el) {
        var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        el.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'center' });
      }
    } else if (action === 'toggle-fmap') {
      toggleFmap(btn);
    } else if (action === 'fmap-mode') {
      var fmId = btn.getAttribute('data-fmap-id');
      var fmWrap = fmId && btn.closest('.fmap-wrap');
      if (fmId && fmWrap) openFmap(fmId, fmWrap, btn.getAttribute('data-mode'));
    } else if (action === 'open-naver') {
      // On phones, try the Naver Map app with transit directions; fall back to the web link.
      var appUrl = btn.getAttribute('data-app');
      if (appUrl && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)) {
        e.preventDefault();
        var webUrl = btn.getAttribute('href');
        var left = false;
        var onHide = function () { left = true; };
        document.addEventListener('visibilitychange', onHide, { once: true });
        window.location.href = appUrl;
        setTimeout(function () {
          document.removeEventListener('visibilitychange', onHide);
          if (!left && !document.hidden) window.location.href = webUrl;
        }, 1600);
      }
    }
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      if (lightboxEl && !lightboxEl.hidden) closeLightbox();
      closeTaxi();
      return;
    }
    var tab = e.target && e.target.closest ? e.target.closest('.ov-tab[role="tab"]') : null;
    if (!tab) return;
    var tablist = tab.closest('[role="tablist"]');
    var tabs = Array.prototype.slice.call((tablist || document).querySelectorAll('.ov-tab[role="tab"]'));
    var idx = tabs.indexOf(tab);
    if (idx < 0) return;
    var nextIdx = -1;
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % tabs.length;
    else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + tabs.length) % tabs.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = tabs.length - 1;
    if (nextIdx < 0) return;
    e.preventDefault();
    var nextTab = tabs[nextIdx];
    if (nextTab.getAttribute('data-subtab')) setSubtab(nextTab.getAttribute('data-subtab'), true);
    else if (nextTab.getAttribute('data-daymode')) setDayMode(nextTab.getAttribute('data-daymode'), true);
  });

  // ---------- must-eat photo popovers + area groups (delegated: the page re-renders via innerHTML) ----------
  // Desktop hover / keyboard focus is pure CSS; this handles loading, tap, touch-hold, Esc, outside-tap and placement.
  var ME_HOLD_MS = 400, ME_MOVE_PX = 10;
  var meHold = null;           // touch hold in progress: { wrap, x, y, timer, held }
  var meSwallowClick = false;  // the click that follows a hold release must not toggle

  function meWrapOf(el) { return el && el.closest ? el.closest('.me-namewrap') : null; }

  // Keep the popover inside the viewport: shift sideways, flip above the name if it would run off the bottom, clamp vertically.
  function mePlace(wrap) {
    var pop = wrap.querySelector('.me-pop');
    var isFixed = getComputedStyle(pop).position === 'fixed';
    pop.style.display = 'block'; // measurable even while closed
    wrap.classList.remove('me-up');
    pop.style.setProperty('--me-shift', '0px');
    pop.style.setProperty('--me-dy', '0px');
    if (isFixed) {
      pop.style.left = '0px';
      pop.style.top = '0px';
    }
    var vw = document.documentElement.clientWidth, vh = window.innerHeight;
    if (isFixed) {
      var wr = wrap.getBoundingClientRect();
      var pr = pop.getBoundingClientRect();
      var x = wr.left;
      if (x + pr.width > vw - 8) x = vw - 8 - pr.width;
      if (x < 8) x = 8;
      var y = wr.bottom + 6;
      if (y + pr.height > vh - 8 && wr.top - 6 - pr.height >= 8) {
        wrap.classList.add('me-up');
        y = wr.top - 6 - pr.height;
      }
      if (y + pr.height > vh - 8) y = vh - 8 - pr.height;
      if (y < 8) y = 8;
      pop.style.left = Math.round(x) + 'px';
      pop.style.top = Math.round(y) + 'px';
      pop.style.display = '';
      return;
    }
    var r = pop.getBoundingClientRect();
    var shift = 0;
    if (r.right > vw - 8) shift = vw - 8 - r.right;
    if (r.left + shift < 8) shift = 8 - r.left;
    pop.style.setProperty('--me-shift', shift + 'px');
    if (r.bottom > vh - 8 && wrap.getBoundingClientRect().top - 6 - r.height >= 8) {
      wrap.classList.add('me-up');
      r = pop.getBoundingClientRect();
    }
    var dy = 0;
    if (r.bottom > vh - 8) dy = vh - 8 - r.bottom;
    if (r.top + dy < 8) dy = 8 - r.top;
    pop.style.setProperty('--me-dy', dy + 'px');
    pop.style.display = '';
  }

  function mePrepare(wrap) {
    var img = wrap.querySelector('.me-pop img');
    if (img && !img.getAttribute('src')) img.src = img.getAttribute('data-src'); // first need: the photo loads now
    mePlace(wrap);
  }

  function meSetOpen(wrap, open) {
    wrap.classList.toggle('is-open', open);
    wrap.querySelector('.me-name').setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open) { wrap.classList.remove('is-dismissed'); mePrepare(wrap); } else { wrap.classList.add('is-dismissed'); }
  }

  function meCloseAll(except) {
    Array.prototype.forEach.call(document.querySelectorAll('.me-namewrap.is-open'), function (w) {
      if (w !== except) meSetOpen(w, false);
    });
  }

  function meEnter(e) { // pointer or focus arrives on a name: prepare, and let hover/focus show it again
    var wrap = meWrapOf(e.target);
    if (!wrap || wrap.contains(e.relatedTarget)) return;
    wrap.classList.remove('is-dismissed');
    mePrepare(wrap);
  }

  document.addEventListener('pointerover', function (e) { if (e.pointerType === 'mouse') meEnter(e); });
  document.addEventListener('focusin', meEnter);

  document.addEventListener('pointerdown', function (e) {
    var wrap = meWrapOf(e.target);
    if (!wrap) { meCloseAll(); return; }
    if (!e.target.closest('.me-name')) return;
    mePrepare(wrap);
    if ((e.pointerType === 'touch' || e.pointerType === 'pen') && !wrap.classList.contains('is-open')) {
      var h = meHold = { wrap: wrap, x: e.clientX, y: e.clientY, held: false };
      h.timer = setTimeout(function () {
        h.held = true;
        meCloseAll(wrap);
        meSetOpen(wrap, true);
      }, ME_HOLD_MS);
    }
  });

  document.addEventListener('pointermove', function (e) {
    if (!meHold || meHold.held) return;
    if (Math.hypot(e.clientX - meHold.x, e.clientY - meHold.y) > ME_MOVE_PX) { clearTimeout(meHold.timer); meHold = null; }
  });

  function meRelease() {
    if (!meHold) return;
    clearTimeout(meHold.timer);
    if (meHold.held) {
      meSetOpen(meHold.wrap, false); // releasing a hold hides the photo again
      meSwallowClick = true;
      setTimeout(function () { meSwallowClick = false; }, 500);
    }
    meHold = null;
  }
  document.addEventListener('pointerup', meRelease);
  document.addEventListener('pointercancel', meRelease);

  // Long-press must not raise the browser's context menu on a name.
  document.addEventListener('contextmenu', function (e) {
    if (e.target.closest && e.target.closest('.me-name')) e.preventDefault();
  }, true);

  document.addEventListener('load', function (e) {
    var img = e.target;
    if (!img || !img.matches || !img.matches('.me-pop img')) return;
    var wrap = meWrapOf(img), pop = wrap && wrap.querySelector('.me-pop');
    if (pop && getComputedStyle(pop).display !== 'none') mePlace(wrap);
  }, true);

  document.addEventListener('click', function (e) {
    if (!e.target.closest) return;
    var pop = e.target.closest('.me-pop');
    if (pop) {
      if (!e.target.closest('a')) meSetOpen(meWrapOf(pop), false);
      return;
    }
    var btn = e.target.closest('.me-name');
    if (!btn) return;
    if (meSwallowClick) { meSwallowClick = false; return; }
    var wrap = meWrapOf(btn), wasOpen = wrap.classList.contains('is-open');
    meCloseAll(wrap);
    meSetOpen(wrap, !wasOpen);
  });

  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    Array.prototype.forEach.call(document.querySelectorAll('.me-namewrap'), function (w) {
      var inside = w.contains(document.activeElement);
      if (!inside && !w.classList.contains('is-open') && !w.matches(':hover')) return;
      meSetOpen(w, false);
      if (inside) w.querySelector('.me-name').focus();
    });
  });

  window.addEventListener('resize', function () {
    Array.prototype.forEach.call(document.querySelectorAll('.me-namewrap.is-open'), mePlace);
  });

  document.addEventListener('scroll', function () {
    Array.prototype.forEach.call(document.querySelectorAll('.board .me-namewrap.is-open'), function (w) {
      var board = w.closest('.board');
      var br = board && board.getBoundingClientRect();
      var wr = w.getBoundingClientRect();
      if (br && (wr.right < br.left || wr.left > br.right)) meSetOpen(w, false);
      else mePlace(w);
    });
  }, { capture: true, passive: true });

  // Area chips: open that group and scroll to it.
  document.addEventListener('click', function (e) {
    var chip = e.target.closest ? e.target.closest('[data-action="me-jump"]') : null;
    var d = chip && document.getElementById('me-area-' + chip.getAttribute('data-slug'));
    if (!d) return;
    d.open = true;
    meOpen[chip.getAttribute('data-slug')] = true;
    chip.setAttribute('aria-expanded', 'true');
    d.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  });

  // 'toggle' does not bubble, so listen in the capture phase; this keeps meOpen (and the chips) true to the page.
  document.addEventListener('toggle', function (e) {
    var d = e.target;
    if (!d.classList || !d.classList.contains('me-area')) return;
    var slug = d.getAttribute('data-slug'), chip = document.querySelector('.me-chip[data-slug="' + slug + '"]');
    if (d.open) meOpen[slug] = true; else delete meOpen[slug];
    if (chip) chip.setAttribute('aria-expanded', d.open ? 'true' : 'false');
    if (!d.open) {
      Array.prototype.forEach.call(d.querySelectorAll('.me-namewrap.is-open'), function (w) { meSetOpen(w, false); });
      destroyMapsIn(d);
    }
  }, true);

  function onRouteChange(ev) {
    if (!DATA) return;
    var next = parseHash();
    if (next.tab === 'overview' && state.tab === 'overview' && document.querySelector('.ov-tabs')) {
      if (state.subtab === next.subtab) return;
      state.subtab = next.subtab;
      syncSubtabDom(false);
      return;
    }
    if (next.tab === state.tab && next.tab !== 'overview' && next.tab !== 'checklist' && document.querySelector('.day-tabs')) {
      // Browser Back from #dN/wet to #dN returns to the normal history entry.
      if (ev && ev.type === 'popstate' && !next.explicitDayMode && state.dayMode === 'wet') {
        next.dayMode = 'normal';
        saveDayMode(next.tab, 'normal');
      }
      if (state.dayMode === next.dayMode) return;
      state.dayMode = next.dayMode;
      syncDayModeDom(false);
      return;
    }
    if (next.tab === state.tab && next.tab !== 'overview') return;
    render();
  }
  window.addEventListener('hashchange', onRouteChange);
  window.addEventListener('popstate', onRouteChange);
  // Coming back to the app later in the day: refresh "Next up".
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && DATA) render();
  });

  setupLightbox();

  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('sw.js').catch(function () { /* offline support unavailable */ });
  }

  loadTheme();
  fetch('data.json', { cache: 'no-cache' })
    .then(function (r) {
      dataStatus.offline = r.headers.get('X-From-Cache') === '1';
      dataStatus.savedAt = +(r.headers.get('X-Saved-At') || 0) || null;
      return r.json();
    })
    .then(function (json) {
      DATA = json;
      migrateVisitedKeys();
      // During the trip, open straight onto today's plan.
      if (!location.hash) {
        var t = todayDay();
        if (t) history.replaceState(null, '', '#' + t.id);
      }
      render();
    })
    .catch(function (err) {
      var app = document.getElementById('app');
      app.innerHTML = '<div class="loading"><img src="img/hachiware.png" alt="" width="96" height="96"><p>Could not load the trip (' + esc(err.message) +
        '). If you have no signal, open this page once while online so it can save itself for offline use.</p></div>';
    });
})();
