# Korea 2026 trip page: trip-ready update — design

Date: 6 Dec 2026 (trip starts Sun 13 Dec 2026)

## Why

James and a friend will use this page on their phones as the trip guide for Seoul + Busan (13–22 Dec). It is James's first trip to Seoul. Right now they don't trust it to get them to places: it needs internet to open, only the "All places" list has map links, and the map buttons go to Google Maps, which can't route public transport in Korea. They also want a calmer trip without missing the highlights, backup food options for when a place is packed, and a cuter Chiikawa look.

## Goals

1. **Works with no signal.** After the first visit, the whole page opens offline (trip data, character images, 800px photos), and you can add it to your home screen.
2. **"Take me there" on every stop.** Each stop that has a place gets a **Naver Map** public-transport directions button (main), plus Kakao Map as a backup and a "show taxi driver" Korean name card.
3. **Opens on today.** During 13–22 Dec (Korea time) the page opens on today's day and highlights the next stop.
4. **First time in Seoul checklist** on the Overview: apps to install (Naver Map, Kakao T, Papago), T-money card, cash, Naver Map in English, and so on.
5. **Plan fixes** (agreed in chat):
   - Day 4: booked KTX 13:18 → 15:59 (Booked). Huinnyeoul moves after check-in, for twilight (no sunset).
   - Day 4 morning (no lunch, so make breakfast count): 10:00–11:00 late breakfast near the Seochon stay → pack → **check out 11:30** → taxi about 11:45 → Seoul Station about 12:05 → grab train snacks → KTX 13:18. Main pick: Tosokchon Samgyetang (opens 10:00, so arrive at opening to beat the lunch queue). Backups: Leedorim Blot Coffee X Bake (bakery café, opens 08:00), PHAL (brunch 10:00–14:00), Hyoja Bakery (hours unconfirmed: check Naver). Each gets Naver buttons like other meals.
   - Day 4 dinner: Jagalchi becomes a Busan pork gukbap dinner near Nampo or Yeongdo, so there's only one fish market in the trip (Noryangjin).
   - Day 7 KTX Busan → Seoul stays "Needs booking", with a nudge to book soon (Saturday).
   - Day 1 dinner: fall back to whatever's open near Seochon or a convenience store (Tongin Market is closed by then).
   - Day 9: keep Noryangjin sashimi as the farewell dinner and remove the Wangbijib dinner. Korean BBQ stays on Day 8.
   - Tag **"⭐ Optional — skip if tired"** on Naksan (D2), Bugak Skyway (D3), Seoullo (D7) and Gwangalli bridge lights (D6). Optional stops look lighter in the timeline.
   - Blueline sky capsule (D6): "Needs booking", with a link to the official site (bluelinepark.com) and the Klook backup.
   - Booking statuses match reality: only flights, the three stays and the Day 4 KTX are booked.
6. **Backup meals.** Every meal stop gets 2–3 named backups within about a 5-minute walk, each with a dish, rough price, a cash-only flag where known, and a Naver button. Then a "🔍 More food nearby" Naver search link. They sit behind a tap ("If it's crowded").
7. **Light Chiikawa reskin.** Same layout and tabs. Chiikawa and Hachiware appear in more places, cards are softer and rounder, and "Good to know" is folded shut.

## Non-goals

- No backend, accounts, syncing or shared check-offs between the two phones. Both open the same link.
- No exact stay addresses. The hosts give those in the Airbnb app.
- No rebuild or framework. Keep the vanilla `app.js` + `data.json` + `styles.css`.

## Anti-goals (failure even if it "works")

- A stale offline copy that hides plan changes. The app must check for new data when online and show "updated" or "offline copy from <time>".
- A cluttered timeline. Backups and Plan B stay folded away.
- Invented restaurants. Every backup is looked up. If it can't be confirmed, it's left out.
- A broken page mid-trip. Verify on a phone-sized browser before handing over.

## Approaches considered

- **A. Improve the current page (chosen).** Service worker + manifest, navigation buttons built from coordinates, today view, data fixes, reskin. It's the smallest change that fixes the trust problem and fits the time left.
- B. A plus a downloadable single-file offline copy. Rejected: they'd have to re-download it after every change, and A's offline cache already covers this.
- C. A real app with shared state. Rejected: too much to build safely in a week, and more ways to break.

## How (decided)

- **Offline:** `sw.js` + `manifest.webmanifest` + home-screen icon (Chiikawa).
  - Precache the app shell, `data.json`, the character PNGs and all `-800.webp` photos (about 4.4 MB).
  - Cache the 1800px photos and fonts the first time they're viewed or loaded.
  - `data.json` uses network-first with cache fallback. The app shows an "offline copy" note when it fell back.
  - Bump the cache version on every deploy.
- **Navigation links** are built from `lat`/`lng`/`name_ko`:
  - Naver: app deep link `nmap://route/public?dlat=..&dlng=..&dname=..&appname=..`, with a web fallback to a Naver Map search for `name_ko`.
  - Kakao: `https://map.kakao.com/link/to/<name>,<lat>,<lng>`.
  - Taxi card: a full-screen Korean name, plus English, to show the driver.
- **Data:** each stop gets an optional `nav: {name, name_ko, lat, lng}`, filled from the matching `map_pins` entry or looked up. Stops with no place (Lunch "TBD", flights) get none. Optional stops get `optional: true`. Meals get `backups: [{name, name_ko, dish, price, cash_only, lat, lng}]`.
- **Today:** compare the date in `Asia/Seoul` with `day.date`. On first load with no hash during the trip, jump to that day. Next stop = first stop whose start time is later than the current KST time.

## Left to the builder

- Which Naver URL form reliably opens the app on iOS and Android, with a fallback. Test the forms in a browser, then ask James to tap one on his phone before the trip.
- Exact Chiikawa placements and colours, within "light reskin". Keep the existing three palettes and dark mode.
- Wording of the first-timer checklist.
