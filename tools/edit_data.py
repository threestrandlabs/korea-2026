#!/usr/bin/env python3
"""One-off edit of data.json for the trip-ready update (6 Dec 2026).

Applies the agreed plan fixes, adds `nav` to stops, `optional` tags and
meal `backups`. Run once from the repo root: python3 tools/edit_data.py
Refuses to run twice (checks a marker in meta).
"""
import json
import sys

PATH = 'data.json'
d = json.load(open(PATH, encoding='utf-8'))
if d['meta'].get('trip_ready_edit'):
    sys.exit('already applied')
d['meta']['trip_ready_edit'] = '2026-12-06'

DAYS = {day['id']: day for day in d['days']}
PIN = {}
for day in d['days']:
    for p in day.get('map_pins', []):
        PIN[p['key']] = p

HYUNDAI = {'name': 'The Hyundai Seoul', 'name_ko': '더현대 서울', 'lat': 37.52590, 'lng': 126.92840}


def pin(key):
    p = PIN[key]
    return {'name': p['name'], 'name_ko': p.get('name_ko') or p['name'], 'lat': p['lat'], 'lng': p['lng']}


def place(name, name_ko, lat, lng):
    return {'name': name, 'name_ko': name_ko, 'lat': lat, 'lng': lng}


def query(name, q):
    """A place we know by name only: maps search by name, no coordinates."""
    return {'name': name, 'name_ko': q}


def b(name, q, note):
    return {'name': name, 'query': q, 'note': note}


# ---------- fix wrong pin: The Hyundai Seoul is in Yeouido, not Dongdaemun ----------
for p in DAYS['d9']['map_pins']:
    if p['key'] == 'hyundaioutlet':
        p.update({'key': 'hyundai', 'name': HYUNDAI['name'], 'name_ko': HYUNDAI['name_ko'],
                  'lat': HYUNDAI['lat'], 'lng': HYUNDAI['lng']})
for city in ('seoul', 'busan'):
    for p in d['overview']['all_places'][city]['pins']:
        if p['key'] == 'hyundai':
            p.update({'lat': HYUNDAI['lat'], 'lng': HYUNDAI['lng'], 'days': ['Day 9']})

# ---------- booking reality ----------
for leg in d['overview']['route']:
    if leg.get('leg') == 'KTX Seoul → Busan':
        leg['booking_status'] = 'Booked'
        leg['time'] = '13:18 → 15:59'
        leg['duration'] = '2 h 41 min'
    elif leg.get('leg', '').startswith('KTX Busan'):
        leg['booking_status'] = 'Needs booking'
        leg['note'] = 'Saturday train: book soon.'

# ---------- Day 1: late dinner fallback ----------
s = DAYS['d1']['stops'][4]
s['place'] = 'Late, easy dinner near the hanok'
s['description'] = ('Tongin Market itself is closed by now. Eat whatever is open near Gyeongbokgung Station '
                    '(Sejong Village Food Street alley by Exit 2), or grab a convenience-store meal and sleep. '
                    'Tomorrow is the palace day.')
s['restaurant'] = 'Whatever is open near Gyeongbokgung Stn (see backups)'

# ---------- Day 3: Tongin coin lunchbox opens 11:00 ----------
s = DAYS['d3']['stops'][0]
s['place'] = 'Tongin Market breakfast (oil tteokbokki)'
s['description'] = ('The famous coin-lunchbox café only opens at 11:00 (coins on sale 11:00–15:00; café closed Mondays), '
                    'so at 9:30 go for the oil tteokbokki (gireum tteokbokki) stalls and snacks, or a bakery nearby. Cash helps.')
s['restaurant'] = 'Tongin Market oil tteokbokki stalls'
s['booking_note'] = 'Coin lunchbox café: 11:00 start, closed Mondays (2026 guides). Whole market closed 3rd Sunday.'

# ---------- Day 4: real KTX, late breakfast, twilight, gukbap ----------
d4 = DAYS['d4']
st = {x['place']: x for x in d4['stops']}
ktx = st['KTX Seoul → Busan']
ktx.update({'time': '13:18–15:59', 'booking_status': 'Booked',
            'description': 'Booked KTX Seoul 13:18 → Busan 15:59 (2 h 41 min). Seat and car are on your Korail ticket. Grab snacks at Seoul Station before boarding: there is no lunch today.',
            'booking_note': 'Booked (Korail confirmation email). Be on the platform 10 min early.'})
checkout = st['Check out Seochon hanok (by 12:00)']
checkout.update({'time': '11:00–11:30', 'place': 'Pack and check out Seochon hanok (11:30)',
                 'description': 'Back from breakfast, pack, and check out at 11:30 (latest 12:00). Keep bags with you for the KTX.'})
taxi = st['Seochon → Seoul Station']
taxi.update({'time': '11:45',
             'description': 'Taxi with bags is easiest (about 15–20 min). Or walk to Gyeongbokgung Stn → Line 3 to Seoul Station. You will have about an hour at the station: buy train snacks and find the platform.'})
toyd = st['Busan Station → Yeongdo check-in']
toyd['time'] = '16:00'
huin = st['Huinnyeoul Culture Village']
huin.update({'time': '17:00–18:00',
             'description': 'Coastal cliff village on Yeongdo. You will just miss the sunset (~17:15), so come for twilight and the harbour lights. Short Kakao T from Cheonghak-dong (~10–15 min).',
             'booking_note': 'Free to walk; cafés extra. Some cafés close around 18:00.'})
dinner = st['Jagalchi Market lunch']
dinner.update({'time': '18:30–20:00', 'emoji': '🍲', 'place': 'Busan pork gukbap dinner',
               'description': "Busan's signature dwaeji gukbap (pork and rice soup): warm, cheap and easy after a travel day. Eat near Nampo, or on Yeongdo if you are tired.",
               'restaurant': 'Pork gukbap near Nampo or Yeongdo (see backups)',
               'cost_text': 'Gukbap about ₩9,000–12,000 (S$8.68–11.57) pp estimate',
               'cost_krw': {'min': 9000, 'max': 12000}, 'vs_singapore': None,
               'booking_note': 'No booking. Many gukbap places are open late.', 'photos': [{'key': 'gukbap_b'}] if 'gukbap_b' in d['photo_library'] else []})
breakfast = {
    'time': '10:00–11:00', 'emoji': '🍗', 'place': 'Late breakfast: Tosokchon Samgyetang',
    'type': 'meal',
    'description': 'A filling ginseng chicken soup to carry you through the train (no lunch today). Opens 10:00: arrive at opening to beat the lunch queue.',
    'restaurant': 'Tosokchon Samgyetang (near Gyeongbokgung Stn Exit 2)',
    'cost_text': 'Samgyetang about ₩20,000–25,000 pp estimate', 'cost_krw': {'min': 20000, 'max': 25000},
    'vs_singapore': None, 'booking_status': 'No booking needed',
    'booking_note': 'Hours 10:00–22:00 daily (several guides). Check Naver on the day.', 'photos': []}
d4['stops'] = [breakfast, checkout, taxi, ktx, toyd, huin, dinner]
d4['planning_summary'] = ('Late breakfast near the hanok (10:00) → pack, check out 11:30 → taxi to Seoul Station → booked KTX 13:18 → Busan 15:59 → '
                          'Kakao T (or bus 88/101) to Yeongdo Cheonghak-dong (self check-in) → Huinnyeoul at twilight → pork gukbap dinner.')
d4['night_view_alternatives'] = ['Primary tonight: Huinnyeoul Culture Village at twilight (harbour lights from Yeongdo).',
                                 'Optional after: Nampo across the bridge for dinner, then taxi home.']
for x in d4['directions']:
    if x['label'] == 'E':
        x['to'] = 'Nampo (gukbap dinner, optional)'

# ---------- Day 6: sky capsule needs booking ----------
s = DAYS['d6']['stops'][1]
s['booking_status'] = 'Needs booking'
s['booking_note'] = 'Book a 12:00-ish slot on the official site (bluelinepark.com); Klook / KKday resell if sold out. Check the price on the official site.'
s['booking_links'] = [{'label': 'Official site', 'url': 'https://www.bluelinepark.com'},
                      {'label': 'Klook', 'url': 'https://www.klook.com/activity/133293-haeundae-blueline-park-ticket-in-busan/'}]

# ---------- Day 7: Busan → Seoul KTX ----------
for x in DAYS['d7']['stops']:
    if x['place'] == 'KTX Busan → Seoul':
        x['booking_note'] = 'Not booked yet. Saturday trains fill up: book soon on Korail.'

for x in DAYS['d7']['stops']:
    if x['place'].startswith('Arrive Seoul Station'):
        x['booking_status'] = 'No booking needed'

# ---------- Day 8: BBQ is Wangbijib ----------
s = DAYS['d8']['stops'][5]
s['restaurant'] = 'Wangbijib Myeongdong (staff grill for you), or a backup below'
s['booking_note'] = 'Your one Korean BBQ of the trip. Wangbijib has several Myeongdong branches: pick the nearest on Naver.'

# ---------- Day 9: one dinner (Noryangjin farewell), Hyundai pin ----------
d9 = DAYS['d9']
d9['stops'] = [x for x in d9['stops'] if not x['place'].startswith('Farewell dinner')]
for x in d9['stops']:
    if x['place'].startswith('Noryangjin'):
        x['place'] = 'Farewell dinner: Noryangjin Fish Market sashimi'
        x['booking_note'] = (x.get('booking_note') or '') + ' Restaurants are on 2F and 5F; one review rates 5F better.'
d9['title'] = 'Hongdae, river sunset, farewell sashimi'
d9['area'] = 'Myeongdong / Chungmuro base → Mangwon, Hongdae, The Hyundai Seoul, Yeouido, Noryangjin'
d9['note'] = d9['note'].replace('you come back to Myeongdong for farewell dinner', 'farewell dinner is sashimi at Noryangjin, then home')
d9['planning_summary'] = ('Mangwon Market lunch → Yeonnam-dong cafés → Hongdae → The Hyundai Seoul (collect the KE souvenir set at the Global Desk, 6F) → '
                          'sunset at Yeouido Hangang Park → farewell sashimi dinner at Noryangjin Fish Market (2 stops on Line 9) → home to pack for the 18:35 flight tomorrow.')
for x in d9['directions']:
    if x['label'] == 'E':
        x['to'] = 'Myeongdong / Chungmuro stay (home to pack)'

# ---------- optional: skip if tired ----------
OPTIONAL = {('d2', 'Naksan'), ('d3', 'Bugak'), ('d6', 'Gwangalli'), ('d7', 'Optional Seoullo')}
for did, prefix in OPTIONAL:
    for x in DAYS[did]['stops']:
        if x['place'].startswith(prefix):
            x['optional'] = True
            if x['place'].startswith('Optional '):
                x['place'] = x['place'][len('Optional '):].capitalize()

# ---------- nav per stop (destination of the stop) ----------
ANGUK = place('Anguk Station', '안국역', 37.57650, 126.98540)
GBG_STN = place('Gyeongbokgung Station', '경복궁역', 37.57590, 126.97350)
LOTTE = place('LOTTE Department Store Main (Myeongdong)', '롯데백화점 본점', 37.56470, 126.98100)
MYEONGDONG = place('Myeongdong', '명동', 37.56360, 126.98500)
NAV = {
    'd1': [pin('icn2'), pin('seoulstn'), pin('seochon_stay'), pin('seochon_stay'), GBG_STN],
    'd2': [GBG_STN, pin('gbg'), None, pin('bukchon'), pin('ikseon'), pin('gwhsq'), pin('cgplaza'), pin('gwangjang'), pin('naksan')],
    'd3': [pin('tongin'), pin('changdeokgung'), ANGUK, pin('seochon_stay'), pin('insadong'), GBG_STN, pin('bugak')],
    'd4': [query('Tosokchon Samgyetang', '토속촌삼계탕'), pin('seochon_stay'), pin('seoulstn'), pin('busanstn'),
           pin('yeongdo_stay'), pin('huinnyeoul'), pin('nampo')],
    'd5': [pin('taejongdae'), None, pin('gamcheon'), pin('biff'), pin('busantower'), pin('nampo')],
    'd6': [pin('yonggungsa'), pin('blueline'), pin('haeundae'), pin('haeundae'), pin('shinsegae'), pin('gwangalli'), pin('yeongdo_stay')],
    'd7': [pin('yeongdo_stay'), pin('busanstn'), pin('seoulstn'), pin('seoul_lastleg'), LOTTE, pin('seoul_lastleg'), pin('seoullo'), MYEONGDONG],
    'd8': [pin('seongsu'), query('Ramura (Seongsu)', '라무라 성수'), pin('seoulforest'), pin('goto'), pin('namsan'), query('Wangbijib Myeongdong', '왕비집 명동')],
    'd9': [pin('mangwon'), query('Yeonnam-dong cafés', '연남동 카페'), pin('hongdae'), HYUNDAI, pin('hangang'), pin('noryangjin')],
    'd10': [pin('seoul_lastleg'), MYEONGDONG, pin('icn2'), pin('icn2'), None],
}
for did, navs in NAV.items():
    stops = DAYS[did]['stops']
    assert len(stops) == len(navs), (did, len(stops), len(navs))
    for x, n in zip(stops, navs):
        if n:
            x['nav'] = n

# ---------- meal backups ----------
NEAR_GBG = 'Within ~5 min of Gyeongbokgung Stn'
BACKUPS = {
    ('d1', 4): ([b('Seochon Gyedan-jip', '서촌계단집', 'Seafood and drinks, open late (about 16:00–04:00 per Time Out).'),
                 b('Sejong Village Food Street', '세종마을음식문화거리', 'Alley of small restaurants by Gyeongbokgung Stn Exit 2; hours vary by shop.'),
                 b('Convenience store', '경복궁역 편의점', 'GS25 / CU / 7-Eleven: cup ramyun, gimbap, triangle kimbap.')], '경복궁역 맛집'),
    ('d2', 2): ([b('Tosokchon Samgyetang', '토속촌삼계탕', 'Ginseng chicken soup. Queues at lunch; 10:00–22:00.'),
                 b('Busan Sikdang', '부산식당 안국', 'Simple Korean set meals, ~₩7,000–14,000 (older listing); near Anguk Exit 6.'),
                 b('Insa Dodam', '인사도담', 'Hanok restaurant near Anguk; namul bibimbap at lunch.')], '경복궁 맛집'),
    ('d2', 7): ([b('Soonhee Bindaetteok', '순희네빈대떡', 'The famous mung bean pancake stall.'),
                 b('Buchon Yukhoe', '부촌육회', 'Beef tartare, Michelin Bib Gourmand. Expect a queue.'),
                 b('Monyeo Gimbap', '모녀김밥', 'The original mayak gimbap, about ₩3,000–4,000 a tray.'),
                 b('Gohyang Kalguksu', '광장시장 고향칼국수', 'Knife-cut noodles and fresh mandu.')], '광장시장 맛집'),
    ('d3', 0): ([b('Leedorim Blot Coffee X Bake', '이도림 블로트커피', 'Bakery café, opens 08:00 (Catchtable listing).'),
                 b('Hyoja Bakery', '효자베이커리', 'Long-running Seochon bakery. Hours unconfirmed: check Naver.')], '서촌 브런치'),
    ('d3', 2): ([b('Seoncheon', '선천 인사동', 'Traditional Korean lunch set, 11:00–15:00 (older guide).'),
                 b('Busan Sikdang', '부산식당 안국', 'Simple Korean set meals near Anguk Exit 6.'),
                 b('Insa Dodam', '인사도담', 'Hanok restaurant; namul bibimbap at lunch.')], '안국역 맛집'),
    ('d3', 5): ([b('Seochon Gyedan-jip', '서촌계단집', 'Seafood and drinks, open late.'),
                 b('Sejong Village Food Street', '세종마을음식문화거리', 'Small restaurants by Gyeongbokgung Stn Exit 2.'),
                 b('Tosokchon Samgyetang', '토속촌삼계탕', 'Ginseng chicken soup, last order about 21:00.')], '서촌 맛집'),
    ('d4', 0): ([b('Leedorim Blot Coffee X Bake', '이도림 블로트커피', 'Bakery café, opens 08:00.'),
                 b('PHAL', 'PHAL 서촌', 'Brunch 10:00–14:00, ~7 min from Gyeongbokgung Stn Exit 2.'),
                 b('Hyoja Bakery', '효자베이커리', 'Seochon bakery. Hours unconfirmed: check Naver.')], '서촌 브런치'),
    ('d4', 6): ([b('Halmae Gaya Milmyeon', '할매가야밀면', 'Busan cold wheat noodles, Nampo; about 10:30–21:30.'),
                 b('Pork gukbap on Yeongdo', '영도 돼지국밥', 'Closer to home if you are tired.')], '남포동 돼지국밥'),
    ('d5', 1): ([b('Halmae Gaya Milmyeon', '할매가야밀면', 'Busan cold wheat noodles, ~5 min from Nampo Stn.'),
                 b('BIFF Square ssiat hotteok', 'BIFF광장 씨앗호떡', 'Seed-filled sweet pancake stalls: a snack, not a meal.')], '남포동 맛집'),
    ('d5', 5): ([b('Pork gukbap near Nampo', '남포동 돼지국밥', 'If you liked last night\'s, or try another shop.'),
                 b('Halmae Gaya Milmyeon', '할매가야밀면', 'Open to about 21:30.'),
                 b('BIFF Square street food', 'BIFF광장', 'Skewers, eomuk, flat dumplings in the evening.')], '남포동 맛집'),
    ('d6', 2): ([b('Haeundae Wonjo Halmae Gukbap', '해운대원조할매국밥', 'Beef-and-rice soup classic, 07:30–20:30.'),
                 b('Geumsu Bokguk', '금수복국 해운대', 'Pufferfish (bok) soup, a Busan favourite.'),
                 b('Haeundae Market', '해운대시장', 'Street food alley: tteokbokki, eomuk, twigim.')], '해운대 맛집'),
    ('d7', 7): ([b('Myeongdong Kyoja', '명동교자 본점', 'Kalguksu and dumplings, Bib Gourmand. Queues move fast.'),
                 b('Myeongdong street food', '명동 길거리음식', 'Evening stalls along the main street.')], '명동 맛집'),
    ('d8', 1): ([b('Anything nearby in Seongsu', '성수동 맛집', 'Ramura has a break 14:30–17:30; go early if no booking.')], '성수동 맛집'),
    ('d8', 5): ([b('Dookupsam Myeongdong', '두껍삼 명동', 'Thick pork belly, staff grill; about 11:30–22:40.'),
                 b('Pork belly near Myeongdong', '명동 삼겹살', 'Plenty of samgyeopsal places a short walk away.')], '명동 고기집'),
    ('d9', 0): ([b('Mangwon Market kalguksu', '망원시장 칼국수', 'Cheap knife-cut noodles inside the market.'),
                 b('Stuffed peppers & tteokbokki', '망원시장 고추튀김', 'Fried stuffed peppers and spicy rice cakes.')], '망원시장 맛집'),
    ('d9', 1): ([b('La Touchante', 'La Touchante 망원', 'Cake café by Mangwon Market west gate 2.'),
                 b('Deep Blue Lake', '딥블루레이크 망원', 'Coffee in a blue building near Mangwon Stn.')], '연남동 카페'),
    ('d9', 5): ([b('5th-floor restaurants', '노량진수산시장', 'Same building: one review rates 5F better than 2F. Agree prices first.')], '노량진 맛집'),
}
for (did, idx), (items, nearby) in BACKUPS.items():
    stop = DAYS[did]['stops'][idx]
    assert stop['type'] == 'meal', (did, idx, stop['place'])
    stop['backups'] = items
    stop['nearby_query'] = nearby

# ---------- first-timer checklist ----------
d['first_timer'] = [
    {'emoji': '📱', 'title': 'Install before you fly', 'text': 'Naver Map (directions + public transport), Kakao T (taxis), Papago (translate menus with the camera). Sign in to Kakao T and add a card at home.'},
    {'emoji': '🇬🇧', 'title': 'Naver Map in English', 'text': 'Naver Map → menu → Settings → Language → English. Search still works best with the Korean names on this page.'},
    {'emoji': '💳', 'title': 'T-money card', 'text': 'Buy at any convenience store at Incheon (about ₩4,000) and top up with cash. Works on Seoul and Busan subways and buses. Tap in and out.'},
    {'emoji': '💵', 'title': 'Carry some cash', 'text': 'Markets (Gwangjang, Tongin, Mangwon, BIFF stalls) and some buses prefer cash. ATMs at convenience stores take foreign cards.'},
    {'emoji': '📶', 'title': 'Data', 'text': 'Set up your eSIM / roaming before landing. This page works offline once opened, but maps need data.'},
    {'emoji': '🚕', 'title': 'Taxis', 'text': 'Use Kakao T. Or show the driver the "Taxi card" on any stop here: it shows the place in big Korean text.'},
    {'emoji': '🚇', 'title': 'Subway tips', 'text': 'Follow exit numbers (e.g. Exit 7). Last trains are around midnight. Naver Map shows which car is nearest the exit.'},
    {'emoji': '🆘', 'title': 'Help lines', 'text': '1330 is the 24h tourist helpline in English (free from Korean numbers). 112 police, 119 fire/ambulance.'},
]

json.dump(d, open(PATH, 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
open(PATH, 'a').write('\n')
print('ok')
