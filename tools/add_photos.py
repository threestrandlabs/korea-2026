#!/usr/bin/env python3
"""Add free-licence Wikimedia Commons photos to stops that had none.

python3 tools/add_photos.py <dir with downloaded <key>.jpg files>

Writes img/photos/<key>-1800.webp and -800.webp, adds photo_library entries,
and attaches photos to stops (also reusing existing library keys).
Safe to re-run: a stop's photos are only set when it has none yet.
"""
import json
import os
import sys

from PIL import Image

NEW = {
    'seochon_vil': ('Hanok alley in Seochon (Nuha-dong)', 'An Yeonggwan', 'KOGL Type 1',
                    'https://www.kogl.or.kr/info/licenseType1.do', 'File:Seochon_Village,_Nuha-dong.jpg'),
    'sejongfood': ('Sejong Village Food Street, by Gyeongbokgung Stn Exit 2', 'An Yeonggwan', 'KOGL Type 1',
                   'https://www.kogl.or.kr/info/licenseType1.do', 'File:Sejong_Village_Food_Street.jpg'),
    'bibimbap': ('Bibimbap (example dish)', 'Chloe Lim', 'CC BY 2.0',
                 'https://creativecommons.org/licenses/by/2.0', 'File:Bibimbap_7.jpg'),
    'naksan': ('Seoul city wall at Naksan Park', 'Rtflakfizer', 'CC BY-SA 4.0',
               'https://creativecommons.org/licenses/by-sa/4.0', 'File:Seoul_Fortress_Wall,_Naksan.jpg'),
    'tongin': ('Coin lunchbox at Tongin Market', 'Republic of Korea', 'CC BY-SA 2.0',
               'https://creativecommons.org/licenses/by-sa/2.0', 'File:Korea_Tongin_Market_05_(12920990354).jpg'),
    'changdeokgung': ('Daejojeon Hall, Changdeokgung Palace', 'Basile Morin', 'CC BY-SA 4.0',
                      'https://creativecommons.org/licenses/by-sa/4.0',
                      'File:Exterior_front_view_of_Daejojeon_Hall_of_Changdeokgung_Palace_with_blue_sky_in_Seoul.jpg'),
    'hansik': ('Hanjeongsik, a full Korean table set (example)', 'Richy!', 'CC BY-SA 2.0',
               'https://creativecommons.org/licenses/by-sa/2.0', 'File:Korean_cuisine-Hanjeongsik-05.jpg'),
    'bugak': ('View over Seoul from Bugak Skyway', 'H. Y. Shin', 'CC0',
              'https://creativecommons.org/publicdomain/zero/1.0', 'File:Seoul_Bugak_20200720_163443.jpg'),
    'samgyetang': ('Samgyetang, ginseng chicken soup (example dish)', 'Korea.net / KOCIS', 'CC BY-SA 2.0',
                   'https://creativecommons.org/licenses/by-sa/2.0', 'File:Ginseng_Chicken_Soup.jpg'),
    'yeongdo': ('Yeongdo Bridge, Busan', 'Mobius6', 'CC BY-SA 4.0',
                'https://creativecommons.org/licenses/by-sa/4.0', 'File:Yeongdo_Bridge_20200523_006.jpg'),
    'huinnyeoul': ('Huinnyeoul Culture Village cliff path, Yeongdo', 'Choi2451', 'CC0',
                   'https://creativecommons.org/publicdomain/zero/1.0',
                   'File:Huinnyeoul_culture_village,_Busan_on_October_25th,_2019.jpg'),
    'taejongdae': ('Sea cliffs at Taejongdae', 'Christophe95', 'CC BY-SA 4.0',
                   'https://creativecommons.org/licenses/by-sa/4.0', 'File:Taejongdae_in_2018.jpg'),
    'busantower': ('Busan Tower in Yongdusan Park', 'Mobius6', 'CC BY-SA 4.0',
                   'https://creativecommons.org/licenses/by-sa/4.0',
                   'File:Busan_Tower_and_Yongdusan_Park_20200522_003.jpg'),
    'bokguk': ('Bokguk, pufferfish soup, a Haeundae speciality (example dish)', 'Junho Jung', 'CC BY-SA 3.0',
               'https://creativecommons.org/licenses/by-sa/3.0', 'File:Korea-Busan-Bokguk-Pufferfish_soup-01.jpg'),
    'lotte': ('Euljiro 1-ga at night, LOTTE Department Store Myeongdong', '서울연구원', 'CC BY 4.0',
              'https://creativecommons.org/licenses/by/4.0',
              'File:Night_view_of_Euljiro_1-ga_intersection_and_the_Sogong-dong_Lotte_town.jpg'),
    'namsan': ('N Seoul Tower on Namsan at sunset', 'Rtflakfizer', 'CC BY-SA 4.0',
               'https://creativecommons.org/licenses/by-sa/4.0', 'File:Namsan_Tower_sunset,_Seoul.jpg'),
}

# (day id, place substring, plan_b?) -> photo keys
ASSIGN = [
    ('d1', 'Seoul Station → Seochon', ['seoulstn']),
    ('d1', 'Check in at Seochon', ['seochon_vil']),
    ('d1', 'Late, easy dinner', ['sejongfood']),
    ('d2', 'Hair makeover', ['myeongdong']),
    ('d2', 'Lunch', ['bibimbap']),
    ('d2', 'Naksan', ['naksan']),
    ('d3', 'Tongin Market breakfast', ['tongin']),
    ('d3', 'Changdeokgung', ['changdeokgung']),
    ('d3', 'Lunch near Anguk', ['hansik']),
    ('d3', 'Bugak', ['bugak']),
    ('d4', 'Tosokchon', ['samgyetang']),
    ('d4', 'check out Seochon', ['seochon_vil']),
    ('d4', 'Seochon → Seoul Station', ['seoulstn']),
    ('d4', 'Busan Station → Yeongdo', ['busanstn', 'yeongdo']),
    ('d4', 'Huinnyeoul', ['huinnyeoul']),
    ('d5', 'Taejongdae', ['taejongdae']),
    ('d5', 'Lunch on Yeongdo', ['milmyeon_b']),
    ('d5', 'Busan Tower', ['busantower']),
    ('d5', 'Dinner near Nampo', ['jagalchi']),
    ('d6', 'Lunch near Haeundae', ['bokguk']),
    ('d6', 'Gwangalli', ['gwangan']),
    ('d7', 'Check out Yeongdo', ['yeongdo']),
    ('d7', 'Yeongdo → Busan Station', ['busanstn']),
    ('d7', 'Arrive Seoul Station', ['seoulstn']),
    ('d7', 'LOTTE Department Store', ['lotte']),
    ('d7', 'Check in — Myeongdong', ['myeongdong']),
    ('d7', 'Namsan', ['namsan']),
    ('d7', 'Dinner in Myeongdong', ['kalguksu_b']),
    ('d8', 'Shuttle to Everland', ['myeongdong']),
    ('d8', 'Lunch at the resort', ['everland']),
    ('d8', 'Goto Mall', ['gotomall']),
    ('d8', 'Namsan', ['namsan']),
    ('d9', 'Yeonnam-dong cafés', ['yeonnam']),
    ('d10', 'Check out Myeongdong', ['myeongdong']),
    ('d10', 'snack haul', ['hotteok']),
]


def convert(raw_dir, key, lib):
    im = Image.open(os.path.join(raw_dir, key + '.jpg')).convert('RGB')
    ow, oh = im.size
    entry = {}
    for w in (1800, 800):
        tw = min(w, ow)
        th = round(oh * tw / ow)
        out = 'img/photos/%s-%d.webp' % (key, w)
        im.resize((tw, th), Image.LANCZOS).save(out, 'WEBP', quality=80, method=6)
        entry['src_%d' % w], entry['w_%d' % w], entry['h_%d' % w] = out, tw, th
    cap, author, lic, lic_url, page = NEW[key]
    lib[key] = {
        'caption': cap, 'author': author, 'licence': lic, 'licence_url': lic_url,
        'source_url': 'https://commons.wikimedia.org/wiki/' + page,
        'orig_w': ow, 'orig_h': oh,
        'src_1800': entry['src_1800'], 'w_1800': entry['w_1800'], 'h_1800': entry['h_1800'],
        'src_800': entry['src_800'], 'w_800': entry['w_800'], 'h_800': entry['h_800'],
    }


def main():
    raw_dir = sys.argv[1]
    d = json.load(open('data.json', encoding='utf-8'))
    lib = d['photo_library']
    for key in NEW:
        convert(raw_dir, key, lib)
    days = {x['id']: x for x in d['days']}
    for did, sub, keys in ASSIGN:
        day = days[did]
        stops = day['stops'] + (day.get('plan_b') or {}).get('stops', [])
        hits = [s for s in stops if sub in s['place'] and not s.get('photos')]
        if not hits and not [s for s in stops if sub in s['place']]:
            sys.exit('no stop matches %s %r' % (did, sub))
        for s in hits:
            for k in keys:
                assert k in lib, k
            s['photos'] = [{'key': k} for k in keys]
    # D3 dinner wrongly reused the Myeongdong photo and still says check out at 12:00
    for s in days['d3']['stops']:
        if s['place'].startswith('Dinner in Jongno'):
            s['photos'] = [{'key': 'sejongfood'}]
            s['description'] = s['description'].replace('check out at 12:00', 'check out at 11:30')
    json.dump(d, open('data.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
    open('data.json', 'a').write('\n')
    print('photos added:', len(NEW))


if __name__ == '__main__':
    main()
