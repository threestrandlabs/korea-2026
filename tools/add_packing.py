#!/usr/bin/env python3
"""Add the cold-weather / day-pack checklist (data.json "packing"). Re-runnable."""
import json

PACKING = {
    'title': 'Cold weather and day pack',
    'intro': 'Seoul in mid–late December is about −7°C to 3°C (colder in the wind and at night). '
             'Busan is milder, about 2°C to 10°C, but windy by the sea. Indoors (subway, shops, cafés) is heated: '
             'wear layers and unzip your coat when you go in.',
    'groups': [
        {'emoji': '🧥', 'title': 'Wear: layers', 'items': [
            ['thermal-top', 'Thermal top (HEATTECH Extra Warm; Ultra Warm for the coldest Seoul nights)'],
            ['thermal-legs', 'Thermal leggings under jeans or thick pants'],
            ['thermal-sets', '2–3 thermal sets each to rotate (Uniqlo Myeongdong if you need more)'],
            ['mid-layer', 'Knit sweater or fleece'],
            ['coat', 'Long padded coat or puffer, windproof, ideally with a hood'],
            ['socks', 'Warm socks (wool or heat socks)'],
            ['shoes', 'Comfy, grippy shoes for icy pavements (8–15k steps a day)'],
        ]},
        {'emoji': '🎒', 'title': 'Every day in the bag', 'items': [
            ['phone', 'Phone + power bank + cable (cold drains batteries fast)'],
            ['tmoney', 'T-money card, topped up'],
            ['money', 'Card + some cash (₩10,000–30,000 for markets and street food)'],
            ['passport', 'Passport (tax-free shopping, LOTTE perk)'],
            ['address', 'Stay address in Korean, screenshotted for taxis'],
        ]},
        {'emoji': '🔥', 'title': 'Keep warm', 'items': [
            ['hotpack', 'Hand warmers (핫팩), about ₩1,000 each at convenience stores, buy plenty'],
            ['beanie', 'Beanie, scarf or neck warmer'],
            ['gloves', 'Gloves (touchscreen ones)'],
            ['lipbalm', 'Lip balm, hand cream and face moisturiser (the air is very dry)'],
        ]},
        {'emoji': '🧻', 'title': 'Handy extras', 'items': [
            ['bag', 'Foldable shopping bag (shops charge for bags)'],
            ['tissues', 'Tissues and wet wipes (some toilets have no paper)'],
            ['mask', 'Mask (wind, dust and cold)'],
            ['umbrella', 'Small umbrella (snow or rain)'],
            ['plastic', 'Plastic bag for wet gloves or shoes'],
        ]},
        {'emoji': '📅', 'title': 'Special days', 'items': [
            ['d2-hanbok', 'Day 2 hanbok: thermals underneath, coat over it between photos'],
            ['d6-spa', 'Day 6 Spa Land: clothes are provided; bring a hair tie'],
            ['d8-swim', 'Day 8 Caribbean Bay: swimwear, flip-flops, a bag for wet things'],
            ['nights', 'Night walks (Naksan, Bugak, Namsan, Gwangalli): wear the warmest layer'],
            ['d9-market', 'Day 9 Noryangjin: wet floors, wear shoes you don\'t mind getting dirty'],
        ]},
    ],
    'tip': 'Forgot something? Uniqlo, Daiso and Olive Young are everywhere.',
}

d = json.load(open('data.json', encoding='utf-8'))
d['packing'] = PACKING
json.dump(d, open('data.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
open('data.json', 'a').write('\n')
print('packing added:', sum(len(g['items']) for g in PACKING['groups']), 'items')
