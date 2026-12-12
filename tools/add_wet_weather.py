#!/usr/bin/env python3
"""Merge /workspace/korea-2026/wet-weather-plan.json into data.json under "wet_weather". Re-runnable."""
import json
import re
from pathlib import Path

SRC = Path('/workspace/korea-2026/wet-weather-plan.json')
DST = Path('data.json')

# Strip stay privacy leaks: Ogin-gil street numbers, host name starting Soy*, airbnb listing URLs, internal_notes.
PRIVACY_PATTERNS = [
    (re.compile(r'https?://(?:www\.)?airbnb\.[^\s"\'<>]+', re.I), '[stay link removed]'),
    (re.compile(r'\bOgin[-a-z0-9 ]*gil(?:\s*\d+(?:-\d+)?)?', re.I), 'Seochon'),
    (re.compile(r'옥인길(?:\s*\d+(?:-\d+)?)?'), '서촌'),
    (re.compile(r'\bSoy(?!ang\b)[a-z]{2,}\b'), '[host]'),
]


def sanitise_text(text):
    for pat, repl in PRIVACY_PATTERNS:
        text = pat.sub(repl, text)
    return text


def clean(obj):
    if isinstance(obj, dict):
        return {k: clean(v) for k, v in obj.items() if k not in ('internal_notes', 'clashes')}
    if isinstance(obj, list):
        return [clean(v) for v in obj]
    if isinstance(obj, str):
        return sanitise_text(obj)
    return obj


def main():
    wet = json.loads(SRC.read_text(encoding='utf-8'))
    data = json.loads(DST.read_text(encoding='utf-8'))

    data['wet_weather'] = clean({
        'forecast_summary': wet['forecast_summary'],
        'days': wet['days'],
    })

    DST.write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print('wet_weather merged:', len(data['wet_weather']['days']), 'days,',
          sum(len(d['stops']) for d in data['wet_weather']['days']), 'stops')


if __name__ == '__main__':
    main()
