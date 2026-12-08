#!/usr/bin/env python3
"""Add the by-area must-eat section (data.json "must_eat") and copy its photos. Re-runnable.

Usage: python3 tools/add_must_eat.py [must-eat-by-area.json] [images_dir]
Drops internal_notes, clashes and the per-entry duplicates (area, itinerary_day, carried_over).
Image heights come from Pillow, with a JPEG-header fallback.
"""
import json
import os
import re
import shutil
import struct
import sys

SRC = sys.argv[1] if len(sys.argv) > 1 else '/workspace/korea-2026/must-eat-by-area.json'
IMGS = sys.argv[2] if len(sys.argv) > 2 else '/workspace/korea-2026/must-eat-images'
DEST = 'assets/must-eat'

LICENCES = {'CC0': 'https://creativecommons.org/publicdomain/zero/1.0/'}
for v in ('2.0', '3.0', '4.0'):
    LICENCES['CC BY-SA ' + v] = 'https://creativecommons.org/licenses/by-sa/%s/' % v
    LICENCES['CC BY ' + v] = 'https://creativecommons.org/licenses/by/%s/' % v
PREFIX, SUFFIX = 'Photo: ', ' / Wikimedia Commons'


def credit(e):
    c = e['image_credit']
    if not c.startswith(PREFIX) or SUFFIX not in c:
        raise SystemExit('unparseable image_credit: %r' % c)
    author = c[len(PREFIX):c.rindex(SUFFIX)]
    licence = c.rsplit(' / ', 1)[1]
    if licence not in LICENCES:
        raise SystemExit('unrecognised licence %r for %s' % (licence, e['name_en']))
    return {'author': author, 'licence': licence, 'licence_url': LICENCES[licence],
            'source_url': e['image_source_url']}


def jpeg_size(path):
    # Fallback without Pillow: walk the JPEG segments to the first SOFn marker.
    with open(path, 'rb') as f:
        b = f.read()
    i = 2
    while i < len(b):
        if b[i] != 0xFF:
            raise SystemExit('bad JPEG %s' % path)
        m = b[i + 1]
        if 0xC0 <= m <= 0xCF and m not in (0xC4, 0xC8, 0xCC):
            h, w = struct.unpack('>HH', b[i + 5:i + 9])
            return w, h
        i += 2 + struct.unpack('>H', b[i + 2:i + 4])[0]
    raise SystemExit('no size in %s' % path)


def size(path):
    try:
        from PIL import Image
        return Image.open(path).size
    except ImportError:
        return jpeg_size(path)


def days(itinerary_days):
    out = set()
    for s in itinerary_days:
        m = re.match(r'Days? (\d+)(?:[–-](\d+))?', s)
        if not m:
            raise SystemExit('unparseable itinerary day: %r' % s)
        out.update(range(int(m[1]), int(m[2] or m[1]) + 1))
    return sorted(out)


def tidy_tips(t):
    # Internal 'CLASH: ... clashes with: X' -> reader-friendly warning, ending in a full stop.
    return re.sub(r'CLASH: (.*?) clashes with: (.*?)\.?(?= About \d| *$)', r'⚠️ \1 clashes with \2.', t)


def alt(note):
    a = re.sub(r', not of this (shop|stall)( \(shared image\))?\.$', '.', note).strip()
    return a if len(a) <= 140 else a[:139].rstrip() + '…'


src = json.load(open(SRC, encoding='utf-8'))
os.makedirs(DEST, exist_ok=True)
areas, files = [], set()
for a in src['areas']:
    entries = []
    for e in sorted(a['entries'], key=lambda x: x['rank']):
        f = e['image_file']
        shutil.copyfile(os.path.join(IMGS, f), os.path.join(DEST, f))
        files.add(f)
        w, h = size(os.path.join(DEST, f))
        if w != 800:
            raise SystemExit('%s is %dpx wide, expected 800' % (f, w))
        ratings = [dict(r, url=r.get('url') or '') for r in e['ratings']]
        entries.append({
            'rank': e['rank'], 'highlight': e['highlight'],
            'name_en': e['name_en'], 'name_ko': e['name_ko'], 'category': e['category'],
            'dishes': e['dishes'], 'ratings': ratings, 'pros': e['pros'], 'cons': e['cons'],
            'review_sources': e['review_sources'], 'tips': tidy_tips(e['tips']),
            'image': DEST + '/' + f, 'image_w': w, 'image_h': h,
            'alt': alt(e['image_note']), 'image_note': e['image_note'], 'credit': credit(e),
        })
    areas.append({'slug': a['area_slug'], 'area': a['area'], 'days': days(a['itinerary_days']),
                  'itinerary_days': a['itinerary_days'], 'note': a['note'], 'entries': entries})

# Remove stale copies so the folder holds exactly the referenced photos.
for f in os.listdir(DEST):
    if f not in files:
        os.remove(os.path.join(DEST, f))

d = json.load(open('data.json', encoding='utf-8'))
d['must_eat'] = {'title': src['title'], 'generated': src['generated'], 'fx': src['fx'],
                 'notes': src['notes'], 'areas': areas}
with open('data.json', 'w', encoding='utf-8') as out:
    out.write(json.dumps(d, ensure_ascii=False, indent=2) + '\n')
print('must_eat added: %d areas, %d entries, %d photos' % (
    len(areas), sum(len(a['entries']) for a in areas), len(files)))
