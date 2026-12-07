#!/usr/bin/env python3
"""7 Dec 2026 edit: Chiikawa day at Everland (D8), Chiikawa Clinic pop-up (D9),
hair salon on D2 (Bukchon/Ikseon move to D3), Namsan moves to D7.
Run once from the repo root: python3 tools/edit_chiikawa_day.py
"""
import copy
import json
import sys

PATH = 'data.json'
d = json.load(open(PATH, encoding='utf-8'))
if d['meta'].get('chiikawa_day_edit'):
    sys.exit('already applied')
d['meta']['chiikawa_day_edit'] = '2026-12-07'
DAYS = {x['id']: x for x in d['days']}


def find(day, prefix):
    for s in DAYS[day]['stops']:
        if s['place'].startswith(prefix):
            return s
    raise KeyError((day, prefix))


def query(name, q):
    return {'name': name, 'name_ko': q}


def b(name, q, note):
    return {'name': name, 'query': q, 'note': note}


def stop(time, emoji, place, typ, desc, status, note=None, nav=None, **extra):
    s = {'time': time, 'emoji': emoji, 'place': place, 'type': typ, 'description': desc,
         'restaurant': None, 'cost_text': None, 'cost_krw': None, 'vs_singapore': None,
         'booking_status': status, 'booking_note': note, 'photos': []}
    if nav:
        s['nav'] = nav
    s.update(extra)
    return s


def direction(label, frm, to, modes, steps, time=None, fare=None, check=None):
    return {'label': label, 'from': frm, 'from_ko': '', 'to': to, 'to_ko': '', 'modes': modes, 'steps': steps,
            'time': time, 'fare': fare, 'check': check, 'kakao_url': None, 'naver_url': None}


# ======================= Day 2: salon morning, palace afternoon =======================
d2 = DAYS['d2']
hanbok, palace, lunch = find('d2', 'Hanbok'), find('d2', 'Gyeongbokgung'), find('d2', 'Lunch')
bukchon, ikseon = find('d2', 'Bukchon'), find('d2', 'Ikseon')
rest = [s for s in d2['stops'] if s not in (hanbok, palace, lunch, bukchon, ikseon)]
salon = stop('10:00–12:30', '💇', 'Hair makeover in Myeongdong', 'activity',
             'Fresh start for the trip. Book an English-speaking stylist ahead (Creatrip or the salon\'s own booking). '
             'From the hanok: Line 3 Gyeongbokgung → Chungmuro (4 stops) or a 15–20 min taxi.',
             'Needs booking',
             'Pick one salon below and book a 10:00 slot; ask for an English-speaking designer. Deposits from ₩5,000.',
             query('Park Jun Beauty Lab Myeongdong', '박준뷰티랩 명동'),
             restaurant='Park Jun Beauty Lab (main pick) or a backup below',
             backups=[b('JUNO Hair Myeongdong', '준오헤어 명동', 'English-speaking designers at many branches; deposit from ₩5,000.'),
                      b('LEEKAJA Hair Myeongdong', '이가자헤어비스 명동', 'Consultation + scalp spa; ₩5,000 deposit.')],
             backups_label='Other salons nearby')
lunch['time'] = '12:45'
lunch['description'] = 'Head back toward the palace (taxi ~15 min) and eat near Gyeongbokgung. A bibimbap is a safe first meal.'
hanbok['time'] = '13:45'
hanbok['description'] = 'Pick a hanbok near Gyeongbokgung Stn. Wear it to get into the palace free (and show off the new hair in photos).'
palace['time'] = '14:00–16:30'
palace['description'] = 'Catch the 14:00 guard change at the main gate, then walk the big halls. Winter last entry is about an hour before closing: be inside by 16:00.'
d2['stops'] = [salon, lunch, hanbok, palace] + rest
d2['title'] = 'Hair makeover, palace in hanbok, lanterns'
d2['area'] = 'Myeongdong salon → Gyeongbokgung → Gwanghwamun → Cheonggyecheon → Gwangjang'
d2['walking'] = 'About 5–6 km walking (estimate)'
d2['planning_summary'] = ('Morning hair makeover in Myeongdong → lunch near the palace → hanbok → Gyeongbokgung (14:00 guard change) → '
                          'Gwanghwamun Square lights → Cheonggyecheon lanterns → Gwangjang Market dinner (cash) → optional Naksan night walk. '
                          'Bukchon and Ikseon moved to Day 3, next to Changdeokgung.')
d2['map_pins'] = [p for p in d2['map_pins'] if p['key'] not in ('bukchon', 'insadong', 'ikseon')]
for i, p in enumerate(d2['map_pins']):
    p['order'] = i + 1
old_dirs = {x['label']: x for x in d2['directions']}
new_dirs = [
    direction('A', 'Seochon hanok', 'Myeongdong salon', ['Subway', 'Taxi'],
              ['Walk to Gyeongbokgung Stn → Line 3 toward Ogeum, 4 stops to Chungmuro, then walk into Myeongdong.',
               'Or taxi, about 15–20 min. Use the 🚇 Go (Naver) button on the salon stop for the exact route.'],
              '20–25 min', 'Subway about ₩1,550; taxi estimate'),
    direction('B', 'Myeongdong', 'Gyeongbokgung (lunch + hanbok)', ['Taxi', 'Subway'],
              ['Taxi about 15 min, or Line 4 Myeongdong → Chungmuro, then Line 3 to Gyeongbokgung.'], '15–25 min'),
]
for lab in ('D', 'E', 'F', 'G', 'H'):
    x = old_dirs[lab]
    if lab == 'D':
        x['from'] = 'Gyeongbokgung'
        x['steps'] = ['Walk out of the palace main gate (Gwanghwamun) straight onto Gwanghwamun Square, about 5 min.']
        x['time'] = '5 min'
    new_dirs.append(x)
for i, x in enumerate(new_dirs):
    x['label'] = 'ABCDEFG'[i]
d2['directions'] = new_dirs

# ======================= Day 3: Bukchon + Ikseon after Changdeokgung =======================
d3 = DAYS['d3']
seochon_lanes = find('d3', 'Seochon lanes')
bukchon['time'] = '14:30–15:45'
bukchon['description'] = 'Right next to Changdeokgung. Old wooden houses on a hill. People live here: talk quietly. Visitors allowed 10:00–17:00.'
ikseon['time'] = '16:00–17:00'
ikseon['place'] = 'Ikseon-dong cafés'
ikseon['description'] = 'Tiny hanok lanes full of cafés. A good warm-up stop before Insadong.'
i = d3['stops'].index(seochon_lanes)
d3['stops'][i:i + 1] = [bukchon, ikseon]
find('d3', 'Light Insadong')['time'] = '17:00–18:30'
d3['title'] = 'Changdeokgung, Bukchon, Ikseon, Insadong'
d3['planning_summary'] = ('Tongin Market breakfast → Changdeokgung (+ Secret Garden optional) → lunch near Anguk → Bukchon Hanok Village → '
                          'Ikseon-dong cafés → Insadong craft shops → dinner in Seochon / Jongno → optional Bugak Skyway night view.')
pins3 = [p['key'] for p in d3['map_pins']]
if 'bukchon' not in pins3:
    bp = {'order': 0, 'key': 'bukchon', 'name': 'Bukchon Hanok Village', 'name_ko': '북촌한옥마을', 'lat': 37.58239, 'lng': 126.98586}
    idx = pins3.index('changdeokgung') + 1
    d3['map_pins'].insert(idx, bp)
    for j, p in enumerate(d3['map_pins']):
        p['order'] = j + 1
for x in d3['directions']:
    if x['label'] == 'C':
        x['to'] = 'Bukchon → Ikseon-dong → Insadong'
        x['modes'] = ['Walk']
        x['steps'] = ['From Changdeokgung walk uphill into Bukchon (about 10 min).',
                      'Walk down to Ikseon-dong (about 15 min), then Insadong is 5–10 min away.',
                      'Back to Seochon later: taxi about 10 min, or Line 3 Anguk → Gyeongbokgung.']
        x['time'] = 'Short walks'

# ======================= Day 7: Namsan replaces Seoullo =======================
d7 = DAYS['d7']
d8 = DAYS['d8']
namsan = copy.deepcopy(find('d8', 'Namsan'))
namsan['time'] = '17:00–18:45'
namsan['optional'] = True
namsan['description'] = ('Walk through Myeongdong to the Namsan cable car (about 15 min from the stay), ride up for dusk views and the city lights, '
                         'then come back down for dinner. ' + (namsan.get('description') or ''))
seoullo = find('d7', 'Seoullo')
d7['stops'][d7['stops'].index(seoullo)] = namsan
find('d7', 'Dinner in Myeongdong')['time'] = '19:00'
d7['map_pins'] = [p for p in d7['map_pins'] if p['key'] != 'seoullo'] + \
    [dict(next(p for p in d8['map_pins'] if p['key'] == 'namsan'), order=len(d7['map_pins']))]
for x in d7['directions']:
    if x['label'] == 'D':
        x.update({'from': 'Chungmuro stay / Myeongdong', 'to': 'Namsan cable car / N Seoul Tower', 'modes': ['Walk', 'Cable car'],
                  'steps': ['Walk through Myeongdong to the Namsan cable car lower station (about 15 min, uphill at the end).',
                            'Cable car up, about 3 min. Back down the same way for dinner in Myeongdong.'],
                  'time': '15 min walk + cable car', 'fare': 'Cable car round trip ₩15,000 (2026, Visit Seoul)'})
d7['note'] = (d7.get('note') or '').replace('Seoullo 7017', 'Namsan Tower')
d7['planning_summary'] = (d7.get('planning_summary') or '').replace('Seoullo 7017', 'Namsan Tower at dusk').replace('Seoullo', 'Namsan')

# ======================= Day 8: Chiikawa day at Everland =======================
old_stops = d8['stops']
old_dirs = d8['directions']
bbq = find('d8', 'Korean BBQ')
bbq['time'] = '20:00'
bbq['description'] = 'Back from Everland on the shuttle, straight to Korean BBQ in Myeongdong, a short walk from the stay.'
CB = query('Caribbean Bay', '캐리비안베이')
EV = query('Everland', '에버랜드')
d8['stops'] = [
    stop('9:00–9:20', '🚌', 'Shuttle to Everland (Myeongdong Stn Exit 1)', 'transport',
         'Walk 5–10 min from the stay to Myeongdong Stn Exit 1. The shuttle leaves about 9:20 and takes about an hour. '
         'Pack swimwear, a towel and a plastic bag for wet things.',
         'Needs booking', 'Book a round-trip Everland/Caribbean Bay shuttle (about ₩12,000 return; Creatrip / Pelago / KKday). '
         'Check the exact stop and return time on your ticket.', query('Myeongdong Stn Exit 1', '명동역 1번출구')),
    stop('10:30–13:30', '♨️', 'Chiikawa Winter Spa at Caribbean Bay', 'activity',
         'Chiikawa-themed winter spa (3 Dec 2026 – 1 Mar 2027): six character saunas, a hinoki bath with Chiikawa sculptures, '
         'a warm lazy river and photo spots. Limited Chiikawa goods are released from mid-December.',
         'Needs booking', 'Buy the Caribbean Bay ticket online (foreigner e-tickets are cheaper than the gate). Spa hours and prices for the '
         'event were not published when checked (7 Dec): confirm on the official site. Winter weekends listed to 18:00.',
         CB),
    stop('13:30', '🍜', 'Lunch at the resort', 'meal',
         'Eat inside Caribbean Bay or at Everland after you cross over.', 'No booking needed', None, EV,
         backups=[b('Everland restaurants', '에버랜드 식당', 'Food courts and snack stands throughout the park.'),
                  b('Caribbean Bay food court', '캐리비안베이 푸드코트', 'Eat before leaving the spa.')],
         nearby_query='에버랜드 맛집'),
    stop('14:30–17:30', '🎄', 'Everland: Chiikawa "Holiday Wish" festival', 'activity',
         'Everland\'s Chiikawa winter festival starts 19 Dec. Same-day Caribbean Bay visitors get free Everland entry. '
         'Hunt for the Everland-only Chiikawa goods and the Christmas lights at dusk.',
         'No booking needed', 'Free same day with your Caribbean Bay ticket (bring the ticket). Some outdoor rides may not run in winter.', EV),
    stop('18:00', '🚌', 'Shuttle back to Myeongdong', 'transport',
         'Take the return shuttle at the time on your ticket (about an hour). Taxi back is expensive.',
         'Needs booking', 'Part of the round-trip shuttle booking.', query('Myeongdong Stn', '명동역')),
    bbq,
]
d8['title'] = 'Chiikawa day: winter spa + Everland'
d8['area'] = 'Myeongdong → Caribbean Bay + Everland (Yongin) → Myeongdong'
d8['walking'] = 'About 5–7 km walking inside the resort (estimate)'
d8['rides'] = 'Round-trip shuttle bus (about 1 h each way)'
d8['note'] = ('Sunday: expect crowds, so arrive early at the spa. Bring passport, swimwear and a towel. '
              'Namsan Tower moved to Day 7 evening. The old Seongsu / Seoul Forest / Goto Mall day is kept below as Plan B.')
d8['planning_summary'] = ('9:20 shuttle from Myeongdong → Chiikawa Winter Spa at Caribbean Bay → lunch → Everland Chiikawa festival (free same day) → '
                          'shuttle back → Korean BBQ in Myeongdong.')
if 'everland' in d['photo_library']:
    d8['hero_photo'] = {'key': 'everland'}
d8['map_pins'] = [p for p in d8['map_pins'] if p['key'] == 'seoul_lastleg'] + [
    {'order': 2, 'key': 'everland', 'name': 'Everland / Caribbean Bay', 'name_ko': '에버랜드', 'lat': 37.2939, 'lng': 127.2025}]
d8['directions'] = [
    direction('A', 'Chungmuro stay', 'Myeongdong Stn Exit 1 (shuttle)', ['Walk'],
              ['Walk 5–10 min to Myeongdong Stn Exit 1. Be there by 9:10.'], '10 min'),
    direction('B', 'Myeongdong', 'Caribbean Bay / Everland', ['Shuttle bus'],
              ['Booked shuttle, about an hour. Get off at Caribbean Bay first.'], 'About 1 h', '≈₩12,000 return (shuttle booking)'),
    direction('C', 'Caribbean Bay', 'Everland', ['Resort shuttle / walk'],
              ['Same resort. Follow signs or ask staff for the in-resort shuttle to Everland.'], 'Short'),
    direction('D', 'Everland', 'Myeongdong (BBQ dinner)', ['Shuttle bus'],
              ['Return shuttle at the time on your ticket, then walk to dinner.'], 'About 1 h'),
]
pb = d8['plan_b']
for k in ('rail_bike_summary', 'everland_summary', 'other_ways_to_get_there', 'hero_photo'):
    pb.pop(k, None)
pb.update({
    'label': 'Plan B for Day 8',
    'title': 'Skip Everland: Seongsu, Seoul Forest, Goto Mall, Namsan',
    'summary': 'If the spa is sold out, it pours, or you would rather shop: the original Day 8 city day.',
    'area': 'Seongsu → Seoul Forest → Goto Mall → Myeongdong',
    'walking': 'About 7 km walking (estimate)', 'rides': 'Subway hops',
    'booking_status': 'Optional',
    'stops': [s for s in old_stops if s is not bbq],
    'directions': old_dirs,
    'notes': ['Ramura (Seongsu) needs a CatchTable booking; break 14:30–17:30.'],
})

# ======================= Day 9: Chiikawa Clinic pop-up =======================
d9 = DAYS['d9']
hy = find('d9', 'The Hyundai Seoul')
hy['time'] = '15:15–17:00'
hy['description'] = 'Global Desk 6F first for the free Korean Air souvenir set, then your Chiikawa Clinic slot on 5F. ' + hy['description']
popup = stop('16:00–16:30', '🏥', 'Chiikawa Clinic pop-up (Wave Seoul, 5F)', 'activity',
             'Hospital-themed Chiikawa pop-up: plush toys, stationery, random items, tableware and clothes. Runs 27 Nov 2026 – 10 Jan 2027.',
             'Needs booking',
             'Reservation only, no walk-ins. Round 2 opens 7 Dec 14:00 KST on PopcornD Play (web/app) for entry 11 Dec – 10 Jan. '
             'Book a 15:30 or 16:00 slot. Late by 10+ min = cancelled.',
             copy.deepcopy(hy['nav']))
d9['stops'].insert(d9['stops'].index(hy) + 1, popup)
d9['title'] = 'Hongdae, Chiikawa Clinic, river sunset, farewell sashimi'

# ======================= overview notes =======================
d['meta']['caveats'] = [c for c in d['meta']['caveats'] if 'rail-bike / Everland' not in c] + [
    'Chiikawa: Day 8 is the Chiikawa Winter Spa (Caribbean Bay) + Everland Chiikawa festival; Day 9 has the Chiikawa Clinic pop-up at The Hyundai Seoul (booked slot).']

json.dump(d, open(PATH, 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
open(PATH, 'a').write('\n')
print('ok')
