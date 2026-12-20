#!/usr/bin/env python3
"""Sanity checks for data.json: python3 tools/check_data.py (exit 1 on failure)."""
import json
import math
import os
import re
import sys

d = json.load(open('data.json', encoding='utf-8'))
errors = []


def err(msg):
    errors.append(msg)


def in_korea(lat, lng):
    return 33 <= lat <= 39 and 124 <= lng <= 132


AREA_CENTRES = {
    'seochon': (37.57850, 126.97150),
    'anguk-insadong-ikseon': (37.57650, 126.98540),
    'gwangjang': (37.57019, 126.99950),
    'myeongdong': (37.56360, 126.98500),
    'seongsu': (37.54398, 127.05400),
    'mangwon': (37.55662, 126.90605),
    'noryangjin': (37.51472, 126.93774),
    'busan-station': (35.11510, 129.04220),
    'nampo-jagalchi': (35.09800, 129.02850),
    'yeongdo': (35.08300, 129.06000),
    'haeundae': (35.15929, 129.15861),
    'gwangalli': (35.15089, 129.11678),
}
SEOUL_SLUGS = ('seochon', 'anguk-insadong-ikseon', 'gwangjang', 'myeongdong', 'seongsu', 'mangwon', 'noryangjin')
BUSAN_SLUGS = ('busan-station', 'nampo-jagalchi', 'yeongdo', 'haeundae', 'gwangalli')


def haversine_km(lat1, lng1, lat2, lng2):
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = math.radians(lat2 - lat1), math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 6371.0 * 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def city_refs_for(day_id, stop):
    pl = (stop.get('place') or '').lower()
    if day_id in ('d5', 'd6') or (day_id == 'd4' and 'mobv' not in pl and 'brunch' not in pl) or (day_id == 'd7' and 'cochonnet' in pl):
        slugs = BUSAN_SLUGS
    else:
        slugs = SEOUL_SLUGS
    refs = [AREA_CENTRES[s] for s in slugs]
    for p in DAYS.get(day_id, {}).get('map_pins', []):
        if any(haversine_km(p['lat'], p['lng'], r[0], r[1]) < 30 for r in refs) or day_id == 'd8':
            refs.append((p['lat'], p['lng']))
    return refs


def check_meal_geo(where, s, day_id):
    geo = s.get('geo')
    if not isinstance(geo, list) or not geo:
        err(where + ': missing or empty geo list')
        return
    refs = city_refs_for(day_id, s)
    for idx, g in enumerate(geo):
        gw = '%s geo[%d]' % (where, idx)
        if not g.get('name') or 'name_ko' not in g or not isinstance(g['name_ko'], str):
            err(gw + ': missing name or name_ko')
        lat, lng = g.get('lat'), g.get('lng')
        if not isinstance(lat, (int, float)) or not isinstance(lng, (int, float)) or not in_korea(lat, lng):
            err(gw + ': invalid or out-of-Korea lat/lng')
            continue
        if g.get('precision') not in ('exact', 'area'):
            err(gw + ': invalid precision %r' % (g.get('precision'),))
        if g.get('source') not in ('osm-nominatim', 'osm-overpass', 'area-centre', 'naver-place'):
            err(gw + ': invalid source %r' % (g.get('source'),))
        if g.get('role') not in ('primary', 'backup'):
            err(gw + ': invalid role %r' % (g.get('role'),))
        if g.get('precision') == 'exact':
            min_d = min(haversine_km(lat, lng, r[0], r[1]) for r in refs)
            if min_d > 6.0:
                err('%s: exact coord (%.5f, %.5f) is %.2f km from relevant refs (> 6 km)' % (gw, lat, lng, min_d))


def is_name_only_meal(day_id, s):
    # d3 Yukjeup dinner uses name-only backups without links or unverified coords.
    return day_id == 'd3' and 'yukjeup gwanriso' in (s.get('place') or '').lower()


DAYS = {day['id']: day for day in d['days']}

for day in d['days']:
    for i, s in enumerate(day['stops']):
        where = '%s stop %d (%s)' % (day['id'], i, s['place'])
        nav = s.get('nav')
        needs_nav = s['type'] in ('activity', 'hotel') or (s['type'] == 'transport')
        if needs_nav and not nav:
            err(where + ': no nav')
        if nav:
            if not nav.get('name') or not nav.get('name_ko'):
                err(where + ': nav missing name/name_ko')
            if 'lat' in nav and not in_korea(nav['lat'], nav['lng']):
                err(where + ': nav outside Korea')
        if s['type'] == 'meal' and 'eaten' not in (s.get('place') or '').lower():
            name_only = is_name_only_meal(day['id'], s)
            bk = s.get('backups') or []
            if not bk or not s.get('nearby_query'):
                err(where + ': meal without backups / nearby_query')
            for x in bk:
                if not x.get('name') or (not name_only and not x.get('query')):
                    err(where + ': backup missing name/query')
            if not name_only:
                check_meal_geo(where, s, day['id'])
    pb = day.get('plan_b')
    if pb:
        for i, s in enumerate(pb.get('stops') or []):
            if s.get('type') == 'meal' and 'eaten' not in (s.get('place') or '').lower():
                check_meal_geo('%s plan_b stop %d (%s)' % (day['id'], i, s.get('place')), s, day['id'])
    for p in day.get('map_pins', []):
        if not in_korea(p['lat'], p['lng']):
            err('%s pin %s outside Korea' % (day['id'], p['key']))

# agreed plan fixes
ktx = [s for s in DAYS['d4']['stops'] if s['place'] == 'KTX Seoul → Busan']
if not ktx or ktx[0]['time'] != '13:18–15:59' or ktx[0]['booking_status'] != 'Booked':
    err('d4 KTX not 13:18–15:59 Booked')
if DAYS['d4']['stops'][0]['type'] != 'meal':
    err('d4 should start with breakfast')
if any('Wangbijib' in s['place'] for s in DAYS['d9']['stops']):
    err('d9 still has the Wangbijib dinner')
if sum(1 for s in DAYS['d9']['stops'] if s['type'] == 'meal' and 'dinner' in s['place'].lower()) != 1:
    err('d9 should have exactly one dinner')
opt = sorted(day['id'] for day in d['days'] for s in day['stops'] if s.get('optional'))
if opt != ['d2', 'd3', 'd6', 'd7']:
    err('optional tags wrong: %s' % opt)
hy = [s for s in DAYS['d8']['stops'] if s['place'] == 'The Hyundai Seoul']
if not hy:
    err('d8 missing The Hyundai Seoul stop')
elif hy[0]['nav']['lng'] > 126.95:
    err('The Hyundai Seoul is not in Yeouido')
hy_pins = [p for p in DAYS['d8']['map_pins'] if p['name'] == 'The Hyundai Seoul']
if not hy_pins:
    err('d8 missing The Hyundai Seoul pin')
elif any(p['lng'] > 126.95 for p in hy_pins):
    err('d8 Hyundai pin not in Yeouido')
booked = sorted(set(s['place'] for day in d['days'] for s in day['stops']
                    if s.get('booking_status') == 'Booked' and s['type'] not in ('hotel', 'flight')))
if booked != ['Haircut at Bellarsi The Blue, Seochon', 'KTX Seoul → Busan']:
    err('unexpected Booked non-stay stops: %s' % booked)
if not d.get('first_timer'):
    err('first_timer checklist missing')

# must-eat by area
me = d.get('must_eat')
if not me:
    err('must_eat missing')
else:
    def keys(o):
        if isinstance(o, dict):
            for k, v in o.items():
                yield k
                yield from keys(v)
        elif isinstance(o, list):
            for v in o:
                yield from keys(v)

    txt = json.dumps(me, ensure_ascii=False)
    for k in ('internal_notes', 'clashes'):
        if k in set(keys(me)):
            err('must_eat contains the internal key ' + k)
    if 'INTERNAL' in txt:
        err('must_eat contains INTERNAL')
    for word in ('Airbnb', 'Ogin-dong'):  # Oginejip etc. are restaurant names and are fine
        if word in txt:
            err('must_eat contains private word: ' + word)
    areas = me.get('areas') or []
    if len(areas) != 12:
        err('must_eat: %d areas, expected 12' % len(areas))
    used, total = set(), 0
    for a in areas:
        aw = 'must_eat area %s' % a.get('slug')
        for k in ('slug', 'area', 'itinerary_days'):
            if not a.get(k):
                err('%s: missing %s' % (aw, k))
        if not a.get('days') or not all(isinstance(x, int) for x in a['days']):
            err(aw + ': days must be a non-empty list of ints')
        es = a.get('entries') or []
        total += len(es)
        if not 8 <= len(es) <= 10:
            err('%s: %d entries, expected 8-10' % (aw, len(es)))
        if [e.get('rank') for e in es] != list(range(1, len(es) + 1)):
            err(aw + ': ranks are not 1..n in order')
        if [e.get('rank') for e in es if e.get('highlight')] != [1, 2, 3]:
            err(aw + ': highlight must be exactly ranks 1, 2, 3')
        imgs = [e.get('image') for e in es]
        if len(set(imgs)) != len(imgs):
            err(aw + ': duplicate image within the area')
        for e in es:
            where = '%s #%s' % (aw, e.get('rank'))
            for k in ('name_en', 'name_ko', 'category', 'tips', 'alt', 'image_note', 'pros', 'cons'):
                if not e.get(k):
                    err('%s: missing %s' % (where, k))
            if not isinstance(e.get('dishes'), list):
                err(where + ': dishes must be a list (may be empty)')
            if not isinstance(e.get('review_sources'), list):
                err(where + ': review_sources must be a list')
            if len(e.get('ratings') or []) != 3:
                err(where + ': expected 3 ratings')
            for r in e.get('ratings') or []:
                if r.get('score') == 0:
                    err(where + ': score 0 (use null)')
            if 'CLASH' in (e.get('tips') or ''):
                err(where + ': tips contain internal CLASH marker')
            if re.search(r'\b\d+호\b', e.get('tips') or ''):
                err(where + ': tips contain a unit/floor/room number')
            img = e.get('image', '')
            used.add(img)
            if not img.startswith('assets/must-eat/') or not os.path.exists(img):
                err('%s: image missing or not under assets/must-eat/: %s' % (where, img))
            c = e.get('credit') or {}
            for k in ('author', 'licence', 'licence_url', 'source_url'):
                if not c.get(k):
                    err('%s: credit missing %s' % (where, k))
            g = e.get('geo')
            if not isinstance(g, dict):
                err(where + ': missing geo')
            else:
                lat, lng = g.get('lat'), g.get('lng')
                if not isinstance(lat, (int, float)) or not isinstance(lng, (int, float)) or not in_korea(lat, lng):
                    err(where + ': geo invalid or out-of-Korea lat/lng')
                elif g.get('precision') == 'exact' and a.get('slug') in AREA_CENTRES:
                    clat, clng = AREA_CENTRES[a['slug']]
                    dist = haversine_km(lat, lng, clat, clng)
                    if dist > 6.0:
                        err('%s: exact geo (%.5f, %.5f) is %.2f km from %s (> 6 km)' % (where, lat, lng, dist, a['slug']))
                if g.get('precision') not in ('exact', 'area'):
                    err(where + ': geo invalid precision %r' % (g.get('precision'),))
                if g.get('source') not in ('osm-nominatim', 'osm-overpass', 'area-centre', 'naver-place'):
                    err(where + ': geo invalid source %r' % (g.get('source'),))
    if total != 117:
        err('must_eat: %d entries, expected 117' % total)
    if os.path.isdir('assets/must-eat'):
        for f in sorted(os.listdir('assets/must-eat')):
            if 'assets/must-eat/' + f not in used:
                err('orphan image not referenced by any entry: ' + f)

# wet-weather plan
ww = d.get('wet_weather')
if not ww:
    err('wet_weather missing')
else:
    fs = ww.get('forecast_summary') or {}
    for k in ('checked_at', 'source', 'seoul', 'busan'):
        if not fs.get(k):
            err('wet_weather.forecast_summary missing ' + k)
    ww_days = ww.get('days') or []
    if [x.get('id') for x in ww_days] != ['d%d' % i for i in range(1, 11)]:
        err('wet_weather.days must be d1..d10 in order')
    for wd in ww_days:
        wid = wd.get('id', '?')
        if wd.get('rain_risk') not in ('low', 'medium', 'high'):
            err('%s: invalid rain_risk %r' % (wid, wd.get('rain_risk')))
        if not wd.get('summary'):
            err('%s: missing wet summary' % wid)
        if not wd.get('stops'):
            err('%s: missing wet stops' % wid)
        for i, s in enumerate(wd.get('stops') or []):
            for k in ('place', 'type', 'time'):
                if not s.get(k):
                    err('%s wet stop %d: missing %s' % (wid, i, k))
            if s.get('type') == 'meal' and 'eaten' not in (s.get('place') or '').lower():
                if not is_name_only_meal(wid, s):
                    check_meal_geo('%s wet stop %d (%s)' % (wid, i, s.get('place')), s, wid)

    def all_keys(o):
        if isinstance(o, dict):
            for k, v in o.items():
                yield k
                yield from all_keys(v)
        elif isinstance(o, list):
            for v in o:
                yield from all_keys(v)

    wtxt = json.dumps(ww, ensure_ascii=False)
    for k in ('internal_notes', 'clashes'):
        if k in set(all_keys(ww)):
            err('wet_weather contains internal key ' + k)
    if 'INTERNAL' in wtxt:
        err('wet_weather contains INTERNAL')
    if re.search(r'https?://(?:www\.)?airbnb\.', wtxt, re.I):
        err('wet_weather contains airbnb listing URL')
    if re.search(r'ogin[-a-z0-9 ]*gil|옥인길', wtxt, re.I):
        err('wet_weather contains Ogin-gil street address')
    if re.search(r'\bSoy(?!ang\b)[a-z]{2,}\b', wtxt):
        err('wet_weather contains potential host name Soy*')

if errors:
    print('\n'.join('FAIL ' + e for e in errors))
    sys.exit(1)
print('data ok')
