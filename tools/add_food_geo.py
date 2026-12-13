#!/usr/bin/env python3
"""Geocode every food venue in data.json via OpenStreetMap Nominatim.

Stdlib only. Rate-limited to <= 1 request/second, with raw responses cached in
tools/food_geo_cache.json so re-runs are offline and idempotent.
"""
import json
import math
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA_PATH = ROOT / 'data.json'
CACHE_PATH = Path(__file__).resolve().parent / 'food_geo_cache.json'
REPORT_PATH = ROOT.parent / 'briefs' / 'phase1-report.md'

USER_AGENT = 'kr2026-trip-planner/1.0 (threestrandlabs; contact via github.com/threestrandlabs)'
NOMINATIM_URL = 'https://nominatim.openstreetmap.org/search'
MAX_DIST_KM = 5.0
MIN_REQ_INTERVAL = 1.05

# Copied from AREA_META in app.js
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

# Extra non-AREA_META pins from data.json (for stops outside the 12 areas)
EXTRA_CENTRES = {
    'gwhsq': (37.57278, 126.97686),
    'everland': (37.29390, 127.20250),
    'yongsan': (37.52940, 126.96490),
    'hongdae': (37.55749, 126.92483),
    'shinsegae': (35.16890, 129.12950),
    'jamsil': (37.51300, 127.10200),
}

AREA_DISTRICTS_EN = {
    'seochon': 'Seochon Seoul',
    'anguk-insadong-ikseon': 'Insadong Seoul',
    'gwangjang': 'Gwangjang Seoul',
    'myeongdong': 'Myeongdong Seoul',
    'seongsu': 'Seongsu Seoul',
    'mangwon': 'Mangwon Seoul',
    'noryangjin': 'Noryangjin Seoul',
    'busan-station': 'Busan Station',
    'nampo-jagalchi': 'Nampo Busan',
    'yeongdo': 'Yeongdo Busan',
    'haeundae': 'Haeundae Busan',
    'gwangalli': 'Gwangalli Busan',
}

# Generic descriptions / placeholders that do not name a specific mappable venue.
GENERIC_VENUE_PATTERNS = [
    r'^tbd\b',
    r'^convenience store$',
    r'^pork gukbap\b',
    r'^pork belly near\b',
    r'^anything nearby\b',
    r'^gwanghwamun caf[eé]s',
    r'^myeongdong street food$',
    r'^gwangalli upper-floor',
    r'^bbq buffet near\b',
    r'^mangwon market kalguksu$',
    r'^stuffed peppers',
    r'^biff square ssiat hotteok$',
    r'^biff square street food$',
    r'^sejong village food street$',
    r'^everland restaurants$',
    r'^caribbean bay food court$',
]

# Search aliases when a stop's venue string refers to a known named landmark/chain/stall.
SEARCH_OVERRIDES = {
    'Gwangjang Market stalls': ('Gwangjang Market', '광장시장'),
    'Tongin Market coin lunchbox': ('Tongin Market', '통인시장'),
    'Tongin Market oil tteokbokki stalls': ('Tongin Market', '통인시장'),
    'Tongin Market stalls': ('Tongin Market', '통인시장'),
    'Mangwon Market (Basak Macha pork cutlet)': ('Basak Macha', '바삭마차'),
    'Noryangjin Fisheries Wholesale Market': ('Noryangjin Fisheries Wholesale Market', '노량진수산시장'),
    '5th-floor restaurants': ('Noryangjin Fisheries Wholesale Market', '노량진수산시장'),
    'Jagalchi building 2F sit-down restaurants': ('Jagalchi Market', '자갈치시장'),
    "I'Park Mall food floors": ("Yongsan I'Park Mall", '아이파크몰'),
    'Shinsegae Centum City food floors': ('Shinsegae Centum City', '신세계백화점 센텀시티점'),
    'Lotte World Mall restaurants': ('Lotte World Mall', '롯데월드몰'),
    'Lotte Dept Store B1 food hall': ('Lotte Department Store Main', '롯데백화점 본점'),
    'Lotte Department Store B1 food hall': ('Lotte Department Store Main', '롯데백화점 본점'),
    'Paris Baguette Gwanghwamun 1945': ('Paris Baguette', '파리바게뜨 광화문'),
    'Tosokchon Samgyetang': ('Tosokchon Samgyetang', '토속촌삼계탕'),
    'Kkanbu Chicken Myeongdong': ('Kkanbu Chicken Myeongdong', '깐부치킨 명동'),
    'Wangbijib Myeongdong': ('Wangbijib Myeongdong', '왕비집 명동'),
    'FourB Roasters Gwanghwamun': ('FourB Roasters Gwanghwamun', '포비 광화문'),
    'Soonhee Bindaetteok': ('Soonhee Bindaetteok', '원조순희네빈대떡'),
    'Busan Sikdang': ('Busan Sikdang Anguk', '부산식당'),
    'Haeundae Wonjo Halmae Gukbap': ('Haeundae Wonjo Halmae Gukbap', '해운대원조할매국밥'),
    'Geumsu Bokguk': ('Geumsubokguk', '금수복국'),
    'Dookupsam Myeongdong': ('Dookupsam Myeongdong', '두껍삼 명동'),
    'La Touchante': ('La Touchante', '라 투샹트'),
    'Deep Blue Lake': ('Deep Blue Lake', '딥블루레이크'),
    'PHAL': ('PHAL', '팔 서촌'),
    'Ramura': ('Ramura Seongsu', '라무라'),
    'Everland': ('Everland', '에버랜드'),
}

BRANCH_SUFFIX_RE = re.compile(
    r'(?:\s+(?:본점|직영점|\d+호점|[^\s]*점))+$'
)

KO_PREFIXES = (
    '인사동', '명동', '서촌', '광장시장', '노량진', '망원동', '망원', '해운대',
    '광안리', '남포동', '남포', '부산역', '부산', '서울시청', '서울숲', '성수동',
    '성수', '영도', '종로', '경복궁', '광화문', '원조', '전통', '소공', '안국',
    '청진', '을지로입구역', '을지로', '부원동', '민락회센터',
)

KO_SUFFIXES = (
    '삼계탕', '바지락칼국수', '칼국수', '돼지국밥', '국밥', '밀면', '냉면',
    '양곱창', '곱창', '빈대떡', '김밥', '마늘보쌈', '보쌈', '족발', '만두',
    '암소갈비집', '갈비집', '갈비', '복국', '횟집', '즉석우동', '우동', '수산',
    '상회', '완당집', '왕파전', '파전', '막국수', '씨앗호떡', '호떡', '치킨호프',
    '치킨', '카페', '베이커리', '라멘', '돈까스', '쌀국수', '숯불구이', '육회',
    '보리밥', '식당', '떡볶이', '레스토랑', '수산시장', '백화점', '피자',
    '생선구이', '면옥', '포케엔샐러드', '회전훠궈', '모리', '아지트',
)

GENERIC_CORE_WORDS = {
    '맛집', '식당', '카페', '커피', '베이커리', '삼계탕', '칼국수', '돼지국밥',
    '국밥', '밀면', '냉면', '양곱창', '빈대떡', '김밥', '보쌈', '만두', '갈비',
    '갈비집', '복국', '횟집', '우동', '라멘', '호떡', '치킨', '피자', '시장',
    '편의점', '레스토랑', '백화점', 'restaurant', 'cafe', 'coffee', 'bakery',
    'chicken', 'market', 'ramen', 'tonkatsu', 'noodles', 'seafood', 'koreanbbq',
}

REJECT_OSM_CATEGORIES = {'boundary', 'place', 'railway', 'highway', 'waterway', 'natural', 'route'}


def haversine_km(lat1, lng1, lat2, lng2):
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return r * 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def get_centre(key):
    if key in AREA_CENTRES:
        return AREA_CENTRES[key]
    return EXTRA_CENTRES[key]


def load_cache():
    if CACHE_PATH.exists():
        return json.loads(CACHE_PATH.read_text(encoding='utf-8'))
    return {}


def save_cache(cache):
    CACHE_PATH.write_text(json.dumps(cache, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


class NominatimClient:
    def __init__(self, cache):
        self.cache = cache
        self.last_req = 0.0
        self.network_calls = 0

    def search(self, query, centre_lat, centre_lng):
        dlat, dlng = 0.05, 0.06
        vb = (
            f'{centre_lng - dlng:.5f},{centre_lat + dlat:.5f},'
            f'{centre_lng + dlng:.5f},{centre_lat - dlat:.5f}'
        )
        cache_key = f'{query}|{vb}'
        if cache_key in self.cache:
            return self.cache[cache_key]

        wait = MIN_REQ_INTERVAL - (time.monotonic() - self.last_req)
        if wait > 0:
            time.sleep(wait)

        params = urllib.parse.urlencode({
            'format': 'jsonv2',
            'q': query,
            'limit': 5,
            'viewbox': vb,
            'bounded': 1,
            'accept-language': 'ko,en',
        })
        url = f'{NOMINATIM_URL}?{params}'
        req = urllib.request.Request(url, headers={'User-Agent': USER_AGENT})
        last_err = None
        for attempt in range(3):
            try:
                self.last_req = time.monotonic()
                self.network_calls += 1
                with urllib.request.urlopen(req, timeout=20) as resp:
                    data = json.loads(resp.read().decode('utf-8'))
                self.cache[cache_key] = data
                if self.network_calls % 20 == 0:
                    save_cache(self.cache)
                return data
            except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as e:
                last_err = e
                time.sleep(2.0 * (attempt + 1))
        raise RuntimeError(f'Nominatim failed for {query!r}: {last_err}')


def strip_branch_ko(s):
    s = re.sub(r'\s+', ' ', s).strip()
    stripped = BRANCH_SUFFIX_RE.sub('', s).strip()
    return stripped or s


def segment_ko(s):
    """Insert spaces at common Korean prefix/suffix boundaries for Nominatim tokenization."""
    out = s
    out = re.sub(r'(\d+번)([가-힣])', r'\1 \2', out)
    out = re.sub(r'(\d{4})([가-힣])', r'\1 \2', out)
    for pref in sorted(KO_PREFIXES, key=len, reverse=True):
        if out.startswith(pref) and len(out) > len(pref) + 1:
            rest = out[len(pref):]
            if not rest.startswith(' '):
                out = pref + ' ' + rest
            break
    for suf in sorted(KO_SUFFIXES, key=len, reverse=True):
        idx = out.find(suf)
        if idx > 1 and out[idx - 1] != ' ':
            out = out[:idx] + ' ' + out[idx:]
            break
    return re.sub(r'\s+', ' ', out).strip()


def norm_token(s):
    s = re.sub(r'\([^)]*\)', '', s or '')
    s = strip_branch_ko(s)
    s = re.sub(r'\b(main branch|branch)\b', '', s, flags=re.I)
    return re.sub(r'[\s·\-\'\".,/&:!?~]+', '', s).lower()


def extract_branch_tokens(s):
    """Return branch/number identifiers like '2호점', '본점', '서울숲점', '명동중앙점'."""
    tokens = []
    for m in re.finditer(r'(\d+호점|본점|직영점|[가-힣]+점)', s or ''):
        tokens.append(m.group(1))
    return tokens


def candidate_names_for_match(name_en, name_ko):
    names = []
    for raw in (name_ko, name_en):
        if not raw:
            continue
        for part in [raw] + re.findall(r'\(([^)]+)\)', raw):
            n = norm_token(part)
            if n and n not in GENERIC_CORE_WORDS:
                names.append(n)
        outer = re.sub(r'\([^)]*\)', '', raw).strip()
        # Strip trailing ", descriptor" from English names like "Seunggi Ssiat Hotteok, Nampo"
        if raw == name_en and ',' in outer:
            first = outer.split(',', 1)[0].strip()
            nf = norm_token(first)
            if nf and nf not in GENERIC_CORE_WORDS:
                names.append(nf)
    # Deduplicate preserving order
    seen = set()
    res = []
    for n in names:
        if n not in seen:
            seen.add(n)
            res.append(n)
    return res


def hit_matches(hit, venue_norms):
    cat = hit.get('category', '')
    if cat in REJECT_OSM_CATEGORIES:
        return False

    hit_raw = (hit.get('name') or '').strip()
    disp_first = (hit.get('display_name') or '').split(',')[0].strip()
    candidates = [x for x in (hit_raw, disp_first) if x]
    if not candidates:
        return False

    for cand in candidates:
        hn = norm_token(cand)
        if not hn or hn in GENERIC_CORE_WORDS:
            continue
        for vn in venue_norms:
            if vn == hn:
                return True
            shorter = min(len(vn), len(hn))
            has_ko = bool(re.search(r'[가-힣]', vn)) and bool(re.search(r'[가-힣]', hn))
            min_len = 2 if has_ko else 4
            if shorter >= min_len and (vn in hn or hn in vn):
                # Avoid matching when the shorter string is just a generic word
                short_s = vn if len(vn) <= len(hn) else hn
                if short_s not in GENERIC_CORE_WORDS:
                    return True
    return False


def extract_branch_locs(s):
    """Return location-specific branch tokens like '인사동점', '신촌점' (excluding 본점/직영점/N호점)."""
    locs = []
    for m in re.finditer(r'([가-힣]+점)', s or ''):
        tok = m.group(1)
        if tok not in ('본점', '직영점') and not re.match(r'^\d+호점$', tok):
            locs.append(tok)
    return locs


DENSE_SEOUL_AREAS = {
    'seochon', 'anguk-insadong-ikseon', 'gwangjang',
    'myeongdong', 'seongsu', 'mangwon', 'noryangjin',
}


def pick_best_hit(hits, name_en, name_ko, ref_lat, ref_lng, centre_key=''):
    venue_norms = candidate_names_for_match(name_en, name_ko)
    branch_tokens = extract_branch_tokens(name_ko)
    venue_branch_locs = set(extract_branch_locs(name_ko))
    max_dist = 1.5 if centre_key in DENSE_SEOUL_AREAS else MAX_DIST_KM

    # Check if venue explicitly specifies a market/neighbourhood prefix
    req_prefix = None
    for pref in ('광장시장', '인사동', '명동', '성수', '망원', '노량진', '해운대', '광안리', '부산역', '남포', '서촌'):
        if (name_ko or '').startswith(pref):
            req_prefix = pref
            break

    valid = []
    for h in hits:
        try:
            lat = float(h['lat'])
            lng = float(h['lon'])
        except (KeyError, ValueError, TypeError):
            continue
        dist = haversine_km(lat, lng, ref_lat, ref_lng)
        if dist > max_dist:
            continue
        if not hit_matches(h, venue_norms):
            continue
        hit_name_only = (h.get('name') or '')
        hit_disp = (h.get('display_name') or '')
        hit_branch_locs = set(extract_branch_locs(hit_name_only))
        if venue_branch_locs and hit_branch_locs and not (venue_branch_locs & hit_branch_locs):
            continue
        if req_prefix and dist > 1.0 and req_prefix not in hit_disp:
            continue
        h_name = hit_name_only + ' ' + hit_disp
        branch_score = sum(1 for bt in branch_tokens if bt in h_name)
        valid.append((branch_score, -dist, lat, lng, h))

    if not valid:
        return None
    valid.sort(key=lambda x: (x[0], x[1]), reverse=True)
    _, _, lat, lng, h = valid[0]
    return lat, lng, h


def build_queries(name_en, name_ko, centre_key):
    queries = []

    def add(q):
        q = re.sub(r'\s+', ' ', (q or '').strip())
        if q and q not in queries:
            queries.append(q)

    if name_ko:
        outer_ko = re.sub(r'\([^)]*\)', '', name_ko).strip()
        inners_ko = re.findall(r'\(([^)]+)\)', name_ko)
        add(outer_ko)
        if name_en and re.search(r'(?:\d+점$|광화문$)', outer_ko):
            add(re.sub(r'\([^)]*\)', '', name_en).split(',')[0].strip())
            add(re.sub(r'\s+(?:main branch|branch|\d{4})$', '', re.sub(r'\([^)]*\)', '', name_en).split(',')[0].strip(), flags=re.I).strip())
        for inner in inners_ko:
            add(inner)
        stripped = strip_branch_ko(outer_ko)
        if stripped != outer_ko:
            add(stripped)
        ko_words = stripped.split()
        if len(ko_words) >= 2 and len(ko_words[0]) >= 2 and ko_words[0] not in KO_PREFIXES and ko_words[0] not in GENERIC_CORE_WORDS:
            add(ko_words[0])
        seg = segment_ko(outer_ko)
        if seg != outer_ko:
            add(seg)
        seg_stripped = segment_ko(stripped)
        if seg_stripped != stripped:
            add(seg_stripped)
        # Drop leading district if still unspaced/long
        for pref in KO_PREFIXES:
            if stripped.startswith(pref) and len(stripped) >= len(pref) + 2:
                rest = stripped[len(pref):].strip()
                if rest and rest not in GENERIC_CORE_WORDS:
                    add(rest)
                break

    if name_en:
        clean_en = re.sub(r'\([^)]*\)', '', name_en).split(',')[0].strip()
        add(clean_en)
        # Strip trailing branch/year numbers like "Paris Baguette Gwanghwamun 1945"
        short_en = re.sub(r'\s+(?:main branch|branch|\d{4})$', '', clean_en, flags=re.I).strip()
        if short_en and short_en != clean_en:
            add(short_en)
        # Try bare brand prefix if multi-word (e.g. "Paris Baguette Gwanghwamun" -> "Paris Baguette")
        words = short_en.split()
        if len(words) >= 3:
            add(' '.join(words[:2]))
        dist_en = AREA_DISTRICTS_EN.get(centre_key)
        if dist_en and clean_en and dist_en.split()[0].lower() not in clean_en.lower():
            add(f'{clean_en} {dist_en.split()[0]}')

    return queries


def is_generic_venue(name_en, name_ko):
    s = (name_en or '').strip().lower()
    for pat in GENERIC_VENUE_PATTERNS:
        if re.match(pat, s, re.I):
            return True
    return False


def resolve_venue(client, name_en, name_ko, centre_key):
    ref_lat, ref_lng = get_centre(centre_key)
    q_en, q_ko = SEARCH_OVERRIDES.get(name_en, (name_en, name_ko))
    if not q_ko:
        q_ko = name_ko

    if is_generic_venue(name_en, q_ko):
        return {
            'lat': round(ref_lat, 5),
            'lng': round(ref_lng, 5),
            'precision': 'area',
            'source': 'area-centre',
            'osm_name_ko': '',
            'reason': 'generic/placeholder venue description',
        }

    queries = build_queries(q_en, q_ko, centre_key)
    for q in queries:
        hits = client.search(q, ref_lat, ref_lng)
        picked = pick_best_hit(hits, q_en, q_ko, ref_lat, ref_lng, centre_key)
        if picked:
            lat, lng, h = picked
            hit_name = (h.get('name') or '').strip()
            osm_ko = hit_name if re.search(r'[가-힣]', hit_name) else ''
            return {
                'lat': round(lat, 5),
                'lng': round(lng, 5),
                'precision': 'exact',
                'source': 'osm-nominatim',
                'osm_name_ko': osm_ko,
                'reason': None,
            }

    max_dist = 1.5 if centre_key in DENSE_SEOUL_AREAS else MAX_DIST_KM
    return {
        'lat': round(ref_lat, 5),
        'lng': round(ref_lng, 5),
        'precision': 'area',
        'source': 'area-centre',
        'osm_name_ko': '',
        'reason': f'no OSM Nominatim match within {max_dist:g} km of {centre_key}',
    }


def split_restaurant_field(stop):
    """Parse stop['restaurant'] (or stop['nav'] if None) into primary venue tuples."""
    rest = stop.get('restaurant')
    if not rest:
        nav = stop.get('nav') or {}
        name = nav.get('name') or stop.get('place') or ''
        name_ko = nav.get('name_ko') or ''
        return [(name, name_ko)]

    # Remove trailing ", or a backup below"
    cleaned = re.sub(r',\s*or a backup below\b.*$', '', rest, flags=re.I).strip()
    # Normalise " · Alts: " and " · " and " / " (between venues) and " or " inside Alts.
    parts = re.split(r'\s*·\s*', cleaned)
    venues = []
    for p in parts:
        is_alts = bool(re.match(r'^Alts:\s*', p))
        p = re.sub(r'^Alts:\s*', '', p).strip()
        subparts = re.split(r'(?:\s+or\s+|,\s+)(?=[A-Z0-9])', p) if is_alts else [p]
        for sp in subparts:
            # Handle "A / B" between venues (not "1F/2F" or "Nampo/Yeongdo")
            slash_parts = re.split(r'\s+/\s+', sp)
            for vp in slash_parts:
                vp = vp.strip()
                if not vp:
                    continue
                # Extract "(한글)" if it contains Hangul
                m_ko = re.search(r'\(([^)]*[가-힣][^)]*)\)', vp)
                name_ko = m_ko.group(1).strip() if m_ko else ''
                # Check for "(alt: ...)" like wet.d9[5]
                m_alt = re.match(r'^(.+?)\s*\(alt:\s*(.+?)\)$', vp, flags=re.I)
                if m_alt:
                    venues.append((m_alt.group(1).strip(), ''))
                    venues.append((m_alt.group(2).strip(), ''))
                else:
                    venues.append((vp, name_ko))
    return venues


def venue_key_for_lookup(raw_name):
    """Canonical short key to check SEARCH_OVERRIDES / centre mapping."""
    if raw_name in SEARCH_OVERRIDES:
        return raw_name
    no_paren = re.sub(r'\s*\([^)]*\)', '', raw_name).strip()
    if no_paren in SEARCH_OVERRIDES:
        return no_paren
    no_colon = raw_name.split(':', 1)[0].strip()
    if no_colon in SEARCH_OVERRIDES:
        return no_colon
    return no_paren or raw_name


def stop_venue_centre(day_id, stop_kind, stop, venue_name, role):
    """Choose the relevant area/pin centre key for a specific meal venue."""
    vl = venue_name.lower()
    if 'kkanbu chicken myeongdong' in vl or 'wangbijib myeongdong' in vl:
        return 'myeongdong'
    if 'hongdae' in vl or 'yeonnam' in vl:
        return 'hongdae'
    if 'la touchante' in vl or 'deep blue lake' in vl or 'mangwon' in vl:
        return 'mangwon'
    if 'noryangjin' in vl or '5th-floor restaurants' in vl:
        return 'noryangjin'
    if 'everland' in vl or 'caribbean bay' in vl or 'lunch at the resort' in (stop.get('place') or '').lower():
        return 'everland'
    if 'lotte world mall' in vl:
        return 'jamsil'
    if "i'park mall" in vl:
        return 'yongsan'
    if 'shinsegae centum city' in vl:
        return 'shinsegae'
    if 'gwanghwamun' in vl or 'fourb roasters' in vl or 'paris baguette' in vl:
        return 'gwhsq'
    if 'gwangjang' in vl or 'soonhee' in vl or 'buchon' in vl or 'monyeo' in vl or 'gohyang' in vl:
        return 'gwangjang'
    if 'anguk' in vl or 'insadong' in vl or 'sotnaeeum' in vl or 'jonggamandu' in vl or 'seoncheon' in vl or 'busan sikdang' in vl or 'insa dodam' in vl:
        return 'anguk-insadong-ikseon'
    if 'ramura' in vl or 'seongsu' in vl:
        return 'seongsu'
    if 'haeundae' in vl or 'geumsubokguk' in vl or 'geumsu bokguk' in vl or 'haemok' in vl:
        return 'haeundae'
    if 'gwangalli' in vl or 'ojingeorang' in vl or 'sikbok' in vl or 'geumsinjeonseon' in vl:
        return 'gwangalli'
    if 'myeongdong' in vl or 'sogong' in vl or 'yunseul' in vl or 'dookupsam' in vl or 'lotte dept' in vl or 'lotte department' in vl:
        return 'myeongdong'
    if re.search(r'\byeongdo\b', vl) or 'geumyeong' in vl or 'tonseom' in vl or 'oginejip' in vl:
        return 'yeongdo'
    if 'nampo' in vl or 'jagalchi' in vl or 'biff' in vl or '18beon' in vl or 'halmae' in vl or 'honggane' in vl:
        return 'nampo-jagalchi'
    if 'seochon' in vl or 'tongin' in vl or 'tosokchon' in vl or 'mirak' in vl or 'ongsimi' in vl or 'gimjinmoksam' in vl or 'doryang' in vl or 'kandasoba' in vl or 'leedorim' in vl or 'hyoja' in vl or 'phal' in vl or 'wonchang' in vl or 'respirer' in vl or 'saucisson' in vl or 'miyu' in vl or 'sejong village' in vl or 'convenience store' in vl:
        return 'seochon'

    # Fallbacks by day_id & place
    pl = (stop.get('place') or '').lower()
    if day_id in ('d1', 'd2', 'd3', 'd4') and ('seochon' in pl or 'tongin' in pl or 'jongno' in pl or 'palace' in pl or 'tosokchon' in pl):
        return 'seochon'
    if day_id == 'd4':
        return 'nampo-jagalchi'
    if day_id == 'd5':
        return 'yeongdo' if 'yeongdo' in pl and 'nampo' not in pl else ('yeongdo' if role == 'primary' and 'lunch' in pl else 'nampo-jagalchi')
    if day_id == 'd6':
        return 'haeundae' if 'haeundae' in pl else 'gwangalli'
    if day_id in ('d7', 'd8', 'd10'):
        return 'myeongdong'
    if day_id == 'd9':
        return 'mangwon'
    return 'seochon'


def process_meal_stop(client, lookup_memo, day_id, stop_kind, stop, fallbacks_log):
    geo_list = []
    primaries = split_restaurant_field(stop)
    for raw_name, inline_ko in primaries:
        vkey = venue_key_for_lookup(raw_name)
        centre_key = stop_venue_centre(day_id, stop_kind, stop, raw_name, 'primary')
        name_ko = inline_ko
        if not name_ko and stop.get('nav') and len(primaries) == 1:
            name_ko = stop['nav'].get('name_ko') or ''
        memo_k = (vkey, name_ko, centre_key)
        if memo_k not in lookup_memo:
            lookup_memo[memo_k] = resolve_venue(client, vkey, name_ko, centre_key)
        res = lookup_memo[memo_k]
        final_ko = name_ko or res['osm_name_ko'] or ''
        geo_list.append({
            'name': raw_name,
            'name_ko': final_ko,
            'lat': res['lat'],
            'lng': res['lng'],
            'precision': res['precision'],
            'source': res['source'],
            'role': 'primary',
        })
        if res['precision'] == 'area':
            fallbacks_log.append((f'{stop_kind} {day_id}', raw_name, centre_key, res['reason']))

    for b in stop.get('backups') or []:
        b_name = b['name']
        b_ko = b.get('query') or ''
        vkey = venue_key_for_lookup(b_name)
        centre_key = stop_venue_centre(day_id, stop_kind, stop, b_name, 'backup')
        memo_k = (vkey, b_ko, centre_key)
        if memo_k not in lookup_memo:
            lookup_memo[memo_k] = resolve_venue(client, vkey, b_ko, centre_key)
        res = lookup_memo[memo_k]
        final_ko = b_ko or res['osm_name_ko'] or ''
        geo_list.append({
            'name': b_name,
            'name_ko': final_ko,
            'lat': res['lat'],
            'lng': res['lng'],
            'precision': res['precision'],
            'source': res['source'],
            'role': 'backup',
        })
        if res['precision'] == 'area':
            fallbacks_log.append((f'{stop_kind} {day_id} backup', b_name, centre_key, res['reason']))

    stop['geo'] = geo_list


def write_report(stats, fallbacks):
    REPORT_PATH.parent.mkdir(parents=True, exist_ok=True)
    lines = [
        '# Phase 1 — Food Venue Geocoding Coverage Report',
        '',
        '## Summary Counts',
        '',
        '| Group | Stops | Venues / Entries | Exact (`osm-nominatim`) | Area fallback (`area-centre`) |',
        '| --- | ---: | ---: | ---: | ---: |',
    ]
    for label, stops_n, total_n, exact_n, area_n in stats:
        pct = (100.0 * exact_n / total_n) if total_n else 0.0
        lines.append(f'| {label} | {stops_n} | {total_n} | {exact_n} ({pct:.1f}%) | {area_n} |')

    lines.extend([
        '',
        '## `"What to eat nearby"` Code Path in `app.js`',
        '',
        '- `renderRightNow()` (`app.js:1429–1574`, Eat nearby card at `app.js:1480–1564`) resolves the active neighbourhood via `resolveEatArea(plan)` (`app.js:1347–1362`) and `fallbackEatArea(plan)` (`app.js:1326–1345`) using `AREA_META` (`app.js:47–60`) and `DATA.must_eat.areas`.',
        '- It **directly iterates `DATA.must_eat.areas[*].entries[]`** (`activeArea.entries` sorted by `rank`, filtered by `classifyMustEat(e)`, sliced to top 3 at `app.js:1506–1508`) to render `<ul class="rn-picks">` (`app.js:1510–1526`, `1552`). It does **not** use separate area-level pick lists or queries; each pick constructs Naver/Kakao search links from `(e.name_ko || e.name_en) + " " + meta.ko`, plus a hardcoded convenience-store row (`편의점`) at `app.js:1529–1559`.',
        '',
        '## Area-Precision Fallbacks',
        '',
    ])
    for group, name, centre_key, reason in fallbacks:
        lat, lng = get_centre(centre_key)
        lines.append(f'- **[{group}]** `{name}` → `{centre_key}` (`{lat:.5f}, {lng:.5f}`) — {reason}')

    lines.append('')
    text = '\n'.join(lines)
    REPORT_PATH.write_text(text, encoding='utf-8')
    print('\n' + text)


def main():
    data = json.loads(DATA_PATH.read_text(encoding='utf-8'))
    cache = load_cache()
    client = NominatimClient(cache)
    lookup_memo = {}
    fallbacks_log = []

    # 1. Normal & Plan B meal stops
    normal_stops = 0
    plan_b_stops = 0
    for day in data['days']:
        did = day['id']
        for s in day['stops']:
            if s.get('type') == 'meal':
                normal_stops += 1
                process_meal_stop(client, lookup_memo, did, 'Normal', s, fallbacks_log)
        pb = day.get('plan_b')
        if pb:
            for s in pb.get('stops', []):
                if s.get('type') == 'meal':
                    plan_b_stops += 1
                    process_meal_stop(client, lookup_memo, did, 'Plan B', s, fallbacks_log)

    # 2. Wet-weather meal stops (reuses lookup_memo for duplicated restaurants)
    wet_stops = 0
    for wd in data['wet_weather']['days']:
        wid = wd['id']
        for s in wd.get('stops', []):
            if s.get('type') == 'meal':
                wet_stops += 1
                process_meal_stop(client, lookup_memo, wid, 'Wet', s, fallbacks_log)

    # 3. must_eat entries
    me_total = 0
    me_exact = 0
    me_area = 0
    for area in data['must_eat']['areas']:
        slug = area['slug']
        for entry in area['entries']:
            me_total += 1
            memo_k = (entry['name_en'], entry['name_ko'], slug)
            if memo_k not in lookup_memo:
                lookup_memo[memo_k] = resolve_venue(client, entry['name_en'], entry['name_ko'], slug)
            res = lookup_memo[memo_k]
            entry['geo'] = {
                'lat': res['lat'],
                'lng': res['lng'],
                'precision': res['precision'],
                'source': res['source'],
            }
            if res['precision'] == 'exact':
                me_exact += 1
            else:
                me_area += 1
                fallbacks_log.append((f'must_eat:{slug} #{entry["rank"]}', f'{entry["name_en"]} ({entry["name_ko"]})', slug, res['reason']))

    save_cache(cache)
    DATA_PATH.write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')

    def count_group(stops_iter):
        tot = ex = ar = 0
        for s in stops_iter:
            for g in s['geo']:
                tot += 1
                if g['precision'] == 'exact':
                    ex += 1
                else:
                    ar += 1
        return tot, ex, ar

    n_tot, n_ex, n_ar = count_group(
        s for d in data['days'] for s in d['stops'] if s.get('type') == 'meal'
    )
    pb_tot, pb_ex, pb_ar = count_group(
        s for d in data['days'] if d.get('plan_b') for s in d['plan_b'].get('stops', []) if s.get('type') == 'meal'
    )
    w_tot, w_ex, w_ar = count_group(
        s for wd in data['wet_weather']['days'] for s in wd.get('stops', []) if s.get('type') == 'meal'
    )

    stats = [
        ('Normal meals', normal_stops, n_tot, n_ex, n_ar),
        ('Plan B meals', plan_b_stops, pb_tot, pb_ex, pb_ar),
        ('Wet-weather meals', wet_stops, w_tot, w_ex, w_ar),
        ('must_eat entries', len(data['must_eat']['areas']), me_total, me_exact, me_area),
    ]
    write_report(stats, fallbacks_log)
    print(f'\nNominatim network calls made: {client.network_calls}; cache entries: {len(cache)}')


if __name__ == '__main__':
    main()
