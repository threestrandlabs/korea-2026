# Trip-ready update Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the Korea 2026 trip page reliable on the street: works offline, has Naver/Kakao/taxi buttons on every stop, opens on today, includes the agreed plan fixes and meal backups, and gets a light Chiikawa reskin.

**Architecture:** Same static site (`index.html` + `app.js` + `data.json` + `styles.css`) on GitHub Pages. Data changes are scripted edits to `data.json`. A service worker gives offline support. No build step.

**Tech Stack:** Vanilla JS (ES5 style, as existing), CSS, Python 3 for data edits and checks, Playwright (pre-installed) for render tests through request interception (no local server).

**Spec:** `docs/superpowers/specs/2026-12-06-trip-ready-design.md`

## Global Constraints

- No exact stay addresses anywhere. Neighbourhood level only.
- No backend, no framework, no new runtime dependencies.
- Every meal backup is a looked-up, real place. Anything unconfirmed is left out or marked "check hours on Naver".
- Booked = flights, 3 stays, Day 4 KTX 13:18→15:59 only.
- Keep the 3 palettes + dark mode. Chiikawa characters stay local images (personal page).

## Review Focus

1. Offline first open after deploy: the old cached version must not hide the new `data.json` → network-first for data, cache version bump.
2. Stops with no coordinates (flights, "TBD" meals): no broken nav buttons are rendered.
3. Times like "10:00–12:30", "9:30" and "21:15" must all parse for the next-stop highlight. Unparseable times are ignored.
4. Outside the trip dates, the page opens on the Overview (no jump).
5. Wrong pins send you to the wrong place: The Hyundai Seoul (D9) currently points to Hyundai City Outlet Dongdaemun. A data check asserts that every stop's nav exists and lies inside Korea's bounding box.

---

### Task 1: Data fixes + stop nav coordinates
**Files:** Modify `data.json` via `tools/edit_data.py` (kept in repo for re-runs); Test: `tools/check_data.py`
- [ ] `check_data.py` asserts: every activity/meal/hotel stop except TBD-only ones has `nav{name,name_ko,lat,lng}` inside lat 33–39, lng 124–132; D4 KTX stop says 13:18 and Booked; D9 has no Wangbijib stop; the optional flag is on the 4 named stops; the D9 Hyundai pin is in Yeouido (lng < 126.95).
- [ ] Run it → FAIL. Implement the edits → PASS. Commit.

### Task 2: Meal backups
**Files:** `data.json` (`stop.backups[]`, `stop.nearby_query`); Test: `check_data.py` asserts every meal has ≥2 backups with name/name_ko/lat/lng, or is the D9 café stop.
- [ ] Research, add, check, commit.

### Task 3: App features
**Files:** `app.js`; Test: `tests/render.test.js` (Playwright, routes the files from disk)
- `naverUrl(nav)`, `kakaoUrl(nav)`, taxi card overlay (`open-taxi`), `todayIndexKST(days, now)`, `nextStopIndex(stops, nowMinutes)`, optional styling, backups `<details>`, first-timer checklist, collapsed Good-to-know, offline/updated note.
- [ ] The tests assert: D2 renders N Naver links; the taxi card shows Korean text; a fake date of 2026-12-17 opens #d5; a fake date of 2026-12-30 opens the overview; no `href="undefined"` anywhere.

### Task 4: Offline
**Files:** create `sw.js`, `manifest.webmanifest`, `img/icon-192.png`, `img/icon-512.png`; modify `index.html`.
- [ ] The test asserts that the manifest is linked and parses, and that `sw.js` lists every `-800.webp`.

### Task 5: Chiikawa reskin
**Files:** `styles.css`, `app.js` (character placements).
- [ ] Screenshot check at phone size, light and dark.

### Task 6: Ship
- [ ] Run all checks, push the branch, merge to `main`, push `main` (the user asked for this explicitly).
