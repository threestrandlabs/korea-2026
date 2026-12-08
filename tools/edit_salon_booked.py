#!/usr/bin/env python3
"""Day 2: salon booked at Bellarsi The Blue, Seochon, 14:00 (8 Dec).

Palace and hanbok move to the morning (the palace closes 17:00 in winter).
Guarded by a meta marker so it runs once.
"""
import json

d = json.load(open('data.json', encoding='utf-8'))
if d['meta'].get('salon_booked'):
    raise SystemExit('already applied')
day = next(x for x in d['days'] if x['id'] == 'd2')
by = {s['place']: s for s in day['stops']}

hanbok = by['Hanbok rental near Gyeongbokgung Stn']
hanbok.update({
    'time': '9:00',
    'description': 'Walk in when the shops open (about 9:00) near Gyeongbokgung Stn: a weekday morning in December is quiet. '
                   'Pick a 4-hour rental so you can wear it until about 12:30. Ask for a warm inner layer or fur shawl; '
                   'wear your thermals underneath. Hanbok gets you into the palace free.',
    'cost_text': '₩15,000–30,000 (S$14.46–28.93) for 4 hours, estimate; hair styling extra',
    'cost_krw': {'min': 15000, 'max': 30000},
    'booking_status': 'No booking needed',
    'booking_note': 'Walk-in is fine. Booking online (Klook / Creatrip) is optional and often a bit cheaper.',
})

palace = by['Gyeongbokgung Palace']
palace.update({
    'time': '9:30–12:30',
    'description': 'In hanbok, before the hair appointment. Catch the 10:00 guard change at the main gate (Gwanghwamun), '
                   'then walk the big halls and Gyeonghoeru pavilion. Winter hours 9:00–17:00.',
})

lunch = by['Lunch']
lunch.update({
    'time': '12:45',
    'description': 'Return the hanbok, then eat near Gyeongbokgung Stn. A bibimbap is a safe first meal. '
                   'Leave by 13:50 for the salon (3 min walk).',
})

salon = by['Hair makeover in Myeongdong']
salon.clear()
salon.update({
    'time': '14:00–17:30',
    'emoji': '💇',
    'place': 'Hair at Bellarsi The Blue, Seochon',
    'type': 'activity',
    'description': 'Booked for 2: men\'s down perm + cut + colour, and men\'s iron perm. On the 2nd floor, '
                   '3 min walk from Gyeongbokgung Stn Exit 2 (and close to the hanok). '
                   'Perm + colour can take 3–3.5 hours, so the evening starts around 17:30.',
    'restaurant': None,
    'cost_text': None,
    'cost_krw': None,
    'vs_singapore': None,
    'booking_status': 'Booked',
    'booking_note': 'Confirmed for Mon 14 Dec 14:00, 2 people. Request number is in the booking email.',
    'photos': [{'key': 'seochon_vil'}],
    'nav': {'name': 'Bellarsi The Blue, Seochon (2F, 19-1 Jahamun-ro)', 'name_ko': '서울 종로구 자하문로 19-1'},
})

order = ['Hanbok rental near Gyeongbokgung Stn', 'Gyeongbokgung Palace', 'Lunch', 'Hair at Bellarsi The Blue, Seochon',
         'Gwanghwamun Square', 'Cheonggyecheon lanterns', 'Gwangjang Market dinner', 'Naksan Park city-wall night walk']
stops = {s['place']: s for s in day['stops']}
assert sorted(stops) == sorted(order), sorted(stops)
day['stops'] = [stops[p] for p in order]

times = {'Gwanghwamun Square': '17:45–18:45', 'Cheonggyecheon lanterns': '18:45–19:30',
         'Gwangjang Market dinner': '19:45–21:00', 'Naksan Park city-wall night walk': '21:00–22:00'}
for p, t in times.items():
    stops[p]['time'] = t

day['area'] = 'Gyeongbokgung → Seochon salon → Gwanghwamun → Cheonggyecheon → Gwangjang'
day['title'] = 'Palace in hanbok, new hair, lanterns'
day['rides'] = '1–2 short subway/taxi hops (Gwangjang, Naksan return)'
day['planning_summary'] = ('Hanbok at 9:00 → Gyeongbokgung (10:00 guard change) → lunch near the palace → '
                           '14:00 hair at Bellarsi The Blue, Seochon (booked) → Gwanghwamun Square lights → '
                           'Cheonggyecheon lanterns → Gwangjang Market dinner (cash) → optional Naksan night walk. '
                           'Everything until 17:30 is a short walk from the hanok.')
day['directions'] = [x for x in day['directions'] if x['label'] not in ('A', 'B')]
day['directions'] = [
    {'label': 'A', 'from': 'Seochon hanok', 'from_ko': '', 'to': 'Hanbok shop and Gyeongbokgung', 'to_ko': '경복궁',
     'modes': ['Walk'], 'steps': ['Walk to Gyeongbokgung Stn; the hanbok shops are around the station exits, the palace a few minutes east.'],
     'time': '5–10 min', 'fare': 'Free', 'check': None, 'kakao_url': None, 'naver_url': None},
    {'label': 'B', 'from': 'Lunch near the palace', 'from_ko': '', 'to': 'Bellarsi The Blue (salon)', 'to_ko': '자하문로 19-1',
     'modes': ['Walk'], 'steps': ['Go to Gyeongbokgung Stn Exit 2 and walk about 3 min up Jahamun-ro. The salon is on the 2nd floor.'],
     'time': '3–10 min', 'fare': 'Free', 'check': None, 'kakao_url': None, 'naver_url': None},
] + day['directions']
for x in day['directions']:
    if x['label'] == 'C':
        x['from'], x['from_ko'] = 'Salon (Seochon)', '서촌'
        x['steps'] = ['Walk down Jahamun-ro / Sajik-ro to Gwanghwamun Square, about 10 min.']
        x['time'] = '10 min'

d['meta']['salon_booked'] = True
json.dump(d, open('data.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
open('data.json', 'a').write('\n')
print('d2 updated')
