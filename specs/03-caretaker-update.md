# 03 · Caretaker update (Phase 4)

Status: done 18 Dec (browser test 21/21 at 360 px on a production build; real-phone check on mobile data deferred to Phase 12)

## Goal

A caretaker opens the app on a basic Android phone and tells the network how many beds are free, in at most 2 taps, in Hindi, even when the signal drops.

## Acceptance criteria

1. On a 360 px screen, changing the count by one, marking Full, Closed or Open, or confirming "same as before" takes **2 taps or fewer**.
2. A saved count appears in `GET /shelters` (what volunteers see) within 15 s.
3. With the network off, a tap is kept on the phone and the screen says **"Not sent yet"**. When the network returns, it is sent without any action, and the message goes away.
4. The caretaker screen opens without a network, showing the last known count marked as offline.
5. The screen shows the last 10 updates, with time, count, state, and who made each one.
6. Hindi by default, English switch, large buttons. Lint, tests, build and `sam build` pass. A browser test at 360 px covers criteria 1–4.

## Screen

One screen at `/caretaker`, top to bottom:

```text
┌──────────────────────────────┐
│ Lantern · केयरटेकर  [English] │
│ Demo Shelter · Kashmere Gate  │
│ ● कुछ ही बचे · 12 मिनट पहले    │  status chip + age (from server time)
├──────────────────────────────┤
│  [ − ]      3       [ + ]     │  − and + are 80 px squares; tap the number to type it
│        खाली बिस्तर             │
├──────────────────────────────┤
│ [ खुला ] [ भरा ] [ बंद ]       │  Open / Full / Closed, one is selected
├──────────────────────────────┤
│ [      भेजें (3 खाली)      ]  │  full-width, 64 px tall
├──────────────────────────────┤
│ ⚠ भेजा नहीं गया — नेटवर्क मिलते │  only while something is queued
│   ही अपने आप भेजेंगे           │
├──────────────────────────────┤
│ पिछले अपडेट                    │  last 10: time · count · state · by
└──────────────────────────────┘
```

### Taps

- **− or +** changes the count on screen only (between 0 and capacity; the button is disabled at either end). **Send** saves it. One bed more or fewer is 2 taps.
- **Open, Full or Closed** selects the state; **Send** saves it. 2 taps.
- **Nothing changed:** the Send button reads **"Same as before: 3 free, confirm"**, and one tap saves the same values again, which resets the age. 1 tap.
- **A big change:** tap the number to type it with the phone's number pad, then Send.
- After saving, the button shows "✓ Sent 9:04 PM" for 3 seconds.
- **Marking Full keeps the count as it is.** The status still shows Full and 0 available (spec 01), so the caretaker doesn't have to work out a number.

### Staleness nudge

When the last update is **2 hours** old, a yellow line asks the caretaker to confirm: "No update for 2 hours. Please confirm the count." This is an hour before the shelter turns Stale for volunteers.

### Strings (Hindi / English)

| Key | Hindi | English |
| --- | --- | --- |
| freeBeds | खाली बिस्तर | free beds |
| open / full / closed | खुला / भरा / बंद | Open / Full / Closed |
| send | भेजें ({n} खाली) | Send ({n} free) |
| confirmSame | वही है: {n} खाली, पक्का करें | Same as before: {n} free, confirm |
| sent | ✓ भेजा गया {time} | ✓ Sent {time} |
| notSent | भेजा नहीं गया — नेटवर्क मिलते ही अपने आप भेजेंगे | Not sent yet. It will send when the network is back |
| nudge | 2 घंटे से अपडेट नहीं। कृपया गिनती पक्की करें। | No update for 2 hours. Please confirm the count. |
| offlineView | ऑफ़लाइन — आख़िरी जानकारी {time} की | Offline. Last loaded at {time} |
| history | पिछले अपडेट | Recent updates |
| byYou / byCoordinator | आप / कोऑर्डिनेटर | You / Coordinator |

Status chip labels: खाली हैं / कुछ ही बचे / भरा / बंद / पुरानी जानकारी (Beds free / Few left / Full / Closed / Stale).

## Offline queue

- The phone always sends the **absolute** count and state, never "+1". Sending the same update twice cannot double-count.
- The queue lives in `localStorage` (`lantern.queue`) and holds **only the latest unsent update** for the shelter. A new tap replaces the queued one; the earlier unsent taps are not kept in history.
- Each queued update keeps `tappedAt`, the phone time of the tap.
- **Sending:** immediately after the tap, then again when the browser fires `online`, when the app comes back to the foreground, on app start, and every 15 s while something is queued.
- An update leaves the queue when the server answers `200` (applied or superseded) or `400`/`403`/`404` (it will never succeed; the screen shows the error). Network errors and `5xx` keep it queued.
- **Expired sign-in while offline:** the refresh token lasts 30 days, so the queue sends once the network is back. If the caretaker has to sign in again, the queue waits for them.
- **Sign out with an unsent update** asks first ("1 update not sent. Sign out anyway?") and then discards it.

## Opening offline

- After each successful load, the phone keeps the last `/me` and the last shelter view in `localStorage`.
- A small **service worker** (`public/sw.js`, hand-written, no new dependency) caches the app shell. Static files are served cache-first, and pages network-first with the cached copy as fallback. It never caches API responses. The cache name includes the build ID, so a new deploy replaces it.
- A **web manifest** (`app/manifest.ts`, built into Next) makes the app installable: name "Lantern", dark theme colour, start URL `/`.
- Offline, `/caretaker` shows the cached count with the "Offline. Last loaded at…" line, and taps go straight into the queue.

## API changes

### `PUT /shelters/{shelterId}/beds` (extends spec 02)

Body adds two optional fields: `{ "freeBeds": 3, "openState": "open", "tappedAt": "2026-12-18T15:30:00.000Z", "clientUpdateId": "…" }`

- **Update time** `at` = `tappedAt`, capped at server time (a phone clock running fast can't write a future time). Without `tappedAt`, `at` is server time.
- `tappedAt` more than **24 hours** old, or not a valid time → `400`.
- **Applied only if newer:** the shelter is updated only if `at` is later than its `updatedAt`. Otherwise the shelter is left alone, and the update is written to history with `superseded: true`.
- Response `200`: `{ "applied": true | false, "shelter": { …view } }`. When `applied` is false, the phone shows the server's newer count.
- **Retries are safe without a separate duplicate check:** a retry of an update that already got through has the same `at`, which is no longer newer than `updatedAt`, so it changes nothing. The history entry is written with `attribute_not_exists`, so a retry doesn't add a second row either. This replaces the `clientUpdateId` duplicate check planned in spec 01; `clientUpdateId` is kept in history only for tracing.
- Status code otherwise unchanged (`400`, `403`, `404`).

### New: `GET /shelters/{shelterId}/updates`

Who: the shelter's caretaker or any coordinator (the same `canWriteShelter` check).

Response: `{ "shelter": { …view }, "updates": [ { "at", "freeBeds", "openState", "byRole", "byMe", "superseded" } ] }`, the last 10, newest first. One call gives the caretaker screen everything it needs.

IAM: read `users`, read `shelters`, query `bedUpdates` and `holds.byShelter`.

## Refresh

The caretaker screen reloads `GET /shelters/{id}/updates` every 15 s while it is open and online, so a coordinator's change or a new hold (Phase 6) shows up.

## Tests

- **API:** tap time in the future is capped; a tap more than 24 h old → 400; an older update is superseded (history written, shelter untouched, `applied: false`); a retry of an applied update changes nothing; a newer update is applied. `GET …/updates`: own shelter 200, other shelter 403, newest first, limit 10.
- **Web, unit:** the queue keeps only the latest update; 200/400/403/404 remove it; a network error keeps it.
- **Browser, CDP at 360 px:** the tap counts in criterion 1; after Send, `GET /shelters` shows the new count within 15 s; offline (`Network.emulateNetworkConditions`) a tap shows "Not sent yet", and back online it sends by itself; with the network off, a reload still shows the cached count.

## Out of scope

Hold confirmations on this screen (Phase 6), push notifications, the coordinator editing counts from the dashboard (Phase 9, which reuses this component), and the real-phone test on mobile data (Phase 12).

## Decisions (approved 18 Dec)

These change bed-count logic or add to the app's offline behaviour, so per `CLAUDE.md` they needed approval. All eight were approved on 18 Dec.

1. **Absolute counts, and the queue keeps only the latest unsent update.** Taps made while offline that were later replaced never reach history.
2. **Update time = tap time, capped at server time; older than 24 hours is refused; an update applies only if newer than the shelter's current one, otherwise it is kept in history as superseded.** This makes retries safe without the `clientUpdateId` duplicate check from spec 01, which I'll update to match.
3. **Marking Full keeps the caretaker's count** instead of setting it to 0.
4. **"Same as before" is a normal update with unchanged values**, so one tap resets the age.
5. **A hand-written service worker and the built-in Next manifest** for offline start and installing, instead of a PWA package. It caches the app, never API data.
6. **Signing out with an unsent update** asks, then discards it.
7. **New route `GET /shelters/{id}/updates`** for the shelter plus its last 10 updates.
8. **The 2-hour staleness nudge.**
