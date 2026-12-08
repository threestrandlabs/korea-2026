#!/usr/bin/env python3
"""Sanity checks for data.json: python3 tools/check_data.py (exit 1 on failure)."""
import json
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
if booked != ['Hair at Bellarsi The Blue, Seochon', 'KTX Seoul → Busan']:
    err('unexpected Booked non-stay stops: %s' % booked)
salon = [s for s in DAYS['d2']['stops'] if 'Bellarsi' in s['place']]
if not salon or not salon[0]['time'].startswith('14:00') or salon[0]['booking_status'] != 'Booked':
    err('d2 salon not 14:00 Booked')
gbg = [s for s in DAYS['d2']['stops'] if s['place'] == 'Gyeongbokgung Palace'][0]
if int(gbg['time'].split('–')[1].split(':')[0]) > 16:
    err('d2 palace must end before winter closing')
if not d.get('first_timer'):
    err('first_timer checklist missing')

if errors:
    print('\n'.join('FAIL ' + e for e in errors))
    sys.exit(1)
print('data ok')
