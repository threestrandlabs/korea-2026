#!/usr/bin/env python3
"""8 Dec plan changes, run once (meta marker):
- D6: Beach Train replaces the sold-out sky capsule.
- D9: Chiikawa Clinic pop-up (booking restrictions) -> permanent Chiikawa Shop, Yongsan I'Park Mall,
  between the Yeouido sunset and Noryangjin (1 stop on Line 1).
- D2: salon text matches the booking (one of you perm + colour, the other iron perm).
"""
import json

d = json.load(open('data.json', encoding='utf-8'))
if d['meta'].get('beachtrain_shop'):
    raise SystemExit('already applied')
days = {x['id']: x for x in d['days']}


def stop(did, place):
    return next(s for s in days[did]['stops'] if s['place'] == place)


# ---- D2 salon text ----
salon = stop('d2', 'Haircut at Bellarsi The Blue, Seochon')
salon['description'] = ('Booked for 2. As booked: one of you gets a men\'s down perm, cut and colour, the other a men\'s iron perm '
                        '(you can change it on the day). Show reference photos; handy words: 투블럭, 가르마, 다운펌, 다크 브라운. '
                        'On the 2nd floor, 3 min walk from Gyeongbokgung Stn Exit 2. Perm + colour can run to about 17:00.')
salon['cost_text'] = 'About ₩165,000–187,000 (S$159.11–S$180.33) for perm + cut + colour, as quoted on the booking page; iron perm priced separately'

# ---- D6 Beach Train ----
d6 = days['d6']
bt = stop('d6', 'Blueline Park sky capsule')
for k in ('booking_links',):
    bt.pop(k, None)
bt.update({
    'time': '11:45–12:45',
    'emoji': '🚃',
    'place': 'Blueline Park Beach Train (Songjeong → Mipo)',
    'description': 'Short taxi from the temple to Songjeong Station (about 10 min), then ride the seaside train all the way '
                   'to Mipo at the Haeundae end, with sea-facing seats. Optional: hop off at Cheongsapo for the red and white '
                   'lighthouses and the skywalk, then catch the next train. You end right by Haeundae for lunch.',
    'cost_text': 'About ₩7,000 pp one ride; multi-ride passes cost more (confirm at the booth)',
    'cost_krw': {'min': 7000, 'max': 16000},
    'vs_singapore': None,
    'booking_status': 'No booking needed',
    'booking_note': 'Buy at the station booth for the next train (every 30–40 min). The sky capsule above it was sold out; '
                    'if a capsule ticket turns up, it runs Cheongsapo → Mipo on the same stretch.',
    'nav': {'name': 'Blueline Park Songjeong Station', 'name_ko': '블루라인파크 송정정거장'},
})
d6['title'] = 'Sea temple, Beach Train, Haeundae night'
d6['area'] = 'East Busan coast (Haedong Yonggungsa → Beach Train → Haeundae → Centum Spa Land optional)'
d6['planning_summary'] = d6['planning_summary'].replace('Blueline Park sky capsule', 'Blueline Beach Train (Songjeong → Mipo)')
for p in d6['map_pins']:
    if p['key'] == 'blueline':
        p.update({'name': 'Cheongsapo (Beach Train stop)', 'name_ko': '청사포정거장'})
for x in d6['directions']:
    if x['label'] == 'B':
        x.update({'to': 'Beach Train / Haeundae', 'to_ko': '송정정거장·해운대', 'modes': ['Taxi', 'Beach Train'],
                  'steps': ['Kakao T from the temple to Blueline Park Songjeong Station (about 10 min).',
                            'Beach Train to Mipo (Haeundae end); walk 5–10 min to the beach and lunch.'],
                  'time': '40–60 min with the ride', 'fare': 'Taxi estimate ₩6,000–10,000 + train about ₩7,000 pp'})
d['photo_library']['blueline']['caption'] = 'Blueline Park, Haeundae: sky capsules above, the Beach Train track below'

# ---- D9 Chiikawa Shop ----
d9 = days['d9']
hy = stop('d9', 'The Hyundai Seoul')
hy['time'] = '15:15–16:45'
hy['description'] = hy['description'].replace(
    'Global Desk 6F first for the free Korean Air souvenir set, then your Chiikawa Clinic slot on 5F. ', '')
shop = stop('d9', 'Chiikawa Clinic pop-up (Wave Seoul, 5F)')
shop.clear()
shop.update({
    'time': '18:00–19:00',
    'emoji': '🐹',
    'place': 'Chiikawa Shop, Yongsan I\'Park Mall',
    'type': 'activity',
    'description': 'Korea\'s first official permanent Chiikawa store (opened Feb 2026), inside I\'Park Mall right at Yongsan Station. '
                   'Plush toys and goods without the pop-up\'s booking rules. From Yeouido: taxi about 15 min. '
                   'Afterwards Noryangjin is just 1 stop on Line 1.',
    'restaurant': None,
    'cost_text': None,
    'cost_krw': None,
    'vs_singapore': None,
    'booking_status': 'No booking needed',
    'booking_note': 'Normally walk-in. On some busy dates it has used Naver reservations only: check I\'Park Mall / Chiikawa Korea notices a few days before. Ask the mall info desk for the floor.',
    'photos': [],
    'nav': {'name': 'I\'Park Mall Yongsan (Chiikawa Shop)', 'name_ko': '아이파크몰 용산점', 'lat': 37.5294, 'lng': 126.9649},
})
dinner = stop('d9', 'Farewell dinner: Noryangjin Fish Market sashimi')
dinner['time'] = '19:15–20:45'
order = ['Mangwon Market lunch', 'Yeonnam-dong cafés', 'Hongdae shops', 'The Hyundai Seoul',
         'Sunset at Yeouido Hangang Park', 'Chiikawa Shop, Yongsan I\'Park Mall',
         'Farewell dinner: Noryangjin Fish Market sashimi']
by = {s['place']: s for s in d9['stops']}
assert sorted(by) == sorted(order), sorted(by)
d9['stops'] = [by[p] for p in order]
d9['title'] = 'Hongdae, river sunset, Chiikawa Shop, farewell sashimi'
d9['area'] = 'Myeongdong / Chungmuro base → Mangwon, Hongdae, The Hyundai Seoul, Yeouido, Yongsan, Noryangjin'
d9['planning_summary'] = ('Mangwon Market lunch → Yeonnam-dong cafés → Hongdae → The Hyundai Seoul (collect the KE souvenir set '
                          'at the Global Desk, 6F) → sunset at Yeouido Hangang Park → Chiikawa Shop at Yongsan I\'Park Mall → '
                          'farewell sashimi at Noryangjin (1 stop on Line 1) → home to pack for the 18:35 flight tomorrow.')
pins = d9['map_pins']
for p in pins:
    if p['key'] == 'noryangjin':
        p['order'] = 7
pins.append({'order': 6, 'key': 'yongsan', 'name': 'Chiikawa Shop, Yongsan I\'Park Mall', 'name_ko': '아이파크몰 용산점',
             'lat': 37.5294, 'lng': 126.9649})
pins.sort(key=lambda p: p['order'])
dirs = [x for x in d9['directions'] if x['label'] != 'D']
new = [
    {'label': 'D', 'from': 'Yeouido Hangang Park', 'from_ko': '여의도한강공원', 'to': 'Yongsan I\'Park Mall', 'to_ko': '아이파크몰 용산점',
     'modes': ['Taxi', 'or subway'], 'steps': ['Kakao T across the river to Yongsan Station / I\'Park Mall, about 15 min.',
                                               'Or subway via Naver Map (Line 5 / Line 1), about 25–30 min.'],
     'time': '15–30 min', 'fare': 'Taxi estimate ₩8,000–12,000; subway ~₩1,550', 'check': 'Taxi estimate.',
     'kakao_url': None, 'naver_url': None},
    {'label': 'E', 'from': 'Yongsan', 'from_ko': '용산', 'to': 'Noryangjin Fish Market', 'to_ko': '노량진수산시장',
     'modes': ['Line 1'], 'steps': ['Line 1 from Yongsan, 1 stop to Noryangjin, then follow the signs / overpass to the fish market.'],
     'time': '10–15 min', 'fare': '~₩1,550 (S$1.49)', 'check': None, 'kakao_url': None, 'naver_url': None},
]
for x in dirs:
    if x['label'] == 'E':
        x['label'] = 'F'
d9['directions'] = [x for x in dirs if x['label'] < 'D'] + new + [x for x in dirs if x['label'] > 'E']

d['meta']['beachtrain_shop'] = True
json.dump(d, open('data.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
open('data.json', 'a').write('\n')
print('updated d2, d6, d9')
