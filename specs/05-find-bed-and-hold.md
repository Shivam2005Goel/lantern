# 05 · Find a bed and hold it (Phase 6)

Status: done 18 Dec (live API check 17/17, browser test 15/15 at 360 px on a production build; real-phone check deferred to Phase 12)

## Goal

A volunteer standing with someone in the cold says "3 people, a family" and within a second sees the 3 nearest shelters that can take them. One tap holds the beds for 30 minutes, so nobody else is sent to them. The volunteer can call the caretaker and get a route, and the caretaker sees the group coming and confirms when it arrives.

## Acceptance criteria

1. **Find a bed** for 1–10 people of a type (men / women / family) shows the **top 3 matches in under 1 s**: open, not stale, serving that group, with at least that many available beds, nearest first.
2. **Hold** takes one tap from a match. The hold lowers the available beds **everywhere** (volunteer list and map, caretaker screen, `GET /shelters`) **within 15 s**.
3. The hold **appears on the caretaker's screen within 15 s**, with group size, type and time left.
4. A hold **expires on its own after 30 minutes**: the beds count as free again the moment it expires, with no manual step.
5. The caretaker **confirms arrival** in one tap; the volunteer can **cancel**. Both end the hold.
6. **Two volunteers can never hold the same last bed.** Of two holds racing for it, one gets it and the other is told it's gone.
7. **Route:** walking (or driving) route on the map with distance and minutes, from Amazon Location.
8. **Medical emergency first:** the Find a bed screen starts with a one-tap **Call 112** button.
9. The API returns 403 when a caretaker confirms another shelter's hold, or a volunteer cancels someone else's.
10. Lint, tests, build and `sam build` pass. A browser test at 360 px covers 1–8, and an API check covers 6 and 9.

## Volunteer screens

### Find a bed (a third tab on `/volunteer`: List · Map · **Find a bed**)

```text
┌──────────────────────────────┐
│ [ 📞 Medical emergency? 112 ] │  red, full width, always first
│ How many people?  [−] 3 [+]   │  1–10
│ [ Men ] [ Women ] [ Family ]  │  one choice, required
│ [        Find a bed        ]  │
├──────────────────────────────┤
│ 1. Jama Masjid · 9 beds       │
│    1.9 km · ~25 min walk      │
│    [ Hold 3 beds ] [ 📞 ]     │
│ 2. …                          │
│ 3. …                          │
│ None closer? Call first: …    │  stale shelters nearby, greyed
└──────────────────────────────┘
```

- Matches are worked out **on the phone** from the shelter list it already has (spec 04), so the search is instant and the location stays on the phone. All of Delhi, not limited by the list's radius.
- A match must be open and not Stale, serve the chosen group, and have `availableBeds ≥ people`. Sorted by straight-line distance; the walk time shown is distance ÷ 4.5 km/h, marked "~".
- The list refreshes in the background first if it is more than 15 s old, so a match is never based on an old count.
- If there are no matches, the screen says so and lists the nearest **Stale** shelters serving that group, greyed, with "call first".

### My hold

After **Hold**, the screen shows the hold until it ends:

- Shelter, beds held, a **countdown** ("held for 27 more min"), **Call caretaker**, **Route**, **Cancel hold**.
- It is kept on the server, so it survives a reload or a second phone (`GET /holds/mine`).
- When the caretaker confirms arrival: "Arrived ✓". When it expires: "Hold expired — the bed may be gone", with Find a bed again.
- **One active hold per volunteer** at a time; to hold elsewhere they cancel the first. A volunteer escorts one group at a time, and this stops one person locking beds across the network.

### Route

- **Amazon Location Routes API** (`CalculateRoutes`), **Pedestrian** by default with a **Car** switch, from the volunteer's position to the shelter.
- Called **from the browser** with the same restricted API key (extended to `geo-routes:CalculateRoutes`), so our own servers never see the volunteer's position. Amazon Location processes it for the request; we store nothing.
- Drawn as a line on the map tab with distance and minutes. Only requested when the volunteer taps **Route**, never automatically.
- If routing fails (offline, error): straight-line distance, and an **"Open in phone's maps"** link (`geo:` link to the shelter's coordinates, handled by the phone's own map app).

## Caretaker screen

A new **Incoming** section at the top of `/caretaker` while there are active holds:

```text
Incoming
  3 people · family · 18 min left   [ Arrived ✓ ]
```

- Shown within 15 s (the existing 15 s refresh). A new hold makes the phone **vibrate** once (where supported).
- **Arrived ✓** is one tap. It ends the hold **and lowers the shelter's free beds by the group size in the same step**, recorded in the update history as "arrival" (see decision 3). Example: 9 free, 3 held → after arrival, 6 free, 0 held. Available stays 6, so nothing jumps.
- Expired, cancelled and arrived holds disappear from Incoming. Tonight's arrivals are listed in the update history.
- Nothing about the volunteer is shown to the caretaker (only coordinators see volunteers' phones).
- Coordinators can see every shelter's holds (full dashboard in Phase 9).

## API

All routes behind the Cognito JWT authorizer (spec 02).

| Route | Who | What |
| --- | --- | --- |
| `POST /holds` `{shelterId, beds, groupType}` | volunteer, coordinator | Create a hold. `201 {hold, shelter}` |
| `GET /holds/mine` | volunteer, coordinator | The caller's active hold (or `null`) and their last ended hold tonight |
| `POST /holds/{holdId}/cancel` | the hold's volunteer, coordinator | `active` → `cancelled` |
| `POST /holds/{holdId}/arrive` | caretaker of that shelter, coordinator | `active` → `arrived`, and lowers `freeBeds` by `beds` |
| `GET /shelters/{shelterId}/updates` (existing, spec 03) | caretaker of that shelter, coordinator | Now also returns `incoming`: active holds, soonest-expiring first. One 15 s poll serves the whole caretaker screen, instead of a separate holds route |

### Creating a hold (no double-booking)

1. Validate: `beds` 1–10, `groupType` one of the three. The server works out `expiresAt` = now + 30 min; the client can't set it.
2. Refuse with **409** and a reason if the caller already has an active hold (`one_hold`), or if the shelter is Closed, Full, Stale or doesn't serve the group, or if `availableBeds < beds` (`not_available`, with the current `availableBeds`).
3. Write in **one transaction**:
   - the `shelters` row: `holdSeq = holdSeq + 1`, on the condition that `holdSeq` and `updatedAt` are unchanged since step 2's read. Any other hold, or a caretaker update in between, makes the condition fail.
   - the new `holds` row.
4. If the condition fails, re-read and try once more from step 2. If the second try fails too: **409 `busy`** ("try again").

The bed check and the write happen together, so two racing holds for the last bed can't both succeed. A caretaker update that lands in between is also caught.

### Arrival

One transaction: the hold `active` → `arrived` (condition: still `active` and not expired), the shelter's `freeBeds = max(0, freeBeds − beds)` with `updatedAt = now` and `updatedBy` = the caretaker, and a `bedUpdates` row with `source: "arrival"`. If the hold expired before the tap, it is still marked arrived and the count still lowers: the people are there.

### Expiry

- The bed frees itself the moment `expiresAt` passes, because holds are counted on read (spec 01). No job is needed for correctness.
- An **EventBridge Scheduler** rule every 15 minutes (Lambda `jobs/expireHolds`) sets the `status` of active holds that have passed `expiresAt` to `expired`, for the record and the night's figures. It's the first scheduled job; Phase 7 adds the others the same way.

### Data model changes (spec 01)

- `holds`: add a **GSI `byVolunteer`** (`volunteerId` + `expiresAt`) for "one active hold" and `GET /holds/mine`. Add `endedAt` and `endedBy`.
- `bedUpdates`: add a `source` field: `caretaker` (default) or `arrival`.
- Still nothing about the person being helped: group size and type only.

### IAM

Each new function gets only what it uses. For example, `CreateHold` can read `shelters` and `holds` (both indexes) and transact-write `shelters` and `holds`. It can't touch `users` beyond a `GetItem` for the role check, or any other table.

## Tests

- **Unit:**
  - matching: group, `availableBeds ≥ N`, stale and closed excluded, distance order, top 3, none
  - hold rules: each 409 reason, `beds` limits, server-set expiry
  - arrival lowers `freeBeds` and never goes below 0
  - expired holds aren't counted
  - expiry job only touches active holds that have passed `expiresAt`
- **API check (live):**
  - 10 concurrent holds for a shelter with 2 available beds: exactly 2 succeed (1 bed each)
  - caretaker of another shelter → 403 on arrive
  - volunteer B → 403 on A's hold
  - second hold by the same volunteer → 409 `one_hold`
  - a hold written straight to the table with 1 minute left frees its bed after a minute with no job run, then the expiry job marks it (no test-only switch in the deployed code)
- **Browser (360 px, production build):**
  - Find a bed for a family of 3 from Kashmere Gate shows top 3 in under 1 s
  - Hold, and the volunteer list shows the beds lowered
  - the caretaker screen shows Incoming within 15 s
  - Arrived ✓, and the count is lowered by 3 with no jump in available beds
  - Cancel frees the beds
  - Route draws a line and gives minutes
  - Call 112 is the first button

## Out of scope

Extending a hold, holds for more than 10 people, holding for mixed groups, push notifications (polling is enough for now), SMS, cold-night patrol routes (Phase 8), turning a sighting into a hold (Phase 10).

## Decisions (approved 18 Dec)

These change bed-count and privacy logic and add AWS use, so per `CLAUDE.md` they need your OK:

1. **Routes from the browser** with the restricted map key extended to `CalculateRoutes` (Pedestrian, Car), only when the volunteer taps Route. Our servers never see the position, but Amazon Location processes it for the request. Billed per route; free tier 10,000 routes a month for new accounts. Price for this account unknown, as with tiles.
2. **No double-booking** using the shelter's `holdSeq` lock in one transaction; on conflict, one retry, then "try again".
3. **Arrival lowers the caretaker's count by the group size** in the same tap, recorded in history as "arrival". This answers spec 01's open question. It is still the caretaker's own action, so "only caretakers own the counts" holds. The alternative leaves the bed showing as free again after arrival until the caretaker updates by hand.
4. **One active hold per volunteer** (new `byVolunteer` index).
5. **Hold limits:** 30 minutes, 1–10 beds, no extension.
6. **Hold refused** for Stale, Closed and Full shelters, and for shelters that don't serve the group.
7. **EventBridge Scheduler job every 15 min** to mark expired holds (bookkeeping only; beds free themselves at expiry).
8. **Call 112 first** on Find a bed, and nothing about the volunteer is shown to the caretaker.
