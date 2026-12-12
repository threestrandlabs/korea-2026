#!/usr/bin/env python3
"""Sanity checks for data.json: python3 tools/check_data.py (exit 1 on failure)."""
import json
import os
import re
import sys

d = json.load(open('data.json', encoding='utf-8'))
errors = []


def err(msg):
    errors.append(msg)


def in_korea(lat, lng):
    return 33 <= lat <= 39 and 124 <= lng <= 132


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
        if s['type'] == 'meal':
            bk = s.get('backups') or []
            if not bk or not s.get('nearby_query'):
                err(where + ': meal without backups / nearby_query')
            for x in bk:
                if not x.get('name') or not x.get('query'):
                    err(where + ': backup missing name/query')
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
hy = [s for s in DAYS['d9']['stops'] if s['place'] == 'The Hyundai Seoul'][0]
if hy['nav']['lng'] > 126.95:
    err('The Hyundai Seoul is not in Yeouido')
for p in DAYS['d9']['map_pins']:
    if p['name'] == 'The Hyundai Seoul' and p['lng'] > 126.95:
        err('d9 Hyundai pin not in Yeouido')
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
