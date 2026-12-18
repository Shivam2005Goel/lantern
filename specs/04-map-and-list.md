# 04 · Live map and list (Phase 5)

Status: done 18 Dec (browser test 18/18 at 360 px on a production build against the live API; real-phone check on mobile data deferred to Phase 12)

## Goal

A volunteer on a night patrol opens the app and, within seconds, sees which shelters near them have a free bed right now, how fresh that count is, and how far away each one is, on a list and on a map.

## Acceptance criteria

1. From Kashmere Gate (the demo start), the list shows the shelters with free beds **within 2 km, nearest first**. With the demo seed that is 5 shelters.
2. Stale shelters are **greyed out**, shown below the ones with beds, and never counted as available.
3. Every shelter shows "updated X min ago". The list and map refresh **every 15 s without a page reload**.
4. Filters work: men / women / family, and "has free beds" (on by default).
5. The map (Amazon Location, dark style, India's official borders) shows a colour-coded pin per shelter and the volunteer's position. Tapping a pin shows the same card as the list.
6. The list is on screen in **under 3 s on a throttled 4G connection** (360 px), without waiting for the map.
7. The volunteer's location is **never sent to the server**.
8. Lint, tests, build and `sam build` pass. A browser test at 360 px covers criteria 1–7.

## Screen

`/volunteer`, Hindi by default with the English switch, dark, phone first.

```text
┌──────────────────────────────┐
│ Lantern · वॉलंटियर [English] │
│ 📍 आपकी जगह · Kashmere Gate    │  location line + "change"
│ [ सूची ] [ नक्शा ]             │  List / Map tabs (List is default)
│ [पुरुष][महिला][परिवार] [खाली ✓] │  filters: men / women / family, has free beds
│ दायरा: [2 km] [5 km] [सब]       │  radius
├──────────────────────────────┤
│ Demo Shelter · Yamuna Pushta  │  card
│ ● खाली हैं · 18 बिस्तर         │  status chip + available beds
│ 1.2 km · 4 मिनट पहले · पुरुष    │  distance · age · who it serves
│ [ 📞 कॉल करें ]                │  tel: link to caretaker
├──────────────────────────────┤
│ …                              │
├──────────────────────────────┤
│ हाल में अपडेट नहीं — पहले कॉल करें │  stale section, greyed
│ Demo Shelter · Shahdara  (grey) │
└──────────────────────────────┘
```

### Cards

- Name, status chip (same colours as the caretaker screen), available beds (only for Beds free and Few left), distance, "updated X min ago", who it serves, and a **Call caretaker** button (`tel:` link).
- **Stale** cards are grey, say "No recent update — call first", and never show a bed count as available. The last reported count appears only as "last said N, X h ago".
- "Hold a bed" and "Route" come in Phase 6.

### Order and filters

1. Shelters with available beds (Beds free and Few left) within the radius, **nearest first**.
2. Then, in a separate greyed section, **Stale** shelters within the radius, nearest first.
3. Full and Closed shelters are hidden while "has free beds" is on, and listed after the others, greyed, when it is off.

- **Group filter** (men / women / family) matches the shelter's `serves`. No group selected = all.
- **Radius:** 2 km (default), 5 km or all of Delhi.
- Straight-line distance (haversine). Walking routes come in Phase 6.
- Filters and radius are kept on the phone between visits.

### Empty state

If nothing with free beds is in range: "No shelter with free beds within 2 km" and a button "Show 5 km".

## Volunteer location

- The browser's location (`navigator.geolocation.watchPosition`, high accuracy off to save battery). It needs HTTPS, which Amplify provides; `localhost` works for development.
- If location is denied or unavailable, the volunteer picks an area from a short list (the 25 demo areas) or taps **"Use demo location: Kashmere Gate"**, which is labelled Demo.
- **Privacy:** location stays on the phone. Distances are worked out in the browser from `GET /shelters`, which already returns every shelter; no request carries the volunteer's position. Nothing about the volunteer's movements is stored.

## Data and refresh

- **No new API.** The page uses `GET /shelters` (signed in, spec 02).
- Polled every **15 s while the page is visible**, paused when hidden, and refreshed at once when it becomes visible again or the network returns.
- "Updated X min ago" uses the server's `now` and `ageMinutes` plus time elapsed on the phone, as on the caretaker screen.
- The last response is kept on the phone. Offline, the list shows it with "Offline. Last loaded at…". **A count that ages past 3 hours on the phone turns Stale there too**, so a cached list can never show an old count as available.
- Pure functions in `apps/web/lib/nearby.ts`: `distanceKm`, `effectiveStatus` (Stale after 3 h of total age), and `arrange(shelters, position, filters)` returning the two sections. Unit tested.

## Map

- **Amazon Location Service, Maps API (v2)** in ap-south-1, `Standard` style, `color-scheme=Dark`, **`political-view=IND`** so India's borders are shown as India requires.
- **MapLibre GL JS** draws it. **Loaded only when the Map tab is opened** (dynamic import), so the list never waits for it.
- **Pins:** one per shelter, coloured by status (green Beds free, amber Few left, red Full, grey Closed, dim grey Stale), with the available count on the pin. A blue dot for the volunteer and a faint circle for the radius.
- Tapping a pin opens the shelter's card in a bottom sheet.
- Pins update in place on each 15 s refresh; the map is not reloaded.
- **Map attribution stays visible** (MapLibre's attribution control). It goes into `CREDITS.md` in Phase 13.

### API key

- A **SAM-defined `AWS::Location::APIKey`** allowed only `geo-maps:GetTile` and `geo-maps:GetStaticMap` on the `Standard` style, and only from our origins (`http://localhost:3000/*` now, the Amplify URL in Phase 12). No expiry for the hackathon.
- The key is sent to browsers (it has to be), so it is restricted, not secret. Its value goes into `NEXT_PUBLIC_LOCATION_API_KEY` in `apps/web/.env.local`, read with `aws location describe-key`.

### Cost controls

Only map **tiles** are billed. Style, sprite and glyph requests are free.

- The map is bounded to Delhi (`maxBounds`) with zoom 10–17, so panning can't pull tiles for the whole country.
- Tiles load only when the Map tab is open. The 15 s refresh moves pins; it never refetches tiles.
- The referrer restriction stops the key being used from other sites.
- Demo use is a few thousand tiles. **The per-tile price in ap-south-1 could not be read from AWS's pricing page.** It must be checked in the AWS Pricing Calculator before building (see decisions). The account's existing USD 20 budget alerts on any overspend.

## Tests

- **Unit (`nearby.ts`):** distance from Kashmere Gate to Yamuna Pushta ≈ 1.2 km; sort by distance; radius cut-off; group filter; Stale after 3 h of total age including time on the phone; stale section below; Full and Closed hidden when "has free beds" is on; empty result.
- **Browser (CDP, 360 px, production build):** demo location gives the 5 expected shelters within 2 km in distance order; Shahdara (stale) is grey and below; the women filter shows only women's shelters; a coordinator count change appears within 15 s without a reload; the map tab shows 25 pins and the volunteer dot; on throttled 4G the list appears in under 3 s; no request to the API carries a latitude or longitude.

## Out of scope

Holding a bed, routes and "find a bed for N people" (Phase 6), cold-night banner and patrol route (Phase 8), the coordinator's map (Phase 9, reusing these components), sightings on the map (Phase 10).

## Decisions (approved 18 Dec)

New AWS resource, a new dependency, and privacy and display rules, so per `CLAUDE.md` they needed approval. All eight were approved on 18 Dec. On #1 the decision was to proceed without the calculator check and watch the bill after each deploy.

1. **Amazon Location Maps API with a restricted API key in the SAM stack** (Standard style, dark, India political view). **Before I build it, please check the map tile price for ap-south-1 in the AWS Pricing Calculator** (or say if you'd like me to proceed and watch the bill).
2. **Add `maplibre-gl`** (BSD-3 licence, about 250 KB gzipped), loaded only when the Map tab opens.
3. **List first, map as a tab**, to meet the 3-second first screen on 4G.
4. **The volunteer's location never leaves the phone:** distances are calculated in the browser, with no new API.
5. **Stale shelters:** greyed out in their own section below, "call first", never shown as having beds. Full and Closed are hidden while "has free beds" is on.
6. **Radius 2 km by default**, with 5 km and all of Delhi as options.
7. **A cached list goes Stale on the phone** once its count passes 3 hours old, even offline.
8. **Call caretaker (`tel:`) now** rather than waiting for Phase 6.
